# Alek Weather for Android

This folder builds the Android app. It's the normal `vite build` output wrapped in a WebView, plus a bit of native code for the things a web page can't do: notifications while the app is closed, self-updates, haptics, the launch screen and the system bars.

The web app stays the single source of the UI. There's no second copy to keep in sync, and nothing in the web config differs between the APK and the GitHub Pages site. It's a hand-rolled Gradle project rather than Capacitor or a Trusted Web Activity. Unlike a TWA, the APK carries its own copy of the build, so it keeps working if the Pages site is down.

For what the app does and how releases work overall, see the [main README](../README.md).

## How it works

Everything lives in `app/src/main/java/com/alekweather/app/`.

`MainActivity.kt` holds a single WebView. A `WebViewAssetLoader` serves the bundled build from `https://appassets.androidplatform.net/`, mounted at `/`. A real https origin, rather than `file://`, is what lets the Content Security Policy (`'self'`), the service worker and per-origin `localStorage` work. Mounting at `/` means the app's absolute paths (`/logo.webp` and so on) resolve unchanged, so the build's base path stays `/`. The web code detects the APK by that hostname (`IS_ANDROID_APP` in `src/utils/version.js`).

Some details that took figuring out:

- **Service worker requests skip `WebViewClient`**, so a `ServiceWorkerClientCompat` routes them through the same asset loader. Without it the app still opens, but the Workbox precache never installs and offline doesn't work.
- **Location needs two grants.** The WebView's own geolocation prompt only counts once Android's location permission is held, so `grantGeolocation` asks for that first and answers the WebView from the result. A denial isn't remembered, so the in-app locate button can ask again.
- **Links to other sites** open in the real browser. Only the app's own pages stay in the WebView.
- **The forecast starts before the page does.** `LaunchPrefetch.kt` remembers the Open-Meteo, NWS and radar-sample requests the page made in the first seconds of the last launch, sends the same ones as `onCreate` starts, and answers the page's matching requests from them in `shouldInterceptRequest`. That overlaps the network with WebView startup. It skips launches where the page fetched in the last 10 minutes (the page won't ask then), respects the Open-Meteo stand-down, and anything that doesn't match goes to the network as usual.
- **Dark mode:** the theme is `Theme.AppCompat.DayNight` with algorithmic darkening allowed, so the web app's "System" theme sees the right `prefers-color-scheme`. The window background matches the PWA's background color, so there's no white flash before the page paints.
- **Edge to edge:** the bars are transparent and the page draws behind them. A WebView only fills `env(safe-area-inset-*)` from a display cutout, so the real bar insets are pushed to the page as `--android-inset-*` CSS variables. They can also be read at startup through `AndroidBars.insets()`, so the first frame is already laid out right.
- **Bar icon colors** follow the page. A small script injected after the first paint watches `<meta name="theme-color">` and the body background (which the app keeps matched to the top and bottom of the sky), and calls `AndroidBars.setBarAppearance`. The status and navigation icons then flip between light and dark as the sky changes.
- **The launch screen** is native. `BootOverlay` shows this hour's weather where the app opens, over the place's name, from the icons and hourly plan the page saved last time (`src/utils/bootWeather.js`, read by `BootLook`). With nothing saved, or a plan over a day old, it's the logo (`res/drawable-nodpi/boot_logo.webp`, made by `scripts/logo.mjs`). It's a still picture, so a busy cold start can't make it stutter, and Android 12's own splash fades into it. The page's loading screen has the same layout, so when the overlay fades the page's copy of the icon is in the same spot, and flies to the current weather card. The page lifts the overlay through `AndroidBoot` when it's ready, with a 10-second fallback. If the overlay can't be made, the bridge isn't registered and the page shows its own boot screen instead.
- **Predictive back:** every in-app overlay (settings, search, saved places, the full-screen radar, the alert map) is a history entry in the page. While the WebView can go back, an `OnBackPressedCallback` streams the back gesture to the page as `alekback` events, and `src/utils/predictiveBack.js` animates the overlay closing under your finger. When there's nothing left to close, the callback switches off and Android plays its own back-to-home animation.
- **Backgrounded means paused.** `onPause` pauses the WebView and its timers, so the animated sky isn't redrawing hundreds of raindrops behind the launcher. The background weather check isn't affected.
- The activity is locked to portrait.

