package com.alekweather.wear

/**
 * WMO weather codes as the watch shows them. The labels and color icons match
 * WidgetModel.CODES in the phone app; keep the two in step.
 */
object Conditions {
    private class Entry(val label: String, val day: Int, val night: Int = day)

    private val CODES = mapOf(
        0 to Entry("Clear Sky", R.drawable.wx_sun, R.drawable.wx_moon),
        1 to Entry("Mainly Clear", R.drawable.wx_sun_small, R.drawable.wx_moon),
        2 to Entry("Partly Cloudy", R.drawable.wx_sun_cloud, R.drawable.wx_cloud),
        3 to Entry("Overcast", R.drawable.wx_cloud),
        4 to Entry("Smoke", R.drawable.wx_haze, R.drawable.wx_haze_night),
        5 to Entry("Haze", R.drawable.wx_haze, R.drawable.wx_haze_night),
        6 to Entry("Dust", R.drawable.wx_haze, R.drawable.wx_haze_night),
        45 to Entry("Foggy", R.drawable.wx_fog_bright),
        48 to Entry("Rime Fog", R.drawable.wx_fog_bright),
        51 to Entry("Light Drizzle", R.drawable.wx_sun_rain, R.drawable.wx_rain),
        53 to Entry("Moderate Drizzle", R.drawable.wx_sun_rain, R.drawable.wx_rain),
        55 to Entry("Heavy Drizzle", R.drawable.wx_rain),
        56 to Entry("Light Freezing Drizzle", R.drawable.wx_rain),
        57 to Entry("Freezing Drizzle", R.drawable.wx_rain),
        61 to Entry("Light Rain", R.drawable.wx_rain_light),
        63 to Entry("Moderate Rain", R.drawable.wx_rain),
        65 to Entry("Heavy Rain", R.drawable.wx_rain_heavy),
        66 to Entry("Light Freezing Rain", R.drawable.wx_rain),
        67 to Entry("Freezing Rain", R.drawable.wx_rain),
        68 to Entry("Rain and Snow", R.drawable.wx_mix),
        71 to Entry("Light Snow", R.drawable.wx_snow_light),
        73 to Entry("Moderate Snow", R.drawable.wx_snow),
        75 to Entry("Heavy Snow", R.drawable.wx_snow_heavy),
        76 to Entry("Blizzard", R.drawable.wx_blizzard),
        77 to Entry("Sleet", R.drawable.wx_snow_light),
        80 to Entry("Light Showers", R.drawable.wx_sun_rain, R.drawable.wx_rain),
        81 to Entry("Moderate Showers", R.drawable.wx_rain),
        82 to Entry("Violent Showers", R.drawable.wx_storm),
        85 to Entry("Light Snow Showers", R.drawable.wx_snow_light),
        86 to Entry("Heavy Snow Showers", R.drawable.wx_snow_heavy),
        95 to Entry("Thunderstorm", R.drawable.wx_storm),
        96 to Entry("Heavy Thunderstorm", R.drawable.wx_storm_strong),
        97 to Entry("Hail", R.drawable.wx_hail),
        99 to Entry("Severe Thunderstorm", R.drawable.wx_storm_strong),
    )

    fun label(code: Int): String = CODES[code]?.label ?: "Unknown"

    /** The color icon, for the tile and the app. */
    fun icon(code: Int, isDay: Boolean): Int {
        val e = CODES[code] ?: return R.drawable.wx_therm
        return if (isDay) e.day else e.night
    }

    /** Every color icon, for the tile's resource list. */
    val ICONS: List<Int> = (CODES.values.flatMap { listOf(it.day, it.night) } + R.drawable.wx_therm).distinct()

    /** A one-color icon, for complications (the watch face tints it). */
    fun monoIcon(code: Int, isDay: Boolean): Int = when (code) {
        0, 1 -> if (isDay) R.drawable.ic_notify_sun else R.drawable.ic_wear_moon
        2 -> if (isDay) R.drawable.ic_notify_sun else R.drawable.ic_notify_cloud
        56, 57, 66, 67 -> R.drawable.ic_notify_ice
        68, 71, 73, 75, 76, 77, 85, 86 -> R.drawable.ic_notify_snow
        95, 96, 97, 99 -> R.drawable.ic_notify_storm
        in 51..82 -> R.drawable.ic_notify_rain
        else -> R.drawable.ic_notify_cloud
    }
}
