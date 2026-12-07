package com.alekweather.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Where the phone is, roughly, for "Open to: Nearest saved place" (src/utils/openPlace.js).
 *
 * [lastKnown] answers at once, so the page can pick its first place before it draws
 * anything; [fresh] asks for a new fix in case that one is stale. Only coarse accuracy
 * is needed (saved places are tens of kilometres apart), and only while the app is open.
 */
object PlaceLocator {
    private const val PREFS = "place_fix"
    private const val KEY_LAT = "lat"
    private const val KEY_LON = "lon"
    private const val KEY_AT = "at"

    /** Give up on a fresh fix after this long; the last known one stands. */
    private const val FRESH_TIMEOUT_MS = 10_000L

    fun hasPermission(context: Context): Boolean =
        listOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION).any {
            ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
        }

    /** The newest fix any provider holds, or the last one we got ourselves; null without permission. */
    @SuppressLint("MissingPermission")
    fun lastKnown(context: Context): Location? {
        if (!hasPermission(context)) return null
        val lm = context.getSystemService(LocationManager::class.java) ?: return null
        val fixes = mutableListOf<Location>()
        for (provider in lm.getProviders(true)) {
            try {
                lm.getLastKnownLocation(provider)?.let { fixes.add(it) }
            } catch (e: SecurityException) {
                // A provider that needs fine location while only coarse is granted.
            } catch (e: IllegalArgumentException) {
            }
        }
        cached(context)?.let { fixes.add(it) }
        return fixes.maxByOrNull { it.time }
    }

    /** A new coarse fix, on the main thread; null when there's none within the timeout. */
    @SuppressLint("MissingPermission")
    fun fresh(context: Context, onFix: (Location?) -> Unit) {
        val app = context.applicationContext
        if (!hasPermission(app)) {
            onFix(null)
            return
        }
        val lm = app.getSystemService(LocationManager::class.java)
        val provider = lm?.let { pickProvider(it) }
        if (lm == null || provider == null) {
            onFix(null)
            return
        }

        val main = Handler(Looper.getMainLooper())
        var done = false
        val finish = { loc: Location? ->
            if (!done) {
                done = true
                if (loc != null) remember(app, loc)
                onFix(loc)
            }
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val cancel = android.os.CancellationSignal()
                lm.getCurrentLocation(provider, cancel, ContextCompat.getMainExecutor(app)) { loc -> finish(loc) }
                main.postDelayed({ cancel.cancel(); finish(null) }, FRESH_TIMEOUT_MS)
            } else {
                // Every method overridden: before Android 11 these have no default bodies.
                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        lm.removeUpdates(this)
                        finish(location)
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }
                @Suppress("DEPRECATION")
                lm.requestSingleUpdate(provider, listener, Looper.getMainLooper())
                main.postDelayed({ lm.removeUpdates(listener); finish(null) }, FRESH_TIMEOUT_MS)
            }
        } catch (e: SecurityException) {
            finish(null)
        } catch (e: IllegalArgumentException) {
            finish(null)
        }
    }

    /** {"lat":…, "lon":…, "at": epoch ms} for the page, or "" when there's no fix. */
    fun toJson(loc: Location?): String {
        if (loc == null) return ""
        return JSONObject()
            .put("lat", loc.latitude)
            .put("lon", loc.longitude)
            .put("at", loc.time)
            .toString()
    }

    /** Network (or fused) location is quick and good enough; GPS only when it's all there is. */
    private fun pickProvider(lm: LocationManager): String? {
        val enabled = lm.getProviders(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && LocationManager.FUSED_PROVIDER in enabled) {
            return LocationManager.FUSED_PROVIDER
        }
        return listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER).firstOrNull { it in enabled }
    }

    private fun remember(context: Context, loc: Location) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_LAT, loc.latitude.toString())
            .putString(KEY_LON, loc.longitude.toString())
            .putLong(KEY_AT, loc.time)
            .apply()
    }

    private fun cached(context: Context): Location? {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val lat = p.getString(KEY_LAT, null)?.toDoubleOrNull() ?: return null
        val lon = p.getString(KEY_LON, null)?.toDoubleOrNull() ?: return null
        return Location("cache").apply {
            latitude = lat
            longitude = lon
            time = p.getLong(KEY_AT, 0L)
        }
    }
}