### Bridges

The page and the native side talk through JavaScript interfaces registered in `MainActivity.onCreate`:

| Name in the page | Kotlin class | Methods | Used by |
| --- | --- | --- | --- |
| `AndroidBars` | `BarsBridge` | `insets()`, `setBarAppearance(status, nav)` | `src/main.jsx`, the injected bar-color watcher |
| `AndroidBoot` | `BootBridge` | `active()`, `look(theme, plan)`, `icon(id, image)`, `lift()`, `reveal()` | `src/utils/bootStage.js`, `src/utils/bootWeather.js`, `public/boot-sky.js` |
| `AndroidTheme` | `ThemeBridge` | `systemSeed()` | `src/utils/materialTheme.js` |
| `AndroidNotify` | `NotifyBridge` | `permission()`, `requestPermission()`, `syncSettings(json)`, `openSettings()`, `openSound(kind)`, `testSound(kind)`, `takeOpen()` | `src/utils/notifications.js`, `src/hooks/useNotificationOpen.js` |
| `AndroidUpdate` | `Updater` | `currentVersion()`, `check()`, `install(url)`, `isAuto()`, `setAuto(on)`, `canInstallSilently()` | `SettingsPage.jsx`, `UpdateToast.jsx` |
| `AndroidHaptics` | `HapticBridge` | `tap()`, `heavy()` | `src/utils/haptics.js` |
| `AndroidLocation` | `LocationBridge` | `hasPermission()`, `lastKnown()`, `refresh()` | `src/utils/openPlace.js`, `src/hooks/useOpenPlace.js` |

`AndroidBoot` is only registered while the native launch screen is up.

Answers that take time come back as `CustomEvent`s on `window`: `alekupdate`, `alekupdateprogress` and `aleknotifpermission`, plus `alekback` for the back gesture, `aleknotifyopen` when a notification is tapped while the app is running, and `aleklocation` with a fresh position for Open to: Nearest.

If you add a bridge, there are two rules:

1. Add a keep rule for it in [`app/proguard-rules.pro`](app/proguard-rules.pro). R8 strips methods that only JavaScript calls, so an unlisted bridge works in debug and fails in release with "not a function", with no warning at build time.
2. Make the page cope with the bridge missing. People run older APKs with newer web code inside, and an APK built before the bridge won't have it.

## Notifications

A WebView has no Notifications API. A notification is also only useful if it arrives while the app is closed, which no page script can do. So notifications are entirely native:

