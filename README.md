# Alek Weather

A weather app for the web and Android. The forecast comes from Open-Meteo. In the US, the current conditions are also checked against the National Weather Service and NOAA's live radar.

That check exists because forecast models are often wrong about right now. Open-Meteo's model once had "Violent Showers" on screen on a dry, sunny afternoon. So the app trusts station reports, warnings and radar over the model whenever it has them, and the note at the bottom of the forecast tells you which one it went with.

[Web app](https://aleksandarangelov06.github.io/Alek-Weather/) · [Android APK](https://github.com/aleksandarangelov06/Alek-Weather/releases/latest/download/AlekWeather.apk) · [Releases](https://github.com/aleksandarangelov06/Alek-Weather/releases)

Current release: web 4.1.4 Beta, Android 3.4 Beta.

## What it does

The main screen opens on the temperature, with the sky, its name and today's high and low beside it. "Feels like" is under it. A stack of cards follows. By default, from the top:

- **Today's line**: what the current weather above it doesn't say. One sentence for rain or snow later today ("Rain after 9 PM"), which steps aside while the rain card is showing, and up to two chips for serious hazards (such as thunderstorms, freezing rain, dense fog or bitter cold). Tap a chip for its hours. On a dry, ordinary day there's nothing here. The Web style has a fuller **Briefing** instead: how today or tomorrow feels, what to wear, what to watch for and what it's good for.
- **Precipitation**: the next hour in 15-minute steps. It also says when rain or snow has just started or stopped.
- **Hourly forecast**: a timeline you can switch between temperature, feels like, chance of rain, wind, humidity and UV. A strip down its side shows the sky hour by hour, one band per stretch of the same weather, each named once.
- **Daily forecast**: the next seven days as a list. **Show 15 days** opens the rest. Each day has its high and low at the ends of a track, with a pill marking its part of the whole range and, on today's, a dot for the temperature now. Tap a day for its page: its high, low and chance of rain or snow, then its hours on the same timeline as the hourly forecast, one reading at a time. Today starts from now. A day with rain or snow says how much falls, or its chance; its page says when ("Until 8 PM", "Evening", "All day").
- **Radar**: tap to open it full screen.
- **Details**: a two-column list of what to wear now, a score for getting out (being outdoors, driving and exercise), precipitation, storms, humidity, wind, pressure, visibility, the next sunrise or sunset, UV index, air quality, and how today compares with normal. With color coding on, a tile fills with honey, coral or raspberry as its reading goes from mild to severe; Alerts leaves the fine ones plain, and All colors them green. Clothing opens the day's clothes hour by hour, today and tomorrow. Activities opens with the best time to go out, then why each one scores what it does and its hours.

The order is yours. Settings > Tiles > Forecast layout puts a bar on each card of the forecast itself, to drag it or step it up or down. Today's line stays at the top. The rows inside Details can be put in any order too, under Settings > Tiles > Details.

Each Details row opens into a full page with more behind it: today's rain total and the peak over the next day, a storm risk level worked out from rain chance, gusts and CAPE, dew point, the pressure trend, the lowest visibility ahead, first light, golden hour and last light, and the AQI broken down by pollutant.

**Averages** compares today with the last 30 years. The Temperature view draws today's forecast hour by hour over the range temperatures usually fall in on this date, with the average high and low and the warmest and coldest the date has been. The Precipitation view says how often it's wet this time of year and how much a typical day gets. Both end with monthly averages. The numbers come from ERA5 reanalysis through Open-Meteo's archive, and each date's normals use the 3 days either side of it. In the web layout, it's under Details > Past years.

### Places and alerts

Search for anywhere, or use your current location. Holding the search button skips the search page and locates you. You can save places and make one Home, which is what the app opens on. **Explore**, at the bottom of the search page, finds places by the weather they're having now, from heavy rain to clear nights, and lists the notable US alerts.

With no forecast open, the phone's start screen shows the weather and sky at the last place you opened, with a search bar and your other places below it. Hold a place for more options.

Active NWS alerts show up above the forecast. Open one to read it in full and see a map of the area it covers.

### Radar

In the US the radar timeline plays observed frames first, then carries on into the HRRR model's forecast, marked Forecast by the time. By default it uses NOAA's MRMS national mosaic when zoomed out and switches to the nearest NEXRAD station up close. Outside the US it's RainViewer, observed frames only.

Hold a spot on the full-size map (or right-click it) to see the place there and its weather now, and to open its forecast.

You can pin it to one source in Settings > Radar:

- **MRMS**: about 1 km resolution, smooth at any zoom, updated about every 2 minutes in the lower 48.
- **NEXRAD**: the nearest single station at 0.25 km, the sharpest view, but it only reaches about 230 km.
- **RainViewer**: global, but coarser and updated less often.

The same screen has the timeline setting (observed and forecast on one scrubber, or split behind a toggle) and Enhanced accuracy, which is explained further down.

### Looks

There are three styles: iOS, with frosted-glass cards; Android, using Material You colors; and Web, a desktop and tablet layout. Its Home opens on the weather now and the day in words, then the next 24 hours, the week beside a small radar, and the conditions. The full radar map has a tab of its own. Settings > Appearance > Home layout switches to the earlier layout, where Home is the full-window map with the forecast beside it. While a storm is on or near, the Storm Center is a glowing tab at the end of the row; the rest of the time it's hidden. On the other two styles a card under the current weather opens it while a storm is on or near, and says when the storm is at its worst and when it eases. The Storms page in Details links to it then too. Web isn't offered on phones because its header doesn't fit.

Each style has light and dark themes. On Android 12 and later, the Android app can also take its colors from your wallpaper.

Behind the forecast there's an animated sky that matches the weather (rain, snow, drifting clouds, fog, lightning), which can tilt with your phone. Other options:

- how much of the sky shows through the cards
- 3D or 2D icons, animated or still
- color coding readings by how hot, cold or severe they are

### The Android app

The APK is the same web app in a native shell, with its own copy of the build. It doesn't load the website. It adds a few things the web can't do:

- Notifications for rain, snow and storms on the way, rain or snow about to start where you are (from the 15-minute nowcast, up to 45 minutes ahead, with a countdown), weather alerts (US, Canada, Germany and Norway), and a summary of tomorrow, for your Home place (or your first saved place if there's no Home), or for where your phone was when you last opened the app. You can also turn on the first freeze, extreme heat, high wind and poor air quality, and choose how much rain is worth a notice. Rain notices expand to a graph and have a button for the radar; lesser alerts can be muted. The forecast is checked about once an hour in the background and alerts about every 15 minutes, even with the app closed. During quiet hours (10 pm to 7 am unless you change them), only severe weather and severe alerts come through. The summary arrives at a time you pick, and the app has its own sounds for severe weather, weather alerts, rain on the way and smaller events, which you can change for each kind. Tapping a notification opens that alert, or the forecast it was about.
- Home-screen widgets for the same place: Compact (2×2), Now + 3-day and Hourly (4×2), Details & conditions (4×3), and a Big combo (4×4) with any active NWS alert on top. Each leads with what happens next ("Rain from 3 PM"). Hourly and Big combo chart the next 12 hours over bands of weather, and Details shows sunrise to sunset with four readings you pick. They show the app's own reading, radar included, whenever it loads that place; in between they fetch their own, from your forecast source, with the nearest station's weather in the US and the app's check on doubtful light rain. On the smaller widgets an alert takes that line's place, and the Weather icon widget (1×1) gets a red dot; tapping the alert opens it in the app. Each one has a theme, Default (the app's own look) or Android (Material You), and a background: Sky (follows the weather like the app's background), Theme colors (navy or your wallpaper's colors, in light, dark or following the system) or Frosted glass, picked when you add it and changed later by holding it. They refresh about every 30 minutes, whenever you open the app, and when you tap the refresh button.
- Updates from GitHub, automatically. Every few hours the app checks for a newer release in the background and downloads it. On Android 12 and later it installs itself when you're not using the app; on older versions a notification lets you install it. You can turn this off, or check any time, in Settings > App updates.
- Haptics on presses, which you can turn off under Settings > Touch.
- A Wear OS app with a tile and a watch face complication. It shows the same place and reading as the widgets, which the phone app sends it. When the phone hasn't sent one lately, it fetches its own from your forecast source, by the same rules. It's a separate APK, built with `build-apk.ps1 -Wear`; see [`android/README.md`](android/README.md#wear-os).
- Android's predictive back gesture, a native launch screen, and status and navigation bars that match the sky.

### Speed and offline

The last reading for up to five recently opened places stays on the device for a day, so the app opens straight onto it and refreshes in the background. After that, a reading refreshes once it's 10 minutes old, and the radar check repeats every 5 minutes while the app is open.

The web app is a PWA. Once it's installed, the app itself loads without a connection, though forecasts still need one. When a new version is deployed, a bar at the bottom offers to reload onto it; nothing reloads on its own.

A slow NWS, radar or air quality service can't hold the forecast up for long. Air quality never holds it: its tile fills in when it lands. Once Open-Meteo has answered, the forecast waits at most 2.5 seconds more for the NWS and at most 3.5 seconds from the start for the radar. On a launch with no recent forecast saved, while the launch screen is up, those waits are 1 and 1.5 seconds, so the app opens sooner. Either one that answers later is added when it arrives.

Open-Meteo is free, but each internet connection gets about 600 requests a minute, 5,000 an hour and 10,000 a day. When that runs out (it can happen on shared Wi-Fi), the app stops asking, keeps showing what it has and tries again later. Settings > About > Help has the details.

Averages cost more. A place's first take about 30 requests for today's normals, which are kept on the device for a week, and then about 120 for the monthly averages, kept for a year. Places within about 10 km of each other share them. On the phone styles, today's load when the Details card is about to come into view, for the comparison on its Averages row; everything else waits until the Averages page is opened. They have a request limit of their own, so running out of it doesn't stop forecasts. Loading paces itself: when fewer than 150 of the minute's 600 requests are left, it waits for the next minute so forecasts still get through.

## How "right now" is decided

1. Open-Meteo provides the forecast everywhere, including a 15-minute nowcast for the next few hours.
2. In the US, the NWS hourly forecast replaces Open-Meteo's for the next day or two, and active alerts and nearby weather stations are checked.
3. The nearest station's recent report sets the current temperature, and its clouds set the sky. If a station has a recent report of rain, snow or fog, or there's an active warning, that decides the current condition. If not, a confident NWS hourly forecast can stand in for the model.
4. The nowcast then corrects anything that came only from the model. One example is a "Thunderstorm" that hasn't arrived yet, because models tend to label a whole afternoon with the storm.
5. With Enhanced accuracy on (the default), radar gets the last word, unless there's an active severe warning:
   - It reads NOAA's MRMS radar at your location and four points about 1.5 km around it. Outside the US, or when MRMS doesn't answer, it uses RainViewer.
   - If there's nothing over you and nothing falling right around you, rain or snow the forecast made up is cleared.
   - If you're inside a solid echo, precipitation shows even when the forecast says dry. The radar's strength sets how heavy it is, and the wet-bulb temperature decides rain or snow, which catches the snow that falls at 33 to 36°F.
   - A change has to show up on two radar sweeps in a row before it counts, so the edge of a passing cell doesn't flip the headline back and forth.

MRMS serves its radar as colored images without publishing what the colors mean, so the app turns the colors back into dBZ itself. That color scale was calibrated against the Iowa Environmental Mesonet's NEXRAD composite. The notes are at the top of [`src/hooks/useRadarPrecip.js`](src/hooks/useRadarPrecip.js).

## Where the data comes from

Everything is free and public, and nothing needs an API key.

| Source | Used for |
| --- | --- |
| [Open-Meteo](https://open-meteo.com/) | Forecast, nowcast, air quality, place search |
| [National Weather Service](https://www.weather.gov/documentation/services-web-api) | US hourly and daily forecasts, station observations, alerts |
| NOAA MRMS (`opengeo.ncep.noaa.gov`) | US radar map, Enhanced accuracy, in the lower 48 |
| NOAA MRMS (`mapservices.weather.noaa.gov`) | The same for Alaska, Hawaii and the territories, and the fallback for the lower 48 |
| [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/) | NEXRAD station radar, HRRR forecast radar |
| [RainViewer](https://www.rainviewer.com/api.html) | Radar outside the US, and the fallback |
| [OpenFreeMap](https://openfreemap.org/) | The map under the radar |
| [BigDataCloud](https://www.bigdatacloud.com/) | The name of the place you're standing in |
| [Nominatim](https://nominatim.org/) (OpenStreetMap) | The name of a spot picked on the radar map |
| Google Fonts | Google Sans and Inter |

## Settings

On a phone, Settings is laid out like this. The Web style has the same options, grouped into sections down the side.

- **Appearance**
  - Theme: light, dark or system. Its page also has the app style (iOS, Android, Web), Weather Effects (the animated sky, and gyroscope tilt on phones), the Material You color, card transparency, and the icons: 3D or 2D, animated or not.
  - Color Coding: per card (hourly, daily, insight, details), plus a heat glow and a frozen effect at the extremes.
- **Units**: °F/°C; wind in mph, km/h, m/s or knots; pressure in inHg, hPa or mmHg; distance (visibility, and how far away rain is on the radar card) in miles or km; precipitation in inches or mm. Switching doesn't refetch anything.
- **Tiles**
  - Forecast layout: move the cards on the forecast itself (not in the Web style).
  - Precipitation: on, off, or auto (only when it's raining or about to be).
  - Radar: Enhanced Accuracy with its sensitivity, and the source (only a choice in the US).
- **Touch** (Android app): haptics.
- **Open to Nearby Place**: the app opens to the saved place within about 15 miles of you instead of Home. Off, or anywhere else, it opens to Home. It checks again after the app has been away 15 minutes. In the Android app it uses the phone's last known position, and notifications and widgets follow the place it last opened to. In a browser (the desktop site) it opens to the place it opened to last time, then moves within a few seconds if the browser's location says otherwise. Either way the position is only compared with your saved places, never sent anywhere.
- **Notifications** (Android app): an on/off switch, then one switch each for rain and snow (with the amount worth a notice), weather alerts, extreme conditions (first freeze, extreme heat, high wind and poor air quality; off at first) and tomorrow's weather (with its time); Home or your location; quiet hours; the sound of each kind, folded away, with a Test button that also says when the phone is keeping it quiet; and a link to system notification settings.
- **Other**
  - App updates in the Android app, and an APK download link when you're in a browser on an Android phone.
  - Add to Home Screen, where the browser supports it.
  - Clear cache, which keeps your settings and places.
  - Delete all data, which doesn't.
  - About and Help.

## Installing

**Web**: just open <https://aleksandarangelov06.github.io/Alek-Weather/>. To install it, use your browser's install button (Chrome, Edge) or Settings > Add to Home Screen in the app. On an iPhone or iPad, use Share > Add to Home Screen in Safari.

**Android** (8.0 or later): download [AlekWeather.apk](https://github.com/aleksandarangelov06/Alek-Weather/releases/latest/download/AlekWeather.apk) and open it. Android will ask you to allow installs from your browser or file manager the first time. It may also warn about an unknown developer, which is normal for anything installed outside the Play Store. After that, the app keeps itself up to date (see Settings > App updates).

## Running it locally

You need Node.js 22.12 or newer (24 is what the deploy uses). There's no backend and no `.env` to set up.

```bash
git clone https://github.com/aleksandarangelov06/Alek-Weather.git
cd Alek-Weather
npm install
npm run dev        # dev server at http://localhost:5173
```

Other scripts:

```bash
npm run build      # production build into dist/ (service worker, manifest, CSP)
npm run preview    # serve that build locally
npm test           # unit tests (Vitest)
npm run test:watch
npm run lint       # ESLint
```

The build assumes it's served from `/`. For a subfolder, set `VITE_BASE_PATH`. The GitHub Pages deploy uses `/Alek-Weather/`.

To see the phone styles on a desktop, turn on your browser's device toolbar.

In dev, automated browsers (headless ones, or any with `navigator.webdriver` set) get made-up Open-Meteo replies, so tests don't use up the request limit. `?sample` turns that on in any browser, `?sample=63` picks the weather code, and `?live` uses the real service.

### Layout of the code

```text
index.html               app shell and the inline boot screen
vite.config.js           Vite, the PWA plugin and the Content Security Policy
src/
  main.jsx               entry point
  App.jsx                app state, layout and navigation
  App.css                phone styles (iOS and Android) and the sky: imports styles/app/*, in order
  WebApp.css             the Web layout: imports styles/web/*, in order
  app/                   the sky tables and the place the app opens to
  components/            cards, pages, radar, settings, search
    settings/            the settings pages and their shared controls
    web/                 the Web layout's tabs and pages
  hooks/
    useWeather.js        the forecast pipeline (loadForecast) and the weather hook
    useRadarPrecip.js    radar sampling for Enhanced accuracy
    use*Settings.js, useCardLayout.js, useBootScreen.js, ...  App's state, in parts
  utils/                 weather codes, units, themes, radar layers, haptics
android/                 the Android shell (Kotlin and Gradle) and the Wear OS app, with their own README
.github/workflows/       GitHub Pages deploy
```

A few things that aren't obvious from the file names:

- Every style is the same React app. `<html>` gets `data-shell` (`mobile` or `desktop`) and `data-platform` (`ios` or `android`), and the CSS works off those.
- Everything is fetched straight from the browser. Settings, saved places and cached readings live in `localStorage` under `alek-weather-*` keys.
- Settings, the Web layout and the map libraries are split into their own chunks. MapLibre alone is about 1.6 MB, so it only downloads when a map first opens.
- Production builds get a Content Security Policy that lists every host the app is allowed to contact. If you add a data source, add its host in `vite.config.js` too. Otherwise the production build blocks it without any visible error, while it keeps working in dev.
- `loadForecast` is shared by the main forecast and the home screen's place cards, so the two can't disagree.

### Tests

`npm test` runs in under a second. The tests cover:

- the forecast pipeline against a fake network (timeouts, stalled services, a stalled radar)
- parsing NWS data
- reading dBZ out of MRMS colors, using real colors from the calibration
- the radar's two-sweep logic, wet-bulb rain or snow, and intensity from radar strength
- the Briefing's headline, outfit and parts of the day, and its comparisons and activity ratings

`gradlew test` in `android/` runs the Kotlin tests for the notification rules, including rain starting soon.

## Building the Android app

The APK wraps the normal `vite build` output in a WebView served from `https://appassets.androidplatform.net`. [`android/README.md`](android/README.md) has the full toolchain setup: JDK 17, Gradle 8.7 and Android SDK 35, all under `~/android-tools`. Then:

```powershell
# debug build -> AlekWeather-debug.apk
powershell -ExecutionPolicy Bypass -File android\build-apk.ps1

# signed release build -> AlekWeather.apk
powershell -ExecutionPolicy Bypass -File android\build-apk.ps1 -Release
```

A release build needs `android/keystore.properties` pointing at a keystore outside the repo. Both are gitignored. Don't publish debug builds, because they're marked debuggable.

The page talks to Android through JavaScript bridges defined in `MainActivity.kt`:

- `AndroidBars`: system bar colors and insets
- `AndroidBoot`: the native launch screen
- `AndroidTheme`: the wallpaper color
- `AndroidNotify`: settings for the background worker
- `AndroidUpdate`: the updater
- `AndroidHaptics`: haptics

One gotcha: release builds are shrunk by R8, which strips code that only JavaScript calls. If you add a bridge, keep it in [`android/app/proguard-rules.pro`](android/app/proguard-rules.pro). Otherwise it works in debug and fails in release with "not a function", and nothing warns you at build time.

Notifications don't go through the page at all. `WeatherCheckWorker` runs on WorkManager about once an hour (every 15 minutes for alerts) and fetches Open-Meteo and the NWS itself, since no page script runs while the app is closed.

## Releasing

The web app deploys itself: every push to `main` builds and publishes to GitHub Pages ([`deploy.yml`](.github/workflows/deploy.yml)).

For the Android app:

1. Raise `versionCode` and set `versionName` in [`android/app/build.gradle`](android/app/build.gradle) (2.1 is `21`). `versionCode` has to go up every time.
2. Set `ANDROID_VERSION` (and `APP_CHANNEL`, `'Beta'` or empty) in [`src/utils/version.js`](src/utils/version.js) to match, and bump `version` in `package.json` if the web app changed. Add the release's main changes to [`src/utils/patchNotes.js`](src/utils/patchNotes.js), which Settings > What's New shows; a test fails until they're there.
3. Build with `-Release`.
4. Make a GitHub release tagged `vX.Y` and attach the APK as `AlekWeather.apk`. Keep the tag to plain numbers, because the updater compares tags numerically and something like `v2.2-beta` would look older. The file name matters too, since the download link points at `releases/latest/download/AlekWeather.apk`.
5. Sign every release with the same keystore. Android won't install an update signed with a different key.

## Privacy

There are no accounts, ads or analytics. Settings, places and cached forecasts stay in the browser's or app's own storage, and Settings > Delete all data wipes them.

To get a forecast, the app sends the place's coordinates to the weather services in the table above. If you use your current location, the coordinates also go to BigDataCloud to get the place's name. A spot you hold on the radar map goes to OpenStreetMap's Nominatim for its name. The Android app only asks for location so it can show local weather, and its notifications are worked out on the phone from the same public services.

## Credits

Weather data from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), the [National Weather Service](https://www.weather.gov/) and NOAA, the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/) at Iowa State, and [RainViewer](https://www.rainviewer.com/). Maps from [OpenFreeMap](https://openfreemap.org/), using [OpenMapTiles](https://openmaptiles.org/) and [OpenStreetMap](https://www.openstreetmap.org/copyright) data. Place names from [BigDataCloud](https://www.bigdatacloud.com/) and OpenStreetMap.

Built with React, Vite, vite-plugin-pwa, Leaflet, MapLibre GL, dnd-kit, Lucide and Vitest.

Made by Alek Studios™.

## License

No license yet.
