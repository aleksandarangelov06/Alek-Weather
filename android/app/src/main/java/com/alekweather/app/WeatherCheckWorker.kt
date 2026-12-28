package com.alekweather.app

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.util.Locale
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

class WeatherCheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    // Runs of different kinds can overlap; one at a time, so two can't both send the same notice.
    override fun doWork(): Result = synchronized(LOCK) { check() }

    private fun check(): Result {
        // Before the rest: a countdown has to stop even if notifications were just turned off.
        if (inputData.getString(KEY_MODE) == MODE_DUE) {
            WeatherNotifier.endCountdown(applicationContext, SOON_TAG, early = false, keepMin = NotifyLogic.SOON_STALE_MIN)
            return Result.success()
        }
        val store = NotifyStore(applicationContext)
        if (!store.enabled) return Result.success()
        // The grant can be revoked from system settings while the app is closed.
        if (!WeatherNotifier.canPost(applicationContext)) return Result.success()

        val lat = store.notifyLatitude ?: return Result.success()
        val lon = store.notifyLongitude ?: return Result.success()
        val types = store.types
        if (types.isEmpty()) return Result.success()

        // No mode is a full check (the app was opened). The rest each do their own part:
        // the hourly run everything but alerts, which have a quicker schedule of their own;
        // a run booked for the summary (planSummary) or for rain starting soon (planSoon) only that.
        val mode = inputData.getString(KEY_MODE)
        val summaryRun = mode == MODE_SUMMARY
        val soonRun = mode == MODE_SOON
        val alertsRun = mode == MODE_ALERTS
        val forecastRun = mode == null || mode == MODE_HOURLY
        val now = LocalTime.now()
        val nowMinute = now.hour * 60 + now.minute
        val summaryDue = (forecastRun || summaryRun) && types.contains("tomorrow") &&
            store.notifiedDate("tomorrow") != LocalDate.now().toString() &&
            NotifyLogic.summaryDue(
                nowMinute, store.summaryAt, if (summaryRun) NotifyLogic.SUMMARY_EARLY_MIN else 0,
            )
        val wantRain = forecastRun && types.contains("rain")
        val wantSoon = (forecastRun || soonRun) && types.contains("soon")
        val wantConditions = forecastRun && types.any { it in FORECAST_CONDITIONS }

        var failed = false

        if ((mode == null || alertsRun) && types.contains("alerts")) {
            try {
                checkAlerts(store, lat, lon)
            } catch (e: Exception) {
                if (e !is HttpException || e.code !in 400..499) failed = true
            }
            for (source in WorldAlerts.Source.values().filter { it.covers(lat, lon) }) {
                try {
                    checkWorldAlerts(store, source, lat, lon)
                } catch (e: Exception) {
                    // The next run is minutes away.
                }
            }
        }

        if (wantRain || wantSoon || wantConditions || summaryDue) {
            try {
                val held = WidgetData.recent(applicationContext, lat, lon)
                val data = if (held == null && soonRun) {
                    // Only the next hours matter here, and they come on their own.
                    WidgetData.nowcast(applicationContext, lat, lon)
                } else {
                    (held ?: WidgetData.fetch(applicationContext, lat, lon).also { WidgetRenderer.updateAll(applicationContext) })
                        .getJSONObject("forecast")
                }
                val zone = zoneOf(data.optString("timezone"))
                stampNow(data, zone)
                // Soon first: when it speaks for a spell, the hourly notice stays out of the way.
                if (wantSoon) checkSoon(store, data, zone, lat, lon, fromSoonRun = soonRun)
                if (wantRain) checkRain(store, data, zone, lat, lon)
                if (wantConditions) checkConditions(store, data, zone, lat, lon)
                if (summaryDue) checkTomorrow(store, data, lat, lon)
            } catch (e: OpenMeteoQuota.Blocked) {
                // Standing down; don't retry into it.
            } catch (e: Exception) {
                failed = true
            }
        }

        if (forecastRun && types.contains("air")) {
            try {
                checkAir(store, lat, lon)
            } catch (e: Exception) {
                // An extra: the next hourly run is soon enough.
            }
        }

        if (forecastRun) {
            // Each hourly run books the summary's own run once its time is near.
            planSummary(applicationContext, store)
            // After an update the app may not be opened for days; this starts the alerts schedule.
            if (types.contains("alerts")) scheduleAlerts(applicationContext, ExistingPeriodicWorkPolicy.KEEP)
        }

        return if (failed) Result.retry() else Result.success()
    }

    /** What a tap on the notification opens, for the page's useNotificationOpen. */
    private fun openTarget(kind: String, lat: Double, lon: Double): JSONObject =
        JSONObject().put("kind", kind).put("lat", lat).put("lon", lon).apply {
            NotifyStore(applicationContext).notifyPlaceName?.let { put("name", it) }
        }

    /** The alert for its notification to carry, so a tap can show it at once; no outline if that's a long one. */
    private fun carried(alert: JSONObject): JSONObject {
        val outline = alert.optJSONObject("geometry")?.takeIf { it.toString().length <= MAX_OUTLINE_CHARS }
        return JSONObject()
            .put("type", "Feature")
            .put("id", alert.optString("id"))
            .put("properties", alert.optJSONObject("properties") ?: JSONObject())
            .put("geometry", outline ?: JSONObject.NULL)
    }

    private fun checkAlerts(store: NotifyStore, lat: Double, lon: Double) {
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        // status=actual leaves out NWS test and exercise messages.
        val url = "${SettledForecast.NWS_ALERTS_URL}?point=$point&status=actual"
        val features = JSONObject(httpGet(url, nws = true)).optJSONArray("features") ?: return
        postAlerts(store, (0 until features.length()).mapNotNull { features.optJSONObject(it) }, lat, lon)
    }

    /**
     * These services don't say which alert a new one replaces, and reissue often. So one
     * notification per hazard: the worst of its alerts, news only when it gets worse.
     */
    private fun checkWorldAlerts(store: NotifyStore, source: WorldAlerts.Source, lat: Double, lon: Double) {
        val alerts = WorldAlerts.fetch(source, lat, lon) { httpGet(it, agent = "AlekWeather-Android") }
        val rank = { a: WorldAlerts.Alert ->
            NotifyLogic.alertRank(a.feature.getJSONObject("properties").optString("severity"))
        }
        val worst = alerts.groupBy { it.key }.values.map { same -> same.maxByOrNull(rank)!! }
        val keys = worst.associate { it.feature.getString("id") to it.key }
        // No longer listed: over, or called off.
        store.alertThreads().map { it.tag }.distinct()
            .filter { it.startsWith(source.prefix) && it !in keys.values }
            .forEach { WeatherNotifier.cancel(applicationContext, it) }
        postAlerts(store, worst.map { it.feature }, lat, lon, keys)
    }

    /** @param keys the thread each alert belongs to, by its id, where the feed itself doesn't say. */
    private fun postAlerts(
        store: NotifyStore,
        alerts: List<JSONObject>,
        lat: Double,
        lon: Double,
        keys: Map<String, String> = emptyMap(),
    ) {
        val seen = store.seenAlertIds()
        val quiet = store.isQuietNow()
        val nowMs = System.currentTimeMillis()

        // An update and the alert it replaces can both be listed; only the newest speaks.
        val superseded = alerts.flatMap { references(it.optJSONObject("properties")) }.toSet()

        val handled = mutableListOf<String>()
        val threads = mutableListOf<NotifyStore.AlertThread>()

        for (alert in alerts) {
            val id = alert.optString("id")
            if (id.isEmpty() || seen.contains(id)) continue
            if (id in superseded) {
                handled.add(id)
                continue
            }
            val props = alert.optJSONObject("properties") ?: JSONObject()
            val event = props.optString("event").ifEmpty { "Weather Alert" }
            val rank = NotifyLogic.alertRank(props.optString("severity"))

            // Updates and cancellations take over the notification of the alert they replace.
            val refs = references(props)
            val key = keys[id]
            val prior = if (key != null) {
                // One that ended a while ago isn't what this continues.
                store.alertThreads().lastOrNull { it.tag == key && it.endsAt > nowMs - 60 * 60_000L }
            } else {
                refs.firstNotNullOfOrNull { ref ->
                    store.alertThread(ref) ?: threads.firstOrNull { it.id == ref }
                }
            }
            val tag = key ?: prior?.tag ?: refs.firstOrNull { it in seen } ?: id

            if (props.optString("messageType").equals("Cancel", ignoreCase = true)) {
                WeatherNotifier.cancel(applicationContext, tag)
                handled.add(id)
                continue
            }

            val endsAt = NotifyLogic.epochMillis(props.optString("ends"))
                ?: NotifyLogic.epochMillis(props.optString("expires"))
            if (endsAt != null && endsAt <= nowMs) {
                handled.add(id)
                continue
            }

            val urgent = NotifyLogic.isUrgentAlert(rank)
            val news = prior == null || if (key != null) rank > prior.rank else NotifyLogic.alertUpdateIsNews(prior.event, prior.rank, event, rank)
            // Muted from the notification: only something new about it speaks again.
            if (!news && !urgent && store.isMuted(tag)) {
                handled.add(id)
                threads.add(NotifyStore.AlertThread(id, tag, event, rank, endsAt ?: (nowMs + 24 * 60 * 60_000L)))
                continue
            }
            // Lesser alerts wait for morning. Left unmarked, they post then if still in effect.
            if (quiet && news && !urgent) continue

            if (news) store.unmuteAlert(tag)

            val body = NotifyLogic.alertBody(
                NotifyLogic.alertWhen(textOf(props, "onset"), textOf(props, "ends"), Instant.now()),
                NotifyLogic.alertWhat(textOf(props, "description")),
                textOf(props, "headline"),
                textOf(props, "areaDesc")?.substringBefore(';'),
            )
            WeatherNotifier.post(
                applicationContext,
                tag,
                if (urgent) WeatherNotifier.CHANNEL_SEVERE else WeatherNotifier.CHANNEL_ALERTS,
                event,
                body,
                alertIcon(event),
                open = openTarget("alert", lat, lon).put("id", id).put("event", event).put("alert", carried(alert)),
                endsAt = endsAt,
                silent = !news,
                place = store.notifyPlaceName,
                expanded = NotifyLogic.alertExpanded(body, textOf(props, "instruction")),
                actions = if (urgent) emptyList() else listOf(WeatherNotifier.muteAction(applicationContext, tag)),
            )
            handled.add(id)
            threads.add(NotifyStore.AlertThread(id, tag, event, rank, endsAt ?: (nowMs + 24 * 60 * 60_000L)))
        }
        store.markAlertsSeen(handled)
        store.rememberAlertThreads(threads)
    }

    /** A text field, or null when it's missing, JSON null or blank. */
    private fun textOf(props: JSONObject, key: String): String? =
        if (props.isNull(key)) null else props.optString(key).ifBlank { null }

    private fun alertIcon(event: String): Int = when (NotifyLogic.hazardOf(event)) {
        NotifyLogic.Hazard.TORNADO -> R.drawable.ic_note_tornado
        NotifyLogic.Hazard.STORM -> R.drawable.ic_note_storm
        NotifyLogic.Hazard.FLOOD -> R.drawable.ic_note_flood
        NotifyLogic.Hazard.FIRE -> R.drawable.ic_note_fire
        NotifyLogic.Hazard.WINTER -> R.drawable.ic_note_snow
        NotifyLogic.Hazard.HEAT -> R.drawable.ic_note_heat
        NotifyLogic.Hazard.FREEZE -> R.drawable.ic_note_freeze
        NotifyLogic.Hazard.WIND -> R.drawable.ic_note_wind
        NotifyLogic.Hazard.AIR -> R.drawable.ic_note_air
        NotifyLogic.Hazard.FOG -> R.drawable.ic_note_fog
        NotifyLogic.Hazard.OTHER -> R.drawable.ic_note_alert
    }

    /** Ids of the alerts this message updates or cancels, in the features' own id form. */
    private fun references(props: JSONObject?): List<String> {
        val refs = props?.optJSONArray("references") ?: return emptyList()
        return (0 until refs.length()).mapNotNull { i ->
            val ref = refs.optJSONObject(i) ?: return@mapNotNull null
            ref.optString("@id").ifEmpty { null }
                ?: ref.optString("identifier").ifEmpty { null }?.let { "$NOAA_ALERTS_BASE$it" }
        }
    }

    /** What it is doing right now, as the app has it, is what this hour is doing. */
    private fun stampNow(data: JSONObject, zone: ZoneId) {
        val current = data.optJSONObject("current") ?: return
        val hourly = data.optJSONObject("hourly") ?: return
        val times = hourly.optJSONArray("time") ?: return
        if (current.isNull("weather_code")) return
        val hour = LocalDateTime.now(zone).toString().take(13)
        val i = (0 until times.length()).firstOrNull { times.optString(it).startsWith(hour) } ?: return
        hourly.optJSONArray("weather_code")?.put(i, current.optInt("weather_code"))
    }

    private fun checkRain(store: NotifyStore, data: JSONObject, zone: ZoneId, lat: Double, lon: Double) {
        val today = LocalDate.now(zone).toString()

        val hourly = data.optJSONObject("hourly") ?: return
        val times = hourly.optJSONArray("time") ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val probs = hourly.optJSONArray("precipitation_probability")

        val clock = LocalTime.now(zone)
        val nowKey = "${today}T%02d:00".format(Locale.US, clock.hour)
        var start = -1
        for (i in 0 until times.length()) {
            if (times.optString(i).startsWith(nowKey)) { start = i; break }
        }
        if (start == -1) return

        val span = minOf(WINDOW_HOURS, codes.length() - start)
        if (span <= 0) return
        val wet = BooleanArray(span) { PRECIP.containsKey(codes.optInt(start + it, -1)) }

        val peak = NotifyLogic.rainPeak(List(span) { severityAt(codes, start + it) }, clock.minute)
        if (peak == null) {
            // Nothing close enough yet: an earlier "rain on the way" no longer holds.
            RAIN_TAGS.forEach { withdraw(store, it) }
            return
        }
        val worst = PRECIP[codes.optInt(start + peak, -1)] ?: return

        // Back past this hour too: rain that began overnight isn't "starting" at 7 AM.
        val isWet = { i: Int -> i >= 0 && PRECIP.containsKey(codes.optInt(i, -1)) }
        var from = peak
        while (isWet(start + from - 1) || isWet(start + from - 2)) from--
        var to = peak
        while (to + 1 < span && (wet[to + 1] || (to + 2 < span && wet[to + 2]))) to++

        // Null when the forecast carried no chances for these hours.
        var peakProb: Int? = null
        if (probs != null) {
            for (j in maxOf(from, 0)..to) {
                if (probs.isNull(start + j)) continue
                peakProb = maxOf(peakProb ?: 0, probs.optInt(start + j, 0))
            }
        }
        if (worst.severity < NotifyLogic.minSeverity(store.rainLevel) ||
            !NotifyLogic.likelyEnough(worst.severity, peakProb)
        ) {
            RAIN_TAGS.forEach { withdraw(store, it) }
            return
        }

        val spellStart = parseHour(times.optString(start + from)) ?: return
        val spellEnd = parseHour(times.optString(start + to))?.plusHours(1) ?: return
        // How likely the worst of it is: rain may be sure and the thunder in it not.
        val worstProb = if (probs == null) null else (maxOf(from, 0)..to)
            .filter { severityAt(codes, start + it) == worst.severity && !probs.isNull(start + it) }
            .maxOfOrNull { probs.optInt(start + it) }
        val hereNow = from <= 0 && severityAt(codes, start) == worst.severity
        val unsure = !hereNow && NotifyLogic.onlyPossible(worstProb)
        val event = NotifyLogic.RainEvent(spellStart, spellEnd, NotifyLogic.spellSeverity(worst.severity, unsure))
        val (news, remember) = NotifyLogic.rainDecision(store.rainEvent, event)

        // A storm on its way during milder rain: the text is about when the storm gets here.
        val stormFrom = if (from > 0 || worst.severity < NotifyLogic.QUIET_BYPASS_SEVERITY) 0
        else (0..peak).first { severityAt(codes, start + it) >= NotifyLogic.QUIET_BYPASS_SEVERITY }
        val underway = from <= 0 && stormFrom == 0
        val openEnded = to == span - 1
        val first = maxOf(from, stormFrom)
        val told = if (stormFrom == 0) event
        else event.copy(start = parseHour(times.optString(start + stormFrom)) ?: spellStart)
        val name = NotifyLogic.spellName(
            (first..to).map { j -> codes.optInt(start + j, -1).takeIf { wet[j] } },
            codes.optInt(start + peak, -1), worst.label,
        )
        val turn = name.turnAt?.let { parseHour(times.optString(start + first + it)) }?.let { it to name.turnTo.orEmpty() }
        val mixed = name.turnAt != null || name.label == "Rain and Snow"
        // Worth saying if the title can't, or it starts out milder and peaks a good while later.
        val heaviestAt = parseHour(times.optString(start + peak))?.takeIf {
            name.partlyHeavy || (!mixed && peak - first >= 2 && severityAt(codes, start + first) < worst.severity)
        }
        val title = NotifyLogic.rainTitle(if (unsure) "${name.label} Possible" else name.label, underway, told, openEnded, turn)
        val body = NotifyLogic.rainBody(underway, told, openEnded, heaviestAt, if (unsure) worstProb else peakProb, turn, unsure)

        // Rain starting soon has already spoken for this spell; only something severe adds to it.
        val severe = event.severity >= NotifyLogic.QUIET_BYPASS_SEVERITY
        // Storms have a notice of their own. One spell has one notice, so it takes over from the other.
        val tag = if (severe) STORM_TAG else RAIN_TAG
        val otherTag = if (severe) RAIN_TAG else STORM_TAG
        val takesOver = WeatherNotifier.isShowing(applicationContext, otherTag) || store.isWithdrawn(otherTag)
        val soonSpoke = store.types.contains("soon") && !store.isWithdrawn(SOON_TAG) &&
            NotifyLogic.sameRain(event, store.soonStart)
        if (soonSpoke && !(news && severe)) {
            store.rainEvent = remember
            return
        }
        if (news) {
            // Left unremembered, it notifies after quiet hours if still on the way.
            if (!severe && store.isQuietNow()) return
            if (soonSpoke) WeatherNotifier.cancel(applicationContext, SOON_TAG)
        } else if (!takesOver && !quietUpdateDue(store, tag, title, body)) {
            store.rainEvent = remember
            return
        }

        val bars = (0 until minOf(span, codes.length() - start)).mapNotNull { j ->
            val prob = if (probs == null || probs.isNull(start + j)) return@mapNotNull null else probs.optInt(start + j)
            val time = parseHour(times.optString(start + j)) ?: return@mapNotNull null
            NotifyLogic.Bar(time, prob / 100f, NotifyLogic.barLevel(severityAt(codes, start + j)))
        }
        WeatherNotifier.post(
            applicationContext,
            tag,
            if (severe) WeatherNotifier.CHANNEL_STORM else WeatherNotifier.CHANNEL_RAIN,
            title,
            body,
            worst.icon,
            open = openTarget("rain", lat, lon),
            endsAt = spellEnd.atZone(zone).toInstant().toEpochMilli(),
            silent = !news,
            place = store.notifyPlaceName,
            picture = RainGraph.draw(applicationContext, "Chance each hour", bars, percent = true, labelEvery = 3),
            actions = listOf(radarAction(tag, lat, lon)),
        )
        WeatherNotifier.cancel(applicationContext, otherTag)
        RAIN_TAGS.forEach { store.setWithdrawn(it, false) }
        store.rainEvent = remember
    }

    private fun radarAction(tag: String, lat: Double, lon: Double) =
        WeatherNotifier.radarAction(applicationContext, tag, openTarget("radar", lat, lon))

    /** Takes down a notice the forecast no longer backs, and remembers that it was up. */
    private fun withdraw(store: NotifyStore, tag: String) {
        if (!WeatherNotifier.isShowing(applicationContext, tag)) return
        WeatherNotifier.cancel(applicationContext, tag)
        store.setWithdrawn(tag, true)
    }

    /**
     * Whether old news should be posted again without a sound: it was withdrawn and is
     * back, or it's still up and the wording changed. One the person dismissed stays gone.
     */
    private fun quietUpdateDue(store: NotifyStore, tag: String, title: String, body: String): Boolean =
        store.isWithdrawn(tag) || (
            WeatherNotifier.isShowing(applicationContext, tag) &&
                !WeatherNotifier.shows(applicationContext, tag, title, body)
            )

    /**
     * Rain or snow about to start where you are, from the 15-minute nowcast. Close enough,
     * it notifies now; an hour or two off, it books a run for half an hour before, when the
     * nowcast will know better. While a notice is up, it looks again until the rain starts.
     */
    private fun checkSoon(
        store: NotifyStore,
        data: JSONObject,
        zone: ZoneId,
        lat: Double,
        lon: Double,
        fromSoonRun: Boolean,
    ) {
        val minutely = data.optJSONObject("minutely_15") ?: return
        val times = minutely.optJSONArray("time") ?: return
        val precip = minutely.optJSONArray("precipitation") ?: return
        val codes = minutely.optJSONArray("weather_code")
        val now = LocalDateTime.now(zone)
        // The app's own reading has no code for each step: what the hour has falling.
        val hourly = data.optJSONObject("hourly")
        val hourCodes = hourly?.optJSONArray("weather_code")
        val byHour = hourly?.optJSONArray("time")?.let { t -> (0 until t.length()).associate { t.optString(it).take(13) to (hourCodes?.optInt(it, -1) ?: -1) } }
        val fallingNow = data.optJSONObject("current")?.let { PRECIP.containsKey(it.optInt("weather_code", -1)) } == true
        var stepNow = true
        val slots = (0 until times.length()).mapNotNull { i ->
            val end = parseHour(times.optString(i)) ?: return@mapNotNull null
            var mm = if (precip.isNull(i)) null else precip.optDouble(i).takeUnless { it.isNaN() }?.times(MM_PER_INCH)
            if (stepNow && end.isAfter(now)) {
                stepNow = false
                // The radar or a station sees it here already, so it isn't about to start.
                if (fallingNow) mm = maxOf(mm ?: 0.0, NotifyLogic.SOON_WET_MM)
            }
            val code = codes?.optInt(i, -1) ?: byHour?.get(end.minusMinutes(15).toString().take(13)) ?: -1
            val kind = when {
                THUNDER_CODES.contains(code) -> NotifyLogic.Kind.STORM
                FREEZING_CODES.contains(code) -> NotifyLogic.Kind.ICE
                SNOW_CODES.contains(code) -> NotifyLogic.Kind.SNOW
                else -> NotifyLogic.Kind.RAIN
            }
            NotifyLogic.Slot(end, mm, kind)
        }
        val soon = NotifyLogic.soonRain(slots, now)
        if (soon == null) {
            if (NotifyLogic.soonFizzled(slots, now)) withdraw(store, SOON_TAG)
            // It came early, or there's no longer a start to count down to.
            else WeatherNotifier.endCountdown(applicationContext, SOON_TAG, early = true, keepMin = NotifyLogic.SOON_STALE_MIN)
            return
        }
        if (!NotifyLogic.soonMeets(soon, store.rainLevel)) return

        val news = NotifyLogic.soonIsNew(store.soonStart, soon.start)
        if (news && soon.minutesAway > NotifyLogic.SOON_NOTIFY_MIN) {
            // A notice still up is about a start that has since slipped to this one.
            withdraw(store, SOON_TAG)
            planSoon(applicationContext, soon.minutesAway - NotifyLogic.SOON_LEAD_MIN, fromSoonRun)
            return
        }

        val spell = store.rainEvent?.takeIf { NotifyLogic.sameRain(it, soon.start) }
        val title = NotifyLogic.soonTitle(soon)
        val body = NotifyLogic.soonBody(soon, stormsLater = (spell?.severity ?: 0) >= STORM_SEVERITY)
        if (news) {
            // Left unremembered, a later check can still send it once quiet hours end.
            if (store.isQuietNow() && !NotifyLogic.soonBypassesQuiet(soon)) return
        } else if (!quietUpdateDue(store, SOON_TAG, title, body)) {
            if (WeatherNotifier.isShowing(applicationContext, SOON_TAG)) recheckSoon(soon, fromSoonRun)
            return
        }

        val startsAt = soon.start.atZone(zone).toInstant().toEpochMilli()
        WeatherNotifier.post(
            applicationContext,
            SOON_TAG,
            WeatherNotifier.CHANNEL_SOON,
            title,
            body,
            when (soon.kind) {
                NotifyLogic.Kind.SNOW -> R.drawable.ic_note_snow
                NotifyLogic.Kind.ICE -> R.drawable.ic_note_ice
                else -> R.drawable.ic_note_soon
            },
            open = openTarget("soon", lat, lon),
            // Old news an hour after it should have started.
            endsAt = startsAt + NotifyLogic.SOON_STALE_MIN * 60_000L,
            countdownTo = startsAt,
            silent = !news,
            place = store.notifyPlaceName,
            picture = RainGraph.draw(
                applicationContext, "Next 3 hours", NotifyLogic.soonBars(slots, now), percent = false, labelEvery = 1,
            ),
            actions = listOf(radarAction(SOON_TAG, lat, lon)),
        )
        // One rain, one notification: this takes over from the hourly notice about it.
        if (spell != null) RAIN_TAGS.forEach { WeatherNotifier.cancel(applicationContext, it) }
        store.setWithdrawn(SOON_TAG, false)
        store.soonStart = soon.start
        planDue(applicationContext, startsAt)
        recheckSoon(soon, fromSoonRun)
    }

    /** Look again while the notice is up, until just after the rain was due. */
    private fun recheckSoon(soon: NotifyLogic.SoonRain, fromSoonRun: Boolean) {
        val wait = (soon.minutesAway + 5).coerceAtMost(NotifyLogic.SOON_RECHECK_MIN)
        planSoon(applicationContext, wait, fromSoonRun)
    }

    // ---- First freeze, extreme heat, high wind, poor air ----

    private fun checkConditions(store: NotifyStore, data: JSONObject, zone: ZoneId, lat: Double, lon: Double) {
        val hourly = data.optJSONObject("hourly") ?: return
        val now = LocalDateTime.now(zone)
        val format = WidgetFormat(store.units)
        val types = store.types

        if (types.contains("freeze")) {
            val next = NotifyLogic.stretch(
                hoursOf(hourly, "temperature_2m"), now, NotifyLogic.FREEZE_F, within = 36, below = true,
            )
            postStretch(
                store, "freeze", next, zone, lat, lon,
                title = { "First Freeze ${NotifyLogic.dayName(it.peakAt)}" },
                body = { NotifyLogic.freezeBody(format.temp(it.peak), it.peakAt) },
                icon = R.drawable.ic_note_freeze,
                covering = setOf(NotifyLogic.Hazard.FREEZE),
                gapHours = NotifyLogic.FREEZE_GAP_HOURS,
                stillWanted = { !frozeLately(store, lat, lon) },
            )
        }
        if (types.contains("heat")) {
            val next = NotifyLogic.stretch(hoursOf(hourly, "apparent_temperature"), now, NotifyLogic.HEAT_FEELS_F)
            postStretch(
                store, "heat", next, zone, lat, lon,
                title = { "Extreme Heat ${NotifyLogic.dayName(it.peakAt)}" },
                body = { NotifyLogic.heatBody(format.temp(it.peak), it.peakAt) },
                icon = R.drawable.ic_note_heat,
                covering = setOf(NotifyLogic.Hazard.HEAT),
            )
        }
        if (types.contains("wind")) {
            val next = NotifyLogic.stretch(hoursOf(hourly, "wind_gusts_10m"), now, NotifyLogic.WIND_GUST_MPH)
            postStretch(
                store, "wind", next, zone, lat, lon,
                title = { "High Wind ${NotifyLogic.dayName(it.peakAt)}" },
                body = { s ->
                    val (value, unit) = format.wind(s.peak)
                    NotifyLogic.windBody(value + unit, s.peakAt)
                },
                icon = R.drawable.ic_note_wind,
                covering = setOf(NotifyLogic.Hazard.WIND, NotifyLogic.Hazard.TORNADO),
            )
        }
    }

    private fun checkAir(store: NotifyStore, lat: Double, lon: Double) {
        val data = JSONObject(
            httpGet("$AIR_URL?latitude=$lat&longitude=$lon&hourly=us_aqi&forecast_days=3&timezone=auto"),
        )
        val zone = zoneOf(data.optString("timezone"))
        val hours = hoursOf(data.optJSONObject("hourly") ?: return, "us_aqi")
        postStretch(
            store, "air", NotifyLogic.stretch(hours, LocalDateTime.now(zone), NotifyLogic.BAD_AQI), zone, lat, lon,
            title = { "Poor Air Quality ${NotifyLogic.dayName(it.peakAt)}" },
            body = { NotifyLogic.airBody(it.peak.roundToInt(), it.peakAt) },
            icon = R.drawable.ic_note_air,
            covering = setOf(NotifyLogic.Hazard.AIR),
        )
    }

    private fun hoursOf(hourly: JSONObject, key: String): List<Pair<LocalDateTime, Double?>> {
        val times = hourly.optJSONArray("time") ?: return emptyList()
        val values = hourly.optJSONArray(key) ?: return emptyList()
        return (0 until times.length()).mapNotNull { i ->
            val time = parseHour(times.optString(i)) ?: return@mapNotNull null
            time to if (values.isNull(i)) null else values.optDouble(i).takeUnless { it.isNaN() }
        }
    }

    /**
     * One notice per stretch of freeze, heat, wind or bad air, updated quietly while it's
     * up and taken down if the forecast drops it.
     * @param covering NWS alerts about the same thing: with one in the tray, this stays out.
     * @param stillWanted a last, slower check, made only when it would otherwise notify.
     */
    private fun postStretch(
        store: NotifyStore,
        type: String,
        next: NotifyLogic.Stretch?,
        zone: ZoneId,
        lat: Double,
        lon: Double,
        title: (NotifyLogic.Stretch) -> String,
        body: (NotifyLogic.Stretch) -> String,
        icon: Int,
        covering: Set<NotifyLogic.Hazard>,
        gapHours: Long = NotifyLogic.STRETCH_GAP_HOURS,
        stillWanted: () -> Boolean = { true },
    ) {
        val tag = conditionTag(type)
        if (next == null) {
            withdraw(store, tag)
            return
        }
        val last = store.stretchEnd(type)
        val news = NotifyLogic.stretchIsNew(last, next, gapHours)
        if (news) {
            if (store.isQuietNow()) return
            if (!stillWanted()) return
            val alerted = store.alertThreads().any {
                NotifyLogic.hazardOf(it.event) in covering && WeatherNotifier.isShowing(applicationContext, it.tag)
            }
            if (alerted) {
                store.setStretchEnd(type, next.end)
                return
            }
        } else {
            // A later stretch inside the gap (the second freeze) isn't an update to the first.
            val same = NotifyLogic.stretchIsNew(last, next).not()
            if (!same || !quietUpdateDue(store, tag, title(next), body(next))) {
                if (same && last != null && next.end.isAfter(last)) store.setStretchEnd(type, next.end)
                return
            }
        }
        WeatherNotifier.post(
            applicationContext,
            tag,
            WeatherNotifier.CHANNEL_CONDITIONS,
            title(next),
            body(next),
            icon,
            open = openTarget(type, lat, lon),
            endsAt = next.end.atZone(zone).toInstant().toEpochMilli(),
            silent = !news,
            place = store.notifyPlaceName,
        )
        store.setWithdrawn(tag, false)
        store.setStretchEnd(type, if (last != null && last.isAfter(next.end)) last else next.end)
    }

    /** Whether it has already frozen in the last weeks, so the next freeze isn't the first. */
    private fun frozeLately(store: NotifyStore, lat: Double, lon: Double): Boolean {
        val today = LocalDate.now().toString()
        // Asked once a day at most: through the winter the answer stays yes.
        if (store.notifiedDate("froze") == today) return true
        val url = "$FORECAST_URL?latitude=$lat&longitude=$lon&daily=temperature_2m_min" +
            "&temperature_unit=fahrenheit&timezone=auto&past_days=${NotifyLogic.FREEZE_LOOKBACK_DAYS}&forecast_days=1"
        val daily = JSONObject(httpGet(url)).optJSONObject("daily") ?: return true
        val lows = daily.optJSONArray("temperature_2m_min") ?: return true
        // The last one is today, whose low may be the freeze itself.
        val froze = (0 until lows.length() - 1).any { !lows.isNull(it) && lows.optDouble(it) <= NotifyLogic.FREEZE_F }
        if (froze) store.markNotifiedDate("froze", today)
        return froze
    }

    private fun parseHour(iso: String): LocalDateTime? = try {
        LocalDateTime.parse(iso)
    } catch (e: Exception) {
        null
    }

    private fun severityAt(codes: JSONArray, index: Int): Int =
        PRECIP[codes.optInt(index, -1)]?.severity ?: 0

    /** The caller has checked that the summary is due and hasn't gone out today. */
    private fun checkTomorrow(store: NotifyStore, data: JSONObject, lat: Double, lon: Double) {
        val today = LocalDate.now().toString()

        val daily = data.optJSONObject("daily") ?: return
        val highs = daily.optJSONArray("temperature_2m_max") ?: return
        val lows = daily.optJSONArray("temperature_2m_min") ?: return
        // [0] = today, [1] = tomorrow, [2..] = rest of the week.
        if (highs.length() < 2 || lows.length() < 2) return
        if (highs.isNull(1) || lows.isNull(1)) return

        val high = highs.optDouble(1)
        val low = lows.optDouble(1)
        if (high.isNaN() || low.isNaN()) return
        val avg = (high + low) / 2

        // Compare tomorrow with up to the next 4 days, as WeatherOverview does.
        val compareCount = minOf(4, highs.length() - 2)
        var weekContext = ""
        if (compareCount >= 2) {
            var sum = 0.0
            for (i in 2..compareCount + 1) sum += (highs.optDouble(i) + lows.optDouble(i)) / 2
            val diff = avg - sum / compareCount
            weekContext = when {
                diff > 8 -> ", notably warmer than the rest of the week"
                diff > 3 -> ", warmer than the rest of the week"
                diff < -8 -> ", notably cooler than the rest of the week"
                diff < -3 -> ", cooler than the rest of the week"
                else -> ""
            }
        }

        val code = daily.optJSONArray("weather_code")?.optInt(1, -1) ?: -1
        val chance = daily.optJSONArray("precipitation_probability_max")?.let { if (it.isNull(1)) null else it.optInt(1) }
        val falls = when {
            THUNDER_CODES.contains(code) -> "thunderstorms"
            FREEZING_CODES.contains(code) -> "freezing rain"
            code == 77 -> "sleet"
            code == 68 -> "rain and snow"
            SNOW_CODES.contains(code) -> "snow"
            SHOWER_CODES.contains(code) -> "showers"
            RAIN_CODES.contains(code) -> "rain"
            else -> null
        }
        val condition = when {
            falls != null -> NotifyLogic.tomorrowWet(falls, chance)
            FOG_CODES.contains(code) -> " and foggy"
            code in 4..6 -> " and hazy"
            code == 3 -> " and overcast"
            code == 2 -> " and partly cloudy"
            code == 0 || code == 1 -> " and mostly sunny"
            else -> ""
        }

        // Wind only earns a mention when it is the thing you would have noticed.
        // The same bands as windWord in src/utils/briefing.js.
        // Each day's wind is its strongest hour's, as in the app.
        val tomorrow = daily.optJSONArray("time")?.optString(1).orEmpty()
        val strongest = { field: String ->
            data.optJSONObject("hourly")?.let { hoursOf(it, field) }.orEmpty()
                .filter { it.first.toLocalDate().toString() == tomorrow }.mapNotNull { it.second }.maxOrNull() ?: 0.0
        }
        val sustained = strongest("wind_speed_10m")
        val gusts = strongest("wind_gusts_10m")
        val windNote = when {
            gusts >= 45 || sustained >= 30 -> ", very windy"
            gusts >= 30 || sustained >= 20 -> ", windy"
            gusts >= 22 || sustained >= 14 -> ", breezy"
            else -> ""
        }

        val unit = store.unit
        // What to wear leads, as on the Briefing card; then the numbers.
        val outfit = daily.optJSONArray("time")?.optString(1)?.ifEmpty { null }?.let { tomorrowOutfit(data, it) }
        WeatherNotifier.post(
            applicationContext,
            "tomorrow-weather",
            WeatherNotifier.CHANNEL_DAILY,
            "Tomorrow's Weather",
            (outfit?.let { "$it. " } ?: "") +
                "High ${fmtTemp(high, unit)}, Low ${fmtTemp(low, unit)}$condition$windNote$weekContext.",
            R.drawable.ic_note_tomorrow,
            open = openTarget("tomorrow", lat, lon),
            place = store.notifyPlaceName,
        )
        store.markNotifiedDate("tomorrow", today)
    }

    /**
     * What to wear on [dateStr] (the place's local date): the 6 to 10 AM chill, the
     * afternoon's warmth and the evening's, and any rain or snow from 6 AM to 10 PM.
     */
    private fun tomorrowOutfit(data: JSONObject, dateStr: String): String? {
        val hourly = data.optJSONObject("hourly") ?: return null
        val times = hourly.optJSONArray("time") ?: return null
        val feels = hourly.optJSONArray("apparent_temperature") ?: return null
        val codes = hourly.optJSONArray("weather_code")
        val probs = hourly.optJSONArray("precipitation_probability")
        var morning = Double.NaN
        var afternoon = Double.NaN
        var evening = Double.NaN
        var sureKind: String? = null
        var maybeKind: String? = null
        for (i in 0 until times.length()) {
            val t = times.optString(i)
            if (!t.startsWith(dateStr) || t.length < 13) continue
            val h = t.substring(11, 13).toIntOrNull() ?: continue
            val f = if (feels.isNull(i)) Double.NaN else feels.optDouble(i)
            if (!f.isNaN()) {
                when (h) {
                    in 6..9 -> morning = if (morning.isNaN()) f else minOf(morning, f)
                    in 12..17 -> afternoon = if (afternoon.isNaN()) f else maxOf(afternoon, f)
                    in 18..21 -> evening = if (evening.isNaN()) f else minOf(evening, f)
                }
            }
            if (h !in 6..21 || codes == null) continue
            val code = codes.optInt(i, -1)
            val pop = if (probs == null || probs.isNull(i)) null else probs.optInt(i)
            val kind = when {
                SNOW_CODES.contains(code) || FREEZING_CODES.contains(code) -> "boots"
                RAIN_CODES.contains(code) || SHOWER_CODES.contains(code) || THUNDER_CODES.contains(code) -> "umbrella"
                pop != null && pop >= 50 -> "umbrella"
                else -> null
            } ?: continue
            // Boots outrank an umbrella.
            if (pop == null || pop >= 40) {
                if (sureKind != "boots") sureKind = kind
            } else if (pop >= 20) {
                if (maybeKind != "boots") maybeKind = kind
            }
        }
        return NotifyLogic.outfitText(
            morning.takeUnless { it.isNaN() },
            afternoon.takeUnless { it.isNaN() },
            evening.takeUnless { it.isNaN() },
            sureKind ?: maybeKind,
            sureKind != null,
        )
    }

    /** Forecasts are fetched in Fahrenheit; the page's unit choice is applied here. */
    private fun fmtTemp(fahrenheit: Double, unit: String): String =
        if (unit == "C") "${((fahrenheit - 32) * 5 / 9).roundToInt()}°" else "${fahrenheit.roundToInt()}°"

    private fun zoneOf(timezone: String): ZoneId = try {
        if (timezone.isEmpty()) ZoneId.systemDefault() else ZoneId.of(timezone)
    } catch (e: Exception) {
        ZoneId.systemDefault()
    }

    /** Open-Meteo by default, minding its quota; [nws], or another service with its own [agent]. */
    private fun httpGet(url: String, nws: Boolean = false, agent: String? = if (nws) NWS_USER_AGENT else null): String {
        if (agent == null) OpenMeteoQuota.check(applicationContext)
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
            if (agent != null) setRequestProperty("User-Agent", agent)
        }
        try {
            if (conn.responseCode == 429 && agent == null) {
                OpenMeteoQuota.note429(applicationContext, conn.errorStream?.bufferedReader()?.use { it.readText() })
            }
            if (conn.responseCode !in 200..299) throw HttpException(conn.responseCode)
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private class HttpException(val code: Int) : IOException("HTTP $code")

    companion object {
        private val LOCK = Any()

        private const val AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
        private const val FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
        private const val MM_PER_INCH = 25.4
        private const val MAX_OUTLINE_CHARS = 40_000
        /** Prefix that turns a CAP identifier into the id the alerts feed uses. */
        private const val NOAA_ALERTS_BASE = "https://api.weather.gov/alerts/"
        internal const val NWS_USER_AGENT =
            "AlekWeatherApp/1.0 (+https://github.com/aleksandarangelov06/Alek-Weather)"

        /** What one WMO weather code means for the notification. */
        private data class Precip(val severity: Int, val label: String, val icon: Int)

        private val PRECIP = mapOf(
            99 to Precip(100, "Severe Thunderstorms", R.drawable.ic_note_storm),
            97 to Precip(99, "Hail", R.drawable.ic_note_storm),
            96 to Precip(98, "Heavy Thunderstorms", R.drawable.ic_note_storm),
            95 to Precip(95, "Thunderstorms", R.drawable.ic_note_storm),
            67 to Precip(90, "Freezing Rain", R.drawable.ic_note_ice),
            66 to Precip(85, "Light Freezing Rain", R.drawable.ic_note_ice),
            57 to Precip(80, "Freezing Drizzle", R.drawable.ic_note_ice),
            56 to Precip(75, "Light Freezing Drizzle", R.drawable.ic_note_ice),
            82 to Precip(70, "Violent Downpours", R.drawable.ic_note_rain),
            76 to Precip(68, "Blizzard", R.drawable.ic_note_snow),
            75 to Precip(65, "Heavy Snow", R.drawable.ic_note_snow),
            86 to Precip(63, "Heavy Snow Showers", R.drawable.ic_note_snow),
            65 to Precip(60, "Heavy Rain", R.drawable.ic_note_rain),
            73 to Precip(50, "Snow", R.drawable.ic_note_snow),
            63 to Precip(46, "Rain", R.drawable.ic_note_rain),
            81 to Precip(45, "Rain Showers", R.drawable.ic_note_rain),
            55 to Precip(40, "Heavy Drizzle", R.drawable.ic_note_rain),
            71 to Precip(30, "Light Snow", R.drawable.ic_note_snow),
            85 to Precip(28, "Light Snow Showers", R.drawable.ic_note_snow),
            68 to Precip(27, "Rain and Snow", R.drawable.ic_note_snow),
            77 to Precip(26, "Sleet", R.drawable.ic_note_snow),
            61 to Precip(25, "Light Rain", R.drawable.ic_note_rain),
            80 to Precip(24, "Light Showers", R.drawable.ic_note_rain),
            53 to Precip(20, "Drizzle", R.drawable.ic_note_rain),
            51 to Precip(18, "Light Drizzle", R.drawable.ic_note_rain),
        )

        /** Thunderstorms and up in [PRECIP]. */
        private const val STORM_SEVERITY = 95

        /** Types read from the hourly forecast by checkConditions; "air" has its own source. */
        private val FORECAST_CONDITIONS = setOf("freeze", "heat", "wind")
        private val CONDITIONS = FORECAST_CONDITIONS + "air"
        private fun conditionTag(type: String) = "condition-$type"

        /** Codes that describe tomorrow in one phrase, for the daily summary. */
        private val RAIN_CODES = setOf(51, 53, 55, 61, 63, 65)
        private val SHOWER_CODES = setOf(80, 81, 82)
        private val SNOW_CODES = setOf(68, 71, 73, 75, 76, 77, 85, 86)
        private val THUNDER_CODES = setOf(95, 96, 97, 99)
        private val FREEZING_CODES = setOf(56, 57, 66, 67)
        private val FOG_CODES = setOf(45, 48)

        /** How far ahead the precipitation scan looks. */
        private const val WINDOW_HOURS = 12

        /** One notification for precipitation, replaced as the forecast changes. */
        private const val RAIN_TAG = "rain-forecast"

        /** Its louder counterpart for severe precipitation; only one of the two is up at a time. */
        private const val STORM_TAG = "storm-forecast"
        private val RAIN_TAGS = listOf(RAIN_TAG, STORM_TAG)

        /** One notification for rain starting soon. */
        private const val SOON_TAG = "rain-soon"

        private const val PERIODIC_WORK = "weather-check"
        private const val ALERTS_WORK = "weather-alerts"
        private const val ONE_SHOT_WORK = "weather-check-now"
        private const val SUMMARY_WORK = "weather-summary"
        private const val SOON_WORK = "weather-soon"
        private const val DUE_WORK = "weather-soon-due"

        private const val KEY_MODE = "mode"
        private const val MODE_SUMMARY = "summary"
        private const val MODE_SOON = "soon"
        private const val MODE_DUE = "due"
        private const val MODE_HOURLY = "hourly"
        private const val MODE_ALERTS = "alerts"

        /** Book the summary's own run when it is due within this long (hourly runs, plus slack). */
        private const val PLAN_AHEAD_SEC = 75 * 60L

        private fun online() =
            Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun schedule(context: Context, store: NotifyStore) {
            val request = PeriodicWorkRequestBuilder<WeatherCheckWorker>(1, TimeUnit.HOURS)
                .setInputData(workDataOf(KEY_MODE to MODE_HOURLY))
                .setConstraints(online())
                .build()
            val wm = WorkManager.getInstance(context)
            wm.enqueueUniquePeriodicWork(PERIODIC_WORK, ExistingPeriodicWorkPolicy.UPDATE, request)
            if (store.types.contains("alerts")) scheduleAlerts(context, ExistingPeriodicWorkPolicy.UPDATE)
            else wm.cancelUniqueWork(ALERTS_WORK)
        }

        /** A tornado warning can come and go within the hour: every 15 minutes, WorkManager's least. */
        private fun scheduleAlerts(context: Context, policy: ExistingPeriodicWorkPolicy) {
            val request = PeriodicWorkRequestBuilder<WeatherCheckWorker>(15, TimeUnit.MINUTES)
                .setInputData(workDataOf(KEY_MODE to MODE_ALERTS))
                .setConstraints(online())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(ALERTS_WORK, policy, request)
        }

        /** Settings may have changed the place: rain and the rest start over for the new one. */
        fun placeMaybeMoved(context: Context, store: NotifyStore, before: Pair<Double?, Double?>) {
            val lat = store.notifyLatitude ?: return
            val lon = store.notifyLongitude ?: return
            val oldLat = before.first ?: return
            val oldLon = before.second ?: return
            // About 5 km; a nudge within town is the same weather.
            if (kotlin.math.abs(lat - oldLat) < 0.05 && kotlin.math.abs(lon - oldLon) < 0.05) return
            WorkManager.getInstance(context).cancelUniqueWork(SOON_WORK)
            (RAIN_TAGS + SOON_TAG + CONDITIONS.map { conditionTag(it) })
                .forEach { WeatherNotifier.cancel(context, it) }
            store.forgetForecasts(CONDITIONS)
            store.markNotifiedDate("froze", "")
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_WORK)
            WorkManager.getInstance(context).cancelUniqueWork(ALERTS_WORK)
            WorkManager.getInstance(context).cancelUniqueWork(SUMMARY_WORK)
            WorkManager.getInstance(context).cancelUniqueWork(SOON_WORK)
        }

        /**
         * A run in [minutes] that only looks again at rain starting soon.
         * @param fromSoonRun such a run is booking the next: replacing would cancel itself.
         */
        fun planSoon(context: Context, minutes: Long, fromSoonRun: Boolean) {
            val request = OneTimeWorkRequestBuilder<WeatherCheckWorker>()
                .setInitialDelay(minutes.coerceAtLeast(1), TimeUnit.MINUTES)
                .setInputData(workDataOf(KEY_MODE to MODE_SOON))
                .setConstraints(online())
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                SOON_WORK,
                if (fromSoonRun) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.REPLACE,
                request,
            )
        }

        /** A run at [startsAt] (epoch millis) that stops the notice's countdown. Works offline. */
        private fun planDue(context: Context, startsAt: Long) {
            val request = OneTimeWorkRequestBuilder<WeatherCheckWorker>()
                .setInitialDelay((startsAt - System.currentTimeMillis()).coerceAtLeast(0), TimeUnit.MILLISECONDS)
                .setInputData(workDataOf(KEY_MODE to MODE_DUE))
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(DUE_WORK, ExistingWorkPolicy.REPLACE, request)
        }

        /**
         * The hourly check alone would send tomorrow's summary at a different minute each
         * day. When the chosen time is near, this books a run for that minute. If it is
         * late (Doze), the hourly check sends the summary instead, within the grace period.
         */
        fun planSummary(context: Context, store: NotifyStore = NotifyStore(context)) {
            val wm = WorkManager.getInstance(context)
            if (!store.enabled || !store.types.contains("tomorrow")) {
                wm.cancelUniqueWork(SUMMARY_WORK)
                return
            }
            if (store.notifiedDate("tomorrow") == LocalDate.now().toString()) return
            val delay = NotifyLogic.secondsUntil(LocalTime.now(), store.summaryAt)
            if (delay > PLAN_AHEAD_SEC) return
            val request = OneTimeWorkRequestBuilder<WeatherCheckWorker>()
                .setInitialDelay(delay, TimeUnit.SECONDS)
                .setInputData(workDataOf(KEY_MODE to MODE_SUMMARY))
                .setConstraints(online())
                .build()
            wm.enqueueUniqueWork(SUMMARY_WORK, ExistingWorkPolicy.REPLACE, request)
        }

        fun checkNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<WeatherCheckWorker>()
                .setConstraints(online())
                // The app is open: its own reading, radar included, is moments away.
                .setInitialDelay(MainActivity.WIDGET_WAIT_S, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                ONE_SHOT_WORK,
                ExistingWorkPolicy.KEEP,
                request,
            )
        }
    }
}
