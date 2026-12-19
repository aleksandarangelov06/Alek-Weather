package com.alekweather.wear

import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.DimensionBuilders.sp
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import java.text.DateFormat
import java.util.Date

/** Now, today's high and low, and the next few hours. Tap to open the watch app. */
class WeatherTileService : TileService() {

    override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> {
        RefreshWorker.schedule(this)
        RefreshWorker.refreshIfStale(this)
        val store = WearStore(this)
        val tile = TileBuilders.Tile.Builder()
            .setResourcesVersion(RESOURCES_VERSION)
            .setFreshnessIntervalMillis(RefreshWorker.STALE_MS)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(layout(store.place, store.weather)))
            .build()
        return done(tile)
    }

    override fun onTileResourcesRequest(
        requestParams: RequestBuilders.ResourcesRequest,
    ): ListenableFuture<ResourceBuilders.Resources> {
        val resources = ResourceBuilders.Resources.Builder().setVersion(RESOURCES_VERSION)
        for (id in Conditions.ICONS) {
            resources.addIdToImageMapping(
                resourceId(id),
                ResourceBuilders.ImageResource.Builder()
                    .setAndroidResourceByResId(
                        ResourceBuilders.AndroidImageResourceByResId.Builder().setResourceId(id).build(),
                    )
                    .build(),
            )
        }
        return done(resources.build())
    }

    private fun layout(place: WearStore.Place?, weather: WearWeather?): LayoutElementBuilders.LayoutElement {
        val column = LayoutElementBuilders.Column.Builder()
            .setWidth(expand())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
        if (place == null || weather == null) {
            column.addContent(
                text(if (place == null) "Open Alek Weather on your phone" else "Getting the forecast…", 14f, GREY, maxLines = 3),
            )
            return box(column.build())
        }
        val unit = place.unit
        column
            .addContent(text(place.name.ifEmpty { "Weather" }, 13f, GREY))
            .addContent(
                LayoutElementBuilders.Row.Builder()
                    .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
                    .addContent(image(Conditions.icon(weather.code, weather.isDay), 34f))
                    .addContent(LayoutElementBuilders.Spacer.Builder().setWidth(dp(6f)).build())
                    .addContent(text(Forecast.temp(weather.tempF, unit), 34f, WHITE, bold = true))
                    .build(),
            )
            .addContent(text(weather.label, 14f, WHITE))
            .addContent(
                text("H ${Forecast.temp(weather.highF, unit)}  L ${Forecast.temp(weather.lowF, unit)}", 13f, GREY),
            )
        if (weather.hours.isNotEmpty()) {
            column.addContent(LayoutElementBuilders.Spacer.Builder().setHeight(dp(6f)).build())
            val row = LayoutElementBuilders.Row.Builder()
            weather.hours.forEachIndexed { i, h ->
                if (i > 0) row.addContent(LayoutElementBuilders.Spacer.Builder().setWidth(dp(8f)).build())
                row.addContent(
                    LayoutElementBuilders.Column.Builder()
                        .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                        .addContent(text(Forecast.hourLabel(h.hour), 11f, GREY))
                        .addContent(image(Conditions.icon(h.code, h.isDay), 18f))
                        .addContent(text(Forecast.temp(h.tempF, unit), 12f, WHITE))
                        .build(),
                )
            }
            column.addContent(row.build())
        }
        val at = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(weather.fetchedAt))
        column.addContent(LayoutElementBuilders.Spacer.Builder().setHeight(dp(4f)).build())
        column.addContent(text("Updated $at", 10f, GREY))
        return box(column.build())
    }

    /** The whole tile opens the app. */
    private fun box(content: LayoutElementBuilders.LayoutElement): LayoutElementBuilders.LayoutElement =
        LayoutElementBuilders.Box.Builder()
            .setWidth(expand())
            .setHeight(expand())
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setClickable(
                        ModifiersBuilders.Clickable.Builder()
                            .setId("open")
                            .setOnClick(
                                ActionBuilders.LaunchAction.Builder()
                                    .setAndroidActivity(
                                        ActionBuilders.AndroidActivity.Builder()
                                            .setPackageName(packageName)
                                            .setClassName(WearMainActivity::class.java.name)
                                            .build(),
                                    )
                                    .build(),
                            )
                            .build(),
                    )
                    .build(),
            )
            .addContent(content)
            .build()

    private fun text(
        value: String,
        size: Float,
        color: Int,
        bold: Boolean = false,
        maxLines: Int = 1,
    ): LayoutElementBuilders.LayoutElement =
        LayoutElementBuilders.Text.Builder()
            .setText(value)
            .setMaxLines(maxLines)
            .setMultilineAlignment(LayoutElementBuilders.TEXT_ALIGN_CENTER)
            .setFontStyle(
                LayoutElementBuilders.FontStyle.Builder()
                    .setSize(sp(size))
                    .setColor(argb(color))
                    .setWeight(if (bold) LayoutElementBuilders.FONT_WEIGHT_BOLD else LayoutElementBuilders.FONT_WEIGHT_NORMAL)
                    .build(),
            )
            .build()

    private fun image(id: Int, size: Float): LayoutElementBuilders.LayoutElement =
        LayoutElementBuilders.Image.Builder()
            .setResourceId(resourceId(id))
            .setWidth(dp(size))
            .setHeight(dp(size))
            .build()

    private fun resourceId(id: Int): String = resources.getResourceEntryName(id)

    private fun <T> done(value: T): ListenableFuture<T> =
        CallbackToFutureAdapter.getFuture { it.set(value); "tile" }

    companion object {
        /** Bump when the icon set changes, so watches fetch the images again. */
        private const val RESOURCES_VERSION = "1"
        private const val WHITE = 0xFFFFFFFF.toInt()
        private const val GREY = 0xFFB0BEC5.toInt()
    }
}