1. Whenever its notification settings or the location change, the page calls `AndroidNotify.syncSettings` with the on/off switch, the enabled types, the coordinates, the temperature unit, the time for tomorrow's summary, the amount of rain worth a notice, the forecast source (`ForecastSource.kt`), and `notifyPlace` when notifications are about the phone's location instead of the place the widgets show.
2. `NotifyStore` keeps that in SharedPreferences (`alek_notif`), along with a record of what has already been sent.
3. `WeatherCheckWorker` runs on WorkManager about once an hour, every 15 minutes for alerts alone (WorkManager's minimum), and once each time the app is opened, whenever there's a network connection. It reads the same forecast as the widgets and the watch (see "One forecast" below).
4. `WeatherNotifier` posts with an icon for its kind (`res/drawable/ic_note_*`, the same Lucide icons Settings shows) to one of seven channels, so each kind has its own sound setting: "Severe weather alerts" (high importance, pops up), "Weather alerts", "Incoming storms" (high importance, pops up), "Rain & snow", "Rain starting soon", "Freeze, heat, wind & air", and "Weather tomorrow" (low, silent). The sounds are `res/raw/notify_*.ogg`, made by `scripts/notification-sounds.py`. Importance and sound can't change once a channel exists, so changing one means a new channel ID; `carryOver` copies the person's own choices from the channel it replaces. The single "weather" channel from before is deleted.
5. A notification's tap target (`WeatherNotifier.EXTRA_OPEN`, JSON with the kind and the place) goes to `MainActivity`, which holds it until the page takes it with `takeOpen()`. The page then shows that place and opens the alert's sheet, or scrolls to the hourly or daily forecast.

**One forecast.** The widgets, the notifications and the watch all say what the app says:

- While the app is open, the page hands over its finished reading, radar included, through `AndroidNotify.syncForecast` (built in `src/utils/widgetReading.js`, kept by `WidgetData.fromApp`). A check made because the app was opened waits 20 seconds for it. A reading under 10 minutes old is used without fetching.
- While it's closed, `WidgetData.fetch` makes one with `SettledForecast.kt`: a Kotlin port of the forecast source, the NWS merge, the stations and the rain checks in `src/hooks/useWeather.js` and `src/utils/weatherCodes.js`. Only the radar is missing. A rule changed there has to be changed here too.
- The port lives in `shared/src/main/java`, which both the phone app and the watch app compile.

The decisions themselves (quiet hours, alert severity, what counts as the same rain spell, the summary's timing, the wording) are in `NotifyLogic.kt`, with no Android or org.json in it, and are covered by `app/src/test/.../NotifyLogicTest.kt` (`gradlew test`).

The rules:

Quiet hours are on the phone's clock (10 pm to 7 am unless changed or turned off in Settings), not the place's, so traveling doesn't move them.

- **Incoming storms, and rain & snow:** two channels fed by one check (`checkRain`). Likely thunderstorms, freezing rain and violent downpours go to Incoming storms; the rest, and storms under a 40% chance, to Rain & snow. A spell has one notice at a time, so one replaces the other. It covers the worst spell of precipitation starting within 2.5 hours (`NotifyLogic.rainPeak`), with when it starts and how long it lasts. Checks are about an hour apart, so the notice usually comes 1.5 to 2.5 hours ahead. Each spell notifies once, and again only if it turns worse. Severe weather later in a spell gets its own notice once it is that close. Spells separated by two or more dry hours are separate, so an afternoon storm after morning showers still gets a notice. Anything lighter than plain rain needs at least a 40% chance. The notification leaves the tray when the spell should be over, or as soon as a check finds nothing starting in that time; if the same rain comes back, so does the notice, silently. Titles use clock times, and a notice still in the tray is reposted silently when its wording changes. One the person dismissed stays gone. Expanded, it shows the chance for each of the next 12 hours (`RainGraph.kt`). In quiet hours only severe weather gets through (violent downpours, freezing rain or drizzle, and thunderstorms); the rest notifies after quiet hours if it's still on the way.
- **Weather alerts:** each NWS alert for the location (`status=actual`, so no test messages), once. Canada, Germany and Norway come from their own services (`WorldAlerts.kt`, a port of `src/utils/worldAlerts.js`), with one notification per hazard since those feeds don't link an update to what it replaces. Up to 200 alert IDs are remembered. Severe and Extreme alerts go to the loud channel at any hour; lesser ones wait until quiet hours end. An update or cancellation names the alert it replaces in `references`, and takes over that alert's notification: an extension replaces it silently, while a new event or higher severity alerts again. The text is when it ends and its WHAT section (or a warning's HAZARD and IMPACT), with the first paragraph of the instructions when expanded. Lesser alerts have a "Mute this alert" button (`NotifyActionReceiver`), which silences the thread until it becomes something worse. Each alert notification times out at the alert's `ends` (or `expires`).
- **Tomorrow:** a summary of tomorrow, once a day, at the time picked in Settings (6 pm by default). It leads with what to wear, using the Briefing card's rules (`OUTFITS` in `src/utils/briefing.js`, ported to `NotifyLogic.outfitText`; keep the two in step). An hourly run that finds the time within 75 minutes books a one-off run for that minute. If Doze delays it, the next hourly run sends it instead, up to 3 hours late.

- **Rain starting soon** (its own switch and channel): rain or snow about to start where you are, read from Open-Meteo's 15-minute nowcast. It needs a dry step now and a dry step just before (so a gap in ongoing rain doesn't count), then a wet step that lasts: one with a wet step after it, or one heavy enough alone. Within 45 minutes it notifies; 45 minutes to 2 hours out, it books a run for half an hour before the start, when the nowcast knows better. A start within 90 minutes of the last one notified is the same rain. In quiet hours only heavy rain or snow gets through. While its notice is up it looks again every 15 minutes, and takes the notice down if the rain fizzles. It replaces the hourly notice about the same rain, which then stays quiet unless the spell is severe. The rules are `NotifyLogic.soonRain` and the functions after it.
- **First freeze, extreme heat, high wind, poor air quality** (off at first, one shared channel): the next stretch of hours past a threshold, within a day (36 hours for a freeze). "First" means no freeze in the last 60 days. One notice per stretch, and none while an NWS alert about the same hazard is in the tray. Air quality comes from Open-Meteo's air quality API.

What it's doing right now (by the radar, a station or the nowcast) only settles whether rain has already started; nothing notifies about what the sky is doing this minute.

WorkManager keeps the schedule in its own database, so it survives reboots, force-stops and app updates without a boot receiver of ours. Doze can push a run into the next maintenance window, so treat "hourly" as a minimum gap rather than a promise. A run that fails on the network retries with backoff instead of waiting an hour.

## Updates

The app updates itself from GitHub Releases, in one of two ways. Both live in `AppUpdater.kt`, with the page's side in `SettingsPage.jsx` and `UpdateToast.jsx`.

### Automatic (Settings > App updates > Update automatically, on by default)

- **When it checks:** `UpdateWorker` runs every 6 hours through WorkManager, including while the app is closed, and once when the app opens if the last check is older than that.
- **Download:** a newer release's APK downloads to `cacheDir/auto-update.apk`. It's kept only if it's an APK of this package with a higher `versionCode` than the installed one; otherwise that version is marked failed and skipped.
- **Install:** through a `PackageInstaller` session, never while the app is on screen, because installing replaces the running process. If the download finishes while the app is open, the install waits for `onStop`.
- **Android 12 and later:** the session asks for `USER_ACTION_NOT_REQUIRED`. An app updating itself, with `UPDATE_PACKAGES_WITHOUT_USER_ACTION`, gets to skip the confirmation, so the update installs silently. Afterwards `PackageReplacedReceiver` (`MY_PACKAGE_REPLACED`, delivered to the new version) posts an "Alek Weather updated" notification.
- **When Android still wants a confirmation** (Android 8 to 11, or 12+ when it declines to skip it): `UpdateInstallReceiver` gets `STATUS_PENDING_USER_ACTION` and posts an "Update ready" notification that opens the confirmation. The same version isn't asked about again for 24 hours.
- **Failures:** a cancelled confirmation is offered again later. Any other failure (a different signing key, for example) marks that version failed, so automatic updates leave it alone until the next release. The Update button still works.
- Notifications go to the "App updates" channel, and only show if notifications are allowed. With automatic updates on and a silent install possible, the launch-time update bar is skipped.

### Manual (Check and Update in Settings, or the update bar)

- **When it checks:** with automatic updates off (or on Android 8 to 11), 4 seconds after launch, at most every 6 hours, and when you tap Check in Settings > App updates. The automatic check only shows a bar when there's something newer. Tapping "Later" skips that version but not the next one.
- **What a check does:** `AppUpdater.fetchLatest()` asks the GitHub API for the latest release, strips the `v` from its tag and compares it as dotted numbers with the installed `versionName`. It offers the first `.apk` asset it finds.
- **What install accepts:** `install()` only takes the exact URL the last check found, under `github.com/aleksandarangelov06/Alek-Weather/releases/download/`, so the page can't hand the installer an arbitrary file.
- **The install-apps permission:** if the app isn't allowed to install apps yet, Android's settings page for it opens instead.
- **Install:** the APK downloads to the app's cache with progress reported back to the page, and is checked the same way as an automatic download. It goes to the system installer through a `FileProvider` URI, the classic screen that ends on an "Open" button, so the app comes straight back.
- **Confirmation:** Android always asks before installing, and refuses an APK signed with a different key than the installed one.

## Building

### Toolchain

You need JDK 17, Gradle 8.7, the Android SDK platform 35 and build-tools 34, all under `~/android-tools`. The build script points `JAVA_HOME` and `ANDROID_HOME` at them itself, so nothing has to be on your `PATH` and there's no `local.properties` to keep out of the repo.

```text
~/android-tools/
  jdk/jdk-17.*/     Temurin 17.
  gradle-8.7/       Gradle 8.7 or a later 8.x. AGP 8.6 needs at least 8.7.
  sdk/              ANDROID_HOME: cmdline-tools/latest, platforms/android-35,
                    build-tools/34.0.0, platform-tools
```

To set that up from scratch, download [Temurin 17][t], [Gradle 8.7][g] and the [Android command-line tools][c] into that layout (the command-line tools go in `sdk/cmdline-tools/latest`). Then accept the licenses and install the SDK packages:

```powershell
$env:JAVA_HOME = "$env:USERPROFILE\android-tools\jdk\jdk-17.0.20+8"   # your JDK folder
$sdk = "$env:USERPROFILE\android-tools\sdk"
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" --sdk_root=$sdk --licenses
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" --sdk_root=$sdk `
    platform-tools "platforms;android-35" "build-tools;34.0.0"
```

The script finds any `jdk-17*` folder by itself, so a newer 17.x patch release is fine.

[t]: https://adoptium.net/temurin/releases/?version=17&os=windows&arch=x64
[g]: https://services.gradle.org/distributions/gradle-8.7-bin.zip
[c]: https://developer.android.com/studio#command-line-tools-only

### Build

From the repo root:

```powershell
# debug: AlekWeather-debug.apk
powershell -ExecutionPolicy Bypass -File android\build-apk.ps1

# signed release: AlekWeather.apk
powershell -ExecutionPolicy Bypass -File android\build-apk.ps1 -Release

# add -Wear to any of these for the watch app too: AlekWeather-wear[-debug].apk
powershell -ExecutionPolicy Bypass -File android\build-apk.ps1 -Release -Wear

# the Play Store bundle (no self-updater): AlekWeather-play.aab
powershell -ExecutionPolicy Bypass -File android\build-apk.ps1 -Release -Play
```

There are two product flavors. `github` is the sideloaded APK, with the self-updater. `play` leaves it out: `BuildConfig.SELF_UPDATE` is false, the `AndroidUpdate` bridge isn't registered (so the page hides App updates), and `src/play/AndroidManifest.xml` removes the install permissions and the updater's receivers. Gradle task names carry the flavor: `assembleGithubRelease`, `bundlePlayRelease`, `testGithubDebugUnitTest`.

`build-apk.ps1` runs `npm run build` and wipes `app/src/main/assets`, so stale hashed bundles don't pile up. It then copies `dist/` in, runs Gradle's `assembleGithubDebug` or `assembleGithubRelease` (or the Play bundle), and copies the APK to the repo root. The assets folder and both APKs are gitignored.

Debug builds are marked debuggable, so don't publish them. Anything you share should be a `-Release` build.

Keep `build-apk.ps1` plain ASCII. Windows PowerShell 5.1 reads a `.ps1` without a BOM as ANSI, so a stray non-ASCII character, even in a comment, breaks the parser with an error on some unrelated line.

### Release signing

`-Release` needs `android/keystore.properties`, which `app/build.gradle` reads:

```properties
storeFile=C:/Users/you/keys/alek-weather.jks
storePassword=...
keyAlias=...
keyPassword=...
```

Use forward slashes (or doubled backslashes) in the path, since this is a Java properties file. A relative path resolves against `android/app/`. Both this file and the keystore stay out of the repo: the properties file is gitignored, and the keystore should live somewhere else entirely.

Keep a backup of the keystore. Every release has to be signed with the same key, or Android refuses to install it as an update. Without the key, everyone on the current version would have to uninstall before they could get a new one.

Without `keystore.properties`, the script refuses to make a release build rather than produce an unsigned APK.

### What a release build does

- R8 shrinks the code and resources (`minifyEnabled`, `shrinkResources`). This mostly trims the AndroidX libraries; the app's own Kotlin is small. [`app/proguard-rules.pro`](app/proguard-rules.pro) keeps the bridge classes and `WeatherCheckWorker`'s constructor (WorkManager creates it by name), and keeps line numbers so crash reports stay readable.
- Only English resources are kept (`resourceConfigurations += ['en']`). The UI is the web page, which is English throughout, so the libraries' strings in about 85 other languages would never show.
- The result is small: the 2.1 release APK is about 1.6 MB.

The app targets and compiles against API 34, with a minimum of API 26 (Android 8.0).

## Versions

Three numbers move together on every Android release:

- `versionCode` in `app/build.gradle`. It must go up every time (2.1 is `21`).
- `versionName` in `app/build.gradle`, for example `"2.1"`. The updater compares this against release tags.
- `ANDROID_VERSION` in `src/utils/version.js`, which Settings shows inside the app.

The release tag is `v` plus the `versionName` (`v2.1`), with no suffix: the updater compares numbers, and `v2.2-beta` would look older than it is. The "Beta" label comes from `APP_CHANNEL` in the same file instead. The APK attached to the release has to be named `AlekWeather.apk`, because the website's download link points at `releases/latest/download/AlekWeather.apk`. The full checklist is in the [main README](../README.md#releasing).

## Permissions

| Permission | Why |
| --- | --- |
| `INTERNET` | Everything |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | Local weather. Asked for the first time you use your location. |
| `POST_NOTIFICATIONS` | Weather notifications. Asked when you turn them on (Android 13 and later). |
| `REQUEST_INSTALL_PACKAGES` | Handing a downloaded update to the installer |
| `UPDATE_PACKAGES_WITHOUT_USER_ACTION` | Automatic updates installing without a confirmation (Android 12 and later) |

WorkManager adds a few of its own when the manifests merge (for example `RECEIVE_BOOT_COMPLETED`, so the schedule comes back after a reboot).

## Installing

1. Get `AlekWeather.apk` onto the phone: download it from the [latest release](https://github.com/aleksandarangelov06/Alek-Weather/releases/latest), or copy it over USB.
2. Open it and allow installs from that app when asked (Settings > Apps > Special access > Install unknown apps).
3. Play Protect may warn about an unknown developer. That's normal for an app installed outside the Play Store.

After that, the app updates itself (see [Updates](#updates)). You can also install a newer release APK over the old one, as long as it's signed with the same key.

## If it ever goes on the Play Store

Some groundwork is already in place: release builds are signed with their own keystore, and `versionCode` goes up on every release. What's still missing:

Done: the `play` flavor builds an `.aab` without the self-updater (`build-apk.ps1 -Release -Play`), and the app targets API 35. What's still missing:

- **A newer target SDK, eventually.** Play raises its minimum every August. Moving to 36 means handling Android 16's changes: the portrait lock is ignored on large screens, and predictive back can't be opted out of.
- **A privacy policy,** since the app asks for location.
- **The watch app as a Play release** of its own, with the same package name and a higher `versionCode` than the phone's (it already starts at 1000001).

The location question is worth getting ahead of in review. Location is only used for local weather. The coordinates go to the weather services the app reads from and to BigDataCloud to name the place, and nowhere else. (A spot held on the radar map goes to OpenStreetMap's Nominatim for its name, but that is a point the person picked, not their location.)

## Wear OS

The `:wear` module is a watch app with a tile and a complication. It shares the phone app's package name (`com.alekweather.app`) and signing key, which the Data Layer needs to connect the two, but it's a separate APK that goes on the watch.

- **Where it gets the place:** `WearSync.kt` on the phone puts the notification place (the one the widgets follow) and the temperature unit and forecast source at `/alek/place` in the Data Layer whenever the page syncs its settings. `PlaceListenerService` on the watch stores it. The watch app also reads it when opened, in case the listener missed it. No Play services on the phone, or no watch: the put fails quietly.
- **The forecast:** whenever the widgets' reading changes, the phone puts what they show at `/alek/reading`, and the watch shows the same. When the phone's last reading is over 25 minutes old, the watch's half-hourly `RefreshWorker` fetches its own (`Forecast.kt`), from the same source and by the same rules (`SettledForecast.kt`), without the radar. It says when its reading was made.
- **The tile** (`WeatherTileService`): the place, now, today's high and low, the next four hours. Tapping it opens the watch app.
- **The complication** (`WeatherComplicationService`): short text (`52°`), long text (`52° Partly Cloudy`, high and low as the title), or a ranged value (now between today's low and high), each with a one-color icon.
- **Conditions** (`Conditions.kt`) copies the labels and color icons of `WidgetModel.CODES`; keep the two in step.

Notifications need nothing from the watch app: Wear OS mirrors the phone's notifications, rain starting soon included.

To install, build with `-Wear`, then with the watch paired over Wi-Fi debugging:

```powershell
adb connect <watch-ip>:<port>
adb -s <watch-ip>:<port> install -r AlekWeather-wear.apk
```

A debug watch app only connects to a debug phone app, and a release one to a release one, since the signatures have to match.
