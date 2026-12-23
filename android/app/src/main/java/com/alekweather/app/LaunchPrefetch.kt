package com.alekweather.app

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit

/**
 * Starts the launch's forecast requests before the page can.
 *
 * On a cold start the page can't ask for anything until the WebView is up and the app's
 * script has run, which takes about a second. This remembers the weather requests the page
 * made in the first seconds of the last launch, sends the same ones as soon as the activity
 * is created, and hands the answers to the page when it asks (see [intercept]). A request
 * that doesn't match, or a prefetch that failed, simply goes to the network as usual.
 */
object LaunchPrefetch {
    private const val PREFS = "launch-prefetch"
    private const val KEY_URLS = "urls"
    /** The last time the page fetched any of these, at launch or later. */
    private const val KEY_SEEN = "seen"

    /** Requests this soon after the activity is created count as the launch's own. */
    private const val RECORD_WINDOW_MS = 8_000L
    private const val MAX_URLS = 16
    /** The page refetches a forecast older than this (STALE_MS in useStaleRefresh.js). */
    private const val STALE_MS = 10 * 60 * 1000L
    /** Prefetched answers older than this aren't handed over. */
    private const val FRESH_MS = 60_000L
    /** Waiting on a prefetch in flight is no slower than starting the request over. */
    private const val WAIT_MS = 15_000L
    private const val SEEN_WRITE_GAP_MS = 30_000L

    private const val ORIGIN = "https://${MainActivity.DOMAIN}"
    private val OPEN_METEO_HOSTS = setOf("api.open-meteo.com", "air-quality-api.open-meteo.com")
    private const val NWS_HOST = "api.weather.gov"
    private const val MRMS_HOST = "mapservices.weather.noaa.gov"
    private const val LIVE_MRMS_HOST = "opengeo.ncep.noaa.gov"

    /** Hop-by-hop or already-handled headers that mustn't be passed on with the body. */
    private val DROP_HEADERS = setOf(
        "content-encoding", "content-length", "transfer-encoding", "connection", "keep-alive", "set-cookie",
    )

    private class Answer(
        val status: Int,
        val reason: String,
        val mime: String,
        val charset: String?,
        val headers: Map<String, String>,
        val body: ByteArray,
    )

    private val pending = ConcurrentHashMap<String, Future<Answer?>>()
    private val recorded = LinkedHashSet<String>()
    private val pool = Executors.newFixedThreadPool(4)
    @Volatile private var startedAt = 0L
    @Volatile private var seenWrittenAt = 0L

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Call first thing in MainActivity.onCreate. */
    fun start(context: Context) {
        val app = context.applicationContext
        val now = System.currentTimeMillis()
        startedAt = now
        pending.values.forEach { it.cancel(true) }
        pending.clear()
        synchronized(recorded) { recorded.clear() }

        val p = prefs(app)
        // Fetched recently: the page opens on its saved forecast and won't ask again yet.
        if (now - p.getLong(KEY_SEEN, 0L) < STALE_MS) return
        val urls = p.getString(KEY_URLS, null)
            ?.split("\n")
            ?.filter { it.isNotEmpty() && worthPrefetching(Uri.parse(it)) }
            ?.take(MAX_URLS)
            ?: return
        for (url in urls) pending[url] = pool.submit(Callable { fetch(app, url) })
    }

    /** From shouldInterceptRequest: the prefetched answer to this request, or null to fetch it normally. */
    fun intercept(context: Context, request: WebResourceRequest): WebResourceResponse? {
        if (!request.method.equals("GET", ignoreCase = true)) return null
        if (!worthPrefetching(request.url)) return null
        val url = request.url.toString()
        note(context.applicationContext, url)

        val future = pending.remove(url) ?: return null
        if (System.currentTimeMillis() - startedAt > FRESH_MS) {
            future.cancel(true)
            return null
        }
        val answer = try {
            future.get(WAIT_MS, TimeUnit.MILLISECONDS)
        } catch (e: Exception) {
            future.cancel(true)
            null
        } ?: return null
        return WebResourceResponse(
            answer.mime,
            answer.charset,
            answer.status,
            answer.reason,
            answer.headers,
            ByteArrayInputStream(answer.body),
        )
    }

    private fun worthPrefetching(uri: Uri): Boolean {
        if (uri.scheme != "https") return false
        val host = uri.host ?: return false
        return host in OPEN_METEO_HOSTS || host == NWS_HOST ||
            // Radar's point sample (sampleMrms); its map images change every few minutes.
            (host == MRMS_HOST && uri.path?.endsWith("/getSamples") == true) ||
            // The live radar's list of sweeps (fetchLiveTimes), the first thing its sample needs.
            (host == LIVE_MRMS_HOST && uri.getQueryParameter("request") == "GetCapabilities")
    }

    /** Keeps this launch's requests for the next one, and when the page last fetched. */
    private fun note(context: Context, url: String) {
        val now = System.currentTimeMillis()
        val edit = prefs(context).edit()
        var changed = false
        if (now - startedAt <= RECORD_WINDOW_MS) {
            synchronized(recorded) {
                if (recorded.size < MAX_URLS && recorded.add(url)) {
                    edit.putString(KEY_URLS, recorded.joinToString("\n"))
                    changed = true
                }
            }
        }
        if (changed || now - seenWrittenAt > SEEN_WRITE_GAP_MS) {
            seenWrittenAt = now
            edit.putLong(KEY_SEEN, now)
            changed = true
        }
        if (changed) edit.apply()
    }

    private fun fetch(context: Context, url: String): Answer? {
        val host = Uri.parse(url).host ?: return null
        val openMeteo = host in OPEN_METEO_HOSTS
        if (openMeteo && System.currentTimeMillis() < OpenMeteoQuota.blockedUntil(context)) return null

        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 15_000
            setRequestProperty("Accept", "*/*")
            // So a server that answers CORS per origin answers for the page's.
            setRequestProperty("Origin", ORIGIN)
            setRequestProperty(
                "User-Agent",
                if (host == NWS_HOST) WeatherCheckWorker.NWS_USER_AGENT else "AlekWeather-Android",
            )
        }
        try {
            val status = conn.responseCode
            if (status != 200) {
                // The page handles errors itself; only remember a rate limit so nothing else trips it.
                if (status == 429 && openMeteo) {
                    OpenMeteoQuota.note429(context, conn.errorStream?.bufferedReader()?.use { it.readText() })
                }
                return null
            }
            val headers = LinkedHashMap<String, String>()
            for ((name, values) in conn.headerFields) {
                if (name == null) continue
                val lower = name.lowercase()
                if (lower in DROP_HEADERS || lower.startsWith("x-android-")) continue
                headers[name] = values.joinToString(", ")
            }
            // Without it the page's fetch would be refused, and it would have to fetch again anyway.
            if (headers.keys.none { it.equals("access-control-allow-origin", ignoreCase = true) }) return null

            val type = conn.contentType ?: "application/json"
            val mime = type.substringBefore(';').trim().ifEmpty { "application/json" }
            val charset = Regex("charset=([^;]+)", RegexOption.IGNORE_CASE).find(type)?.groupValues?.get(1)?.trim()
            val body = conn.inputStream.use { it.readBytes() }
            return Answer(status, conn.responseMessage?.ifEmpty { null } ?: "OK", mime, charset, headers, body)
        } catch (e: Exception) {
            return null
        } finally {
            conn.disconnect()
        }
    }
}
