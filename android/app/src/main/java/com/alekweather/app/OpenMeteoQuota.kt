package com.alekweather.app

import android.content.Context
import java.io.IOException
import kotlin.math.ceil
import kotlin.math.max

object OpenMeteoQuota {
    private const val PREFS = "alek_open_meteo"
    private const val KEY = "blocked_until"
    private const val MINUTE_MS = 60_000L
    private const val HOUR_MS = 60 * MINUTE_MS

    /** Thrown instead of making a request while standing down. Not a failure to retry. */
    class Blocked : IOException("Open-Meteo request limit: standing down")

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun blockedUntil(ctx: Context): Long = prefs(ctx).getLong(KEY, 0L)

    /** Throws [Blocked] while standing down. Call before any Open-Meteo request. */
    fun check(ctx: Context) {
        if (System.currentTimeMillis() < blockedUntil(ctx)) throw Blocked()
    }

    /** Extends the stand-down to [until] (ms), never shortens it. */
    fun extend(ctx: Context, until: Long) {
        val p = prefs(ctx)
        val next = max(p.getLong(KEY, 0L), until)
        p.edit().putLong(KEY, next).apply()
    }

    fun clear(ctx: Context) {
        prefs(ctx).edit().remove(KEY).apply()
    }

    fun note429(ctx: Context, body: String?) {
        val reason = body ?: ""
        val now = System.currentTimeMillis()
        val until = when {
            Regex("minut", RegexOption.IGNORE_CASE).containsMatchIn(reason) -> now + MINUTE_MS
            Regex("hour", RegexOption.IGNORE_CASE).containsMatchIn(reason) ->
                ceil(now.toDouble() / HOUR_MS).toLong() * HOUR_MS + MINUTE_MS
            else -> now + HOUR_MS
        }
        extend(ctx, until)
    }
}
