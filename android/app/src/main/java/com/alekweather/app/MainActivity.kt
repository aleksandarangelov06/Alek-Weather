package com.alekweather.app

import android.Manifest
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import androidx.webkit.WebViewFeature
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import kotlin.math.roundToInt
import org.json.JSONObject

class MainActivity : AppCompatActivity() {
    private lateinit var web: WebView

    /** Held while the system location prompt is up; see [onRequestPermissionsResult]. */
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null

    @Volatile private var insetTopCss = 0f
    @Volatile private var insetRightCss = 0f
    @Volatile private var insetBottomCss = 0f
    @Volatile private var insetLeftCss = 0f
    private var pageReady = false

    /** The WebView has drawn its page once, which holds up all drawing for a good part of a second. */
    @Volatile private var webDrawn = false
    private var onWebDrawn: (() -> Unit)? = null

    /** The app's icon is still up, or on its way to being the launch screen's (see [fadeSystemSplash]). */
    @Volatile private var arriving = false
    private var liftWhenArrived = false
    private var bootWordsFirst = false

    @Volatile private var boot: BootOverlay? = null

    /** Whether the page's status and navigation bar colors are light, as it last reported. */
    private var pageBars: Pair<Boolean?, Boolean?>? = null

    /** A page is open over the forecast, as the page last reported (see [BackBridge]). */
    private var pageOpen = false

    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackStarted(backEvent: BackEventCompat) {
            val edge = if (backEvent.swipeEdge == BackEventCompat.EDGE_LEFT) "left" else "right"
            emitBack("""{"type":"start","edge":"$edge","progress":0}""")
        }

        override fun handleOnBackProgressed(backEvent: BackEventCompat) {
            val edge = if (backEvent.swipeEdge == BackEventCompat.EDGE_LEFT) "left" else "right"
            emitBack("""{"type":"progress","edge":"$edge","progress":${backEvent.progress}}""")
        }

        override fun handleOnBackCancelled() {
            emitBack("""{"type":"cancel"}""")
        }

        override fun handleOnBackPressed() {
            emitBack("""{"type":"commit"}""")
            when {
                // The page's own step back also reaches entries the WebView's skips.
                pageOpen -> web.evaluateJavascript("history.back()", null)
                web.canGoBack() -> web.goBack()
                else -> finish()
            }
        }
    }

    private fun updateBack() {
        backCallback.isEnabled = pageOpen || web.canGoBack()
    }

    /**
     * Whether Back has a page to close. canGoBack alone leaves out history entries made without
     * a touch, like an alert opened from a widget or notification.
     */
    inner class BackBridge {
        @JavascriptInterface
        fun setPageOpen(open: Boolean) {
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                pageOpen = open
                updateBack()
            }
        }
    }

    private fun emitBack(detailJson: String) {
        if (!pageReady) return
        web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('alekback', { detail: $detailJson }))",
            null,
        )
    }

    /** Single worker for the update check/download so they never touch the UI thread. */
    private val updateIo = Executors.newSingleThreadExecutor()

    /**
     * Set once Android stops showing the notification prompt (a second "Don't allow").
     * A single denial isn't enough: on 13+ the app may ask once more.
     */
    private var notifBlocked = false

    /** A notification tap's target (see WeatherNotifier.EXTRA_OPEN), until the page takes it. */
    @Volatile private var pendingOpen: String? = null

    companion object {
        const val DOMAIN = "appassets.androidplatform.net"
        const val START_URL = "https://$DOMAIN/index.html"
        const val REQ_LOCATION = 1
        const val REQ_NOTIF = 2

        /** In NotifyStore.PREFS: Android will no longer show the notification prompt. */
        const val KEY_NOTIF_BLOCKED = "blocked"

        /** Opening the app refreshes the widgets unless their forecast is younger than this. */
        const val WIDGET_FRESH_MS = 10 * 60 * 1000L
        const val WIDGET_WAIT_S = 20L

        const val BOOT_FALLBACK_MS = 10_000L

        /** The launch screen waits this much for its icon's moving pieces, then shows it still. */
        const val BOOT_MOTION_WAIT_MS = 120L
        const val SPLASH_FADE_MS = 220L
        const val ICON_IN_MS = 120L

        /** The longest the app's icon stays up for the WebView's first drawing. */
        const val SPLASH_HOLD_MS = 1_500L

        /** The launch screen is on show at least this long once the app's icon has become it. */
        const val ARRIVED_MS = 200L

        /** Below this relative luminance a background needs light (white) icons. */
        const val LIGHT_ICON_THRESHOLD = 0.5
    }

    @Volatile private var offeredApkUrl: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // First, so the forecast is on its way while the WebView starts up.
        LaunchPrefetch.start(this)
        // The manifest holds the app upright, for phones. A tablet turns, and gets two columns.
        if (resources.configuration.smallestScreenWidthDp >= 600) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_FULL_USER
        }
        applyEdgeToEdge()
        val bootLook = BootLook.load(this)
        // Its moving pieces are read while the WebView starts up.
        val bootMotion = FutureTask {
            if (ValueAnimator.areAnimatorsEnabled()) BootMotion.load(applicationContext, bootLook) else null
        }
        Thread(bootMotion, "BootMotion").start()
        val bootIcon = bootLook.icon(this)
        fadeSystemSplash()
        WeatherNotifier.ensureChannels(this)
        AppUpdater.ensureChannel(this)
        if (AppUpdater.autoEnabled(this)) UpdateWorker.schedule(this) else UpdateWorker.cancel(this)
        notifBlocked = getSharedPreferences(NotifyStore.PREFS, MODE_PRIVATE).getBoolean(KEY_NOTIF_BLOCKED, false)
        // A recreated activity (rotation, theme) was already handed this intent's target.
        if (savedInstanceState == null) takeOpenExtra(intent)

        val loader = WebViewAssetLoader.Builder()
            .setDomain(DOMAIN)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        val root = FrameLayout(this)
        root.addView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        boot = try {
            val motion = if (bootIcon == null) null else try {
                bootMotion.get(BOOT_MOTION_WAIT_MS, TimeUnit.MILLISECONDS)
            } catch (e: TimeoutException) {
                null
            }
            BootOverlay(this, bootLook, bootIcon, motion)
        } catch (e: Exception) {
            null
        }
        boot?.let { root.addView(it, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)) }
        setContentView(root)
        boot?.let { setBarIcons(it.topIsLight, it.bottomIsLight) }

        web.isVerticalScrollBarEnabled = false
        web.isHorizontalScrollBarEnabled = false

        web.settings.apply {
            javaScriptEnabled = true
            // localStorage: theme choice, saved locations, unit preferences.
            domStorageEnabled = true
            setGeolocationEnabled(true)
            // Everything the page needs comes through the asset loader over https, so
            // file:// and content:// stay shut.
            allowFileAccess = false
            allowContentAccess = false
            loadWithOverviewMode = false
            useWideViewPort = false
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(web.settings, true)
        }

        web.addJavascriptInterface(BarsBridge(), "AndroidBars")
        web.addJavascriptInterface(BackBridge(), "AndroidBack")
        // The Play build has no updater; the page hides its update UI when this is missing.
        if (BuildConfig.SELF_UPDATE) web.addJavascriptInterface(Updater(), "AndroidUpdate")
        web.addJavascriptInterface(NotifyBridge(), "AndroidNotify")
        web.addJavascriptInterface(ThemeBridge(), "AndroidTheme")
        web.addJavascriptInterface(HapticBridge(), "AndroidHaptics")
        web.addJavascriptInterface(IconBridge(), "AndroidIcon")
        web.addJavascriptInterface(QuotaBridge(), "AndroidQuota")
        web.addJavascriptInterface(LocationBridge(), "AndroidLocation")
        if (boot != null) {
            web.addJavascriptInterface(BootBridge(), "AndroidBoot")
            root.postDelayed({ liftBoot() }, BOOT_FALLBACK_MS)
        }

        ViewCompat.setOnApplyWindowInsetsListener(web) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            val density = resources.displayMetrics.density
            insetTopCss = bars.top / density
            insetRightCss = bars.right / density
            insetBottomCss = bars.bottom / density
            insetLeftCss = bars.left / density
            pushInsets()
            insets
        }

        web.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)
                ?: LaunchPrefetch.intercept(applicationContext, request)

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val ours = request.url.scheme == "https" && request.url.host == DOMAIN
                if (ours) return false
                // The bridges are visible to every frame, so no other site gets a frame here.
                // The app has none of its own; anything else is blocked rather than opened.
                if (!request.isForMainFrame) return true
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                } catch (e: android.content.ActivityNotFoundException) {
                    // Nothing to open it with.
                }
                return true
            }

            override fun onPageCommitVisible(view: WebView, url: String) {
                noteFirstDrawing()
                onPageUp()
            }

            override fun onPageFinished(view: WebView, url: String) {
                onPageUp()
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                updateBack()
            }
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)
        ) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(
                object : ServiceWorkerClientCompat() {
                    override fun shouldInterceptRequest(
                        request: WebResourceRequest,
                    ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)
                },
            )
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(
                origin: String,
                callback: GeolocationPermissions.Callback,
            ) {
                grantGeolocation(origin, callback)
            }
        }

        onBackPressedDispatcher.addCallback(this, backCallback)

        if (savedInstanceState != null) {
            // Nothing to restore if the last activity went before its page had begun to load.
            if (web.restoreState(savedInstanceState) == null) web.loadUrl(START_URL)
        } else {
            web.loadUrl(START_URL)
        }
        updateBack()
    }

    /** The page is about to be drawn for the first time: notes when that's over. */
    private fun noteFirstDrawing(frames: Int = 2) {
        if (webDrawn || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        web.viewTreeObserver.registerFrameCommitCallback {
            web.post {
                if (frames > 1) {
                    noteFirstDrawing(frames - 1)
                } else if (!webDrawn) {
                    webDrawn = true
                    onWebDrawn?.invoke()
                }
            }
        }
        web.invalidate()
    }

    private fun onPageUp() {
        pageReady = true
        pushInsets()
        watchBarColors()
    }

    /** Fades the launch screen out and drops it once it has gone. Only the first call does anything. */
    private fun liftBoot() {
        val overlay = boot ?: return
        if (arriving) {
            liftWhenArrived = true
            return
        }
        boot = null
        // The page's own bar colors, held back while the launch screen was over it.
        pageBars?.let { (status, nav) -> setBarIcons(status, nav) }
        overlay.lift(bootWordsFirst) {
            (overlay.parent as? ViewGroup)?.removeView(overlay)
            // The page's icon was waiting for this to set off (nativeBootGone in bootStage.js).
            if (!isDestroyed) web.evaluateJavascript("window.alekBootGone && window.alekBootGone()", null)
        }
    }

    inner class HapticBridge {
        /** A press landing: the light tick of a key. */
        @JavascriptInterface
        fun tap() {
            runOnUiThread { web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) }
        }

        /** The finger lifting off a press it held: the key coming back up, fainter than [tap]. */
        @JavascriptInterface
        fun release() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) return
            runOnUiThread { web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_RELEASE) }
        }

        /** A hold that completed: the long-press buzz. */
        @JavascriptInterface
        fun heavy() {
            runOnUiThread { web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS) }
        }
    }

    inner class BootBridge {
        @JavascriptInterface
        fun active(): Boolean = boot != null

        @JavascriptInterface
        fun look(theme: String, plan: String) {
            val look = BootLook(theme, plan)
            look.save(this@MainActivity)
            runOnUiThread { boot?.setLook(look) }
        }

        /** A weather icon for later launches (src/utils/bootWeather.js), as base64 WebP. */
        @JavascriptInterface
        fun icon(id: String, image: String) = BootLook.saveIcon(this@MainActivity, id, image)

        /** How that icon moves (src/utils/bootMotion.js), after its picture. */
        @JavascriptInterface
        fun motion(id: String, motion: String) = BootLook.saveMotion(this@MainActivity, id, motion)

        /** How far the icon on show is into its motion, in ms; -1 when it's still. */
        @JavascriptInterface
        fun clock(): Double = boot?.clock() ?: -1.0

        /**
         * Whether the page can take over from the launch screen: that's in place, and the
         * WebView's first drawing is over, which would hold up the fade.
         */
        @JavascriptInterface
        fun settled(): Boolean = !arriving && (webDrawn || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q)

        /** The page is ready (useBootScreen.js lifting #boot): fade the screen out. */
        @JavascriptInterface
        fun lift() {
            runOnUiThread { liftBoot() }
        }

        /** The same, with the forecast behind it rather than the page's own loading screen. */
        @JavascriptInterface
        fun reveal() {
            runOnUiThread {
                bootWordsFirst = true
                liftBoot()
            }
        }
    }

    /**
     * Android's own splash (the app icon) turns into the launch screen instead of being cut
     * off, once the WebView has drawn: until then nothing on screen could move smoothly, and
     * that icon is meant to be still. Opened from a widget, the splash is a plain color (the
     * home screen asks for that, whatever the theme says), so the icon is put there first.
     * Android 12 and up; earlier versions only show the window background.
     */
    private fun fadeSystemSplash() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        splashScreen.setOnExitAnimationListener { splash ->
            val overlay = boot?.takeIf { it.width > 0 }
            val appIcon = splash.iconView?.takeIf { it.width > 0 && it.height > 0 }
                ?: if (overlay != null) addAppIcon(splash) else null
            if (appIcon == null || overlay == null) {
                splash.animate().alpha(0f).setDuration(SPLASH_FADE_MS).withEndAction { splash.remove() }.start()
                return@setOnExitAnimationListener
            }
            arriving = true
            var begun = false
            val begin = {
                if (!begun) {
                    begun = true
                    appIcon.animate().cancel()
                    overlay.takeOver(splash, appIcon) {
                        splash.remove()
                        overlay.postDelayed({ arrived() }, ARRIVED_MS)
                    }
                }
            }
            if (webDrawn && appIcon.width > 0) {
                begin()
            } else {
                onWebDrawn = begin
                overlay.postDelayed(begin, if (webDrawn) ICON_IN_MS else SPLASH_HOLD_MS)
            }
        }
    }

    /** The app's icon as Android's splash shows it, for one that came without. */
    private fun addAppIcon(splash: ViewGroup): View? {
        val icon = AppIcon.drawable(this) ?: return null
        val size = (BootOverlay.SPLASH_ICON_DP * resources.displayMetrics.density).roundToInt()
        return ImageView(this).apply {
            setImageDrawable(icon)
            alpha = 0f
            splash.addView(this, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
            animate().alpha(1f).setDuration(ICON_IN_MS).start()
        }
    }

    private fun arrived() {
        arriving = false
        if (liftWhenArrived) liftBoot()
    }

    private fun isLight(color: Int) = ColorUtils.calculateLuminance(color) > LIGHT_ICON_THRESHOLD

    /** Dark icons over a light bar and the other way round; null leaves that bar as it is. */
    private fun setBarIcons(statusLight: Boolean?, navLight: Boolean?) {
        val controller = WindowCompat.getInsetsController(window, web)
        statusLight?.let { controller.isAppearanceLightStatusBars = it }
        navLight?.let { controller.isAppearanceLightNavigationBars = it }
    }

    private fun applyEdgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
    }

    private fun pushInsets() {
        if (!pageReady) return
        val js = """
            (function (top, right, bottom, left) {
              var s = document.documentElement.style;
              s.setProperty('--android-inset-top', top + 'px');
              s.setProperty('--android-inset-right', right + 'px');
              s.setProperty('--android-inset-bottom', bottom + 'px');
              s.setProperty('--android-inset-left', left + 'px');
            })($insetTopCss, $insetRightCss, $insetBottomCss, $insetLeftCss);
        """.trimIndent()
        web.evaluateJavascript(js, null)
    }

    private fun watchBarColors() {
        val js = """
            (function () {
              if (window.__alekBarsWatch) { window.__alekBarsWatch(); return; }
              // Too early (first paint can land before <body> is parsed): leave
              // the install to the next call, from onPageFinished.
              if (!document.body) return;
              function report() {
                var metas = document.querySelectorAll('meta[name="theme-color"]');
                var meta = null;
                for (var i = 0; i < metas.length; i++) {
                  // Prefer the one whose media query currently applies; the app
                  // sets them all to the same value once it has a forecast.
                  if (!metas[i].media || window.matchMedia(metas[i].media).matches) {
                    meta = metas[i];
                    break;
                  }
                }
                var status = meta ? meta.content : '';
                var nav = window.getComputedStyle(document.body).backgroundColor;
                try { AndroidBars.setBarAppearance(status, nav); } catch (e) {}
              }
              window.__alekBarsWatch = report;
              new MutationObserver(report).observe(document.head,
                { subtree: true, attributes: true, attributeFilter: ['content'] });
              new MutationObserver(report).observe(document.body,
                { attributes: true, attributeFilter: ['style', 'class'] });
              new MutationObserver(report).observe(document.documentElement,
                { attributes: true, attributeFilter: ['data-theme', 'style'] });
              report();
            })();
        """.trimIndent()
        web.evaluateJavascript(js, null)
    }

    inner class ThemeBridge {
        @JavascriptInterface
        fun systemSeed(): String {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return ""
            return try {
                val c = ContextCompat.getColor(this@MainActivity, android.R.color.system_accent1_500)
                String.format("#%06x", c and 0xFFFFFF)
            } catch (e: Exception) {
                ""
            }
        }
    }

    inner class QuotaBridge {
        @JavascriptInterface
        fun blockedUntil(): String = OpenMeteoQuota.blockedUntil(this@MainActivity).toString()

        @JavascriptInterface
        fun extend(until: String) {
            until.toLongOrNull()?.let { OpenMeteoQuota.extend(this@MainActivity, it) }
        }

        @JavascriptInterface
        fun clear() = OpenMeteoQuota.clear(this@MainActivity)
    }

    /**
     * Roughly where the phone is, for "Open to: Nearest saved place" (src/utils/openPlace.js).
     * The position stays on the phone: the page only compares it with the saved places.
     */
    inner class LocationBridge {
        @JavascriptInterface
        fun hasPermission(): Boolean = PlaceLocator.hasPermission(this@MainActivity)

        /** At once: {"lat","lon","at"} or "" (see [PlaceLocator.lastKnown]). */
        @JavascriptInterface
        fun lastKnown(): String = PlaceLocator.toJson(PlaceLocator.lastKnown(this@MainActivity))

        /** Asks for a fresh fix; the answer arrives as an aleklocation event (null when there's none). */
        @JavascriptInterface
        fun refresh() {
            runOnUiThread {
                PlaceLocator.fresh(this@MainActivity) { loc ->
                    emitUpdate("aleklocation", PlaceLocator.toJson(loc).ifEmpty { "null" })
                }
            }
        }
    }

    /** The launcher icon, for the Theme page's picker. See [AppIcon]. */
    inner class IconBridge {
        @JavascriptInterface
        fun current(): String = AppIcon.current(this@MainActivity)

        @JavascriptInterface
        fun set(id: String): Boolean = AppIcon.set(this@MainActivity, id)
    }

    inner class BarsBridge {
        @JavascriptInterface
        fun insets(): String =
            """{"top":$insetTopCss,"right":$insetRightCss,"bottom":$insetBottomCss,"left":$insetLeftCss}"""

        @JavascriptInterface
        fun setBarAppearance(statusColor: String, navColor: String) {
            val status = parseCssColor(statusColor)
            val nav = parseCssColor(navColor)
            runOnUiThread {
                val light = Pair(status?.let(::isLight), nav?.let(::isLight))
                pageBars = Pair(light.first ?: pageBars?.first, light.second ?: pageBars?.second)
                if (boot == null) setBarIcons(light.first, light.second)
            }
        }
    }

    /** Reports a POST_NOTIFICATIONS outcome to the page as an aleknotifpermission event. */
    private fun emitNotifPermission(state: String) {
        emitUpdate("aleknotifpermission", JSONObject.quote(state))
    }

    inner class NotifyBridge {
        /**
         * 'granted' | 'denied' | 'default', mirroring web Notification.permission. 'default'
         * means asking will show the prompt; 'denied' means only system settings can help.
         */
        @JavascriptInterface
        fun permission(): String {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    this@MainActivity, Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
                if (granted) return "granted"
                return if (notifBlocked && !canAskForNotifications()) "denied" else "default"
            }
            return if (NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()) {
                "granted"
            } else {
                "denied"
            }
        }

        /** Opens the OS prompt when needed; the result returns via emitNotifPermission. */
        @JavascriptInterface
        fun requestPermission() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                    emitNotifPermission(
                        if (NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()) "granted" else "denied",
                    )
                    return@runOnUiThread
                }
                if (ContextCompat.checkSelfPermission(
                        this@MainActivity, Manifest.permission.POST_NOTIFICATIONS,
                    ) == PackageManager.PERMISSION_GRANTED
                ) {
                    emitNotifPermission("granted")
                    return@runOnUiThread
                }
                ActivityCompat.requestPermissions(
                    this@MainActivity,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQ_NOTIF,
                )
            }
        }

        @JavascriptInterface
        fun syncSettings(json: String) {
            val obj = try {
                JSONObject(json)
            } catch (e: org.json.JSONException) {
                return
            }
            val enabled = obj.optBoolean("enabled", false)
            val typesArray = obj.optJSONArray("types")
            val types = buildSet {
                if (typesArray != null) {
                    for (i in 0 until typesArray.length()) add(typesArray.optString(i))
                }
            }
            val store = NotifyStore(applicationContext)
            val lat = obj.optDouble("latitude").takeIf { !it.isNaN() } ?: store.latitude
            val lon = obj.optDouble("longitude").takeIf { !it.isNaN() } ?: store.longitude

            val before = listOf(store.latitude, store.longitude, store.placeName, store.unit, store.units.wind, store.units.pressure, store.forecastSource)
            val placeBefore = store.notifyLatitude to store.notifyLongitude
            val units = obj.optJSONObject("units")
            store.saveSettings(
                enabled, types, lat, lon, obj.optString("unit", "F"),
                // Like the coordinates, a missing name keeps the one stored.
                placeName = obj.optString("name").takeIf { it.isNotEmpty() && it != "null" } ?: store.placeName,
                windUnit = units?.optString("wind")?.ifEmpty { null },
                pressureUnit = units?.optString("pressure")?.ifEmpty { null },
                summaryAt = if (obj.has("summaryAt") && !obj.isNull("summaryAt")) {
                    obj.optInt("summaryAt", store.summaryAt)
                } else {
                    store.summaryAt
                },
            )
            val own = obj.optJSONObject("notifyPlace")
            store.saveNotifyPlace(
                own?.optDouble("latitude")?.takeIf { !it.isNaN() },
                own?.optDouble("longitude")?.takeIf { !it.isNaN() },
                own?.optString("name")?.takeIf { it.isNotEmpty() && it != "null" },
            )
            obj.optString("forecastSource").takeIf { it.isNotEmpty() && it != "null" }?.let { store.forecastSource = it }
            obj.optString("rainLevel").takeIf { it.isNotEmpty() && it != "null" }?.let { store.rainLevel = it }
            obj.optJSONObject("quiet")?.let {
                store.saveQuietHours(
                    it.optBoolean("on", true),
                    NotifyLogic.clampSummaryAt(it.optInt("start", NotifyLogic.DEFAULT_QUIET_START)),
                    NotifyLogic.clampSummaryAt(it.optInt("end", NotifyLogic.DEFAULT_QUIET_END)),
                )
            }
            WeatherCheckWorker.placeMaybeMoved(applicationContext, store, placeBefore)

            val after = listOf(store.latitude, store.longitude, store.placeName, store.unit, store.units.wind, store.units.pressure, store.forecastSource)
            if (before != after) {
                WidgetRenderer.updateAll(applicationContext)
                WidgetRefreshWorker.refreshNow(applicationContext)
            }
            // The watch follows the same place. Sent every time, so a watch paired later
            // still gets it; the Data Layer drops puts that change nothing.
            WearSync.push(applicationContext, store.latitude, store.longitude, store.placeName, store.unit, store.forecastSource)

            if (enabled && lat != null && lon != null) {
                WeatherCheckWorker.schedule(applicationContext, store)
                WeatherCheckWorker.checkNow(applicationContext)
                // A new summary time may be within the hour.
                WeatherCheckWorker.planSummary(applicationContext, store)
            } else {
                WeatherCheckWorker.cancel(applicationContext)
            }
        }

        /** The page's own reading, for the widgets, notifications and watch to say the same (widgetReading.js). */
        @JavascriptInterface
        fun syncForecast(json: String) {
            if (WidgetData.fromApp(applicationContext, json)) WidgetRenderer.updateAll(applicationContext)
        }

        /** Alek Weather's page in system notification settings (channels, sounds, the master switch). */
        @JavascriptInterface
        fun openSettings() {
            runOnUiThread {
                val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                try {
                    startActivity(intent)
                } catch (e: android.content.ActivityNotFoundException) {
                    startActivity(
                        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")),
                    )
                }
            }
        }

        /** For the settings row that keeps the widgets going (see [WidgetBattery]). */
        @JavascriptInterface
        fun widgetsHeldBack(): Boolean = WidgetBattery.mayStopThem(applicationContext)

        /** The app's App info page: its battery setting has no page of its own to open. */
        @JavascriptInterface
        fun openAppInfo() {
            runOnUiThread {
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
            }
        }

        /** One kind's page in system notification settings, where its sound is picked. */
        @JavascriptInterface
        fun openSound(kind: String) {
            val channel = WeatherNotifier.channelFor(kind) ?: return openSettings()
            runOnUiThread {
                WeatherNotifier.ensureChannels(this@MainActivity)
                try {
                    startActivity(
                        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                            .putExtra(Settings.EXTRA_CHANNEL_ID, channel),
                    )
                } catch (e: android.content.ActivityNotFoundException) {
                    openSettings()
                }
            }
        }

        /** Posts a sample of one kind, and says whether it can be heard (see [WeatherNotifier.testSound]). */
        @JavascriptInterface
        fun testSound(kind: String): String = WeatherNotifier.testSound(applicationContext, kind)

        /** The target of the notification that opened the app, once; "" when there is none. */
        @JavascriptInterface
        fun takeOpen(): String {
            val open = pendingOpen ?: return ""
            pendingOpen = null
            return open
        }
    }

    /** On 13+, whether Android would still show the notification prompt. */
    private fun canAskForNotifications(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.shouldShowRequestPermissionRationale(this, Manifest.permission.POST_NOTIFICATIONS)

    private fun setNotifBlocked(blocked: Boolean) {
        notifBlocked = blocked
        getSharedPreferences(NotifyStore.PREFS, MODE_PRIVATE).edit().putBoolean(KEY_NOTIF_BLOCKED, blocked).apply()
    }

    private fun takeOpenExtra(intent: Intent?) {
        val open = intent?.getStringExtra(WeatherNotifier.EXTRA_OPEN) ?: return
        intent.removeExtra(WeatherNotifier.EXTRA_OPEN)
        pendingOpen = open
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        takeOpenExtra(intent)
        // The page pulls the target with takeOpen; a page still loading pulls it on mount.
        if (pendingOpen != null && pageReady) emitUpdate("aleknotifyopen", "null")
    }

    /** Handles the `#rrggbb` and `rgb()`/`rgba()` forms the page produces. */
    private fun parseCssColor(value: String?): Int? {
        val raw = value?.trim().orEmpty()
        if (raw.isEmpty()) return null
        return try {
            when {
                raw.startsWith("#") -> Color.parseColor(raw)
                raw.startsWith("rgb") -> {
                    val parts = raw.substringAfter('(').substringBefore(')')
                        .split(',')
                        .map { it.trim() }
                    if (parts.size < 3) return null
                    if (parts.size >= 4 && parts[3].toFloat() == 0f) return null
                    Color.rgb(parts[0].toInt(), parts[1].toInt(), parts[2].toInt())
                }
                else -> null
            }
        } catch (e: IllegalArgumentException) {
            null
        } catch (e: NumberFormatException) {
            null
        }
    }

    private fun grantGeolocation(origin: String, callback: GeolocationPermissions.Callback) {
        val granted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED

        if (granted) {
            callback.invoke(origin, true, false)
            return
        }

        pendingGeoOrigin = origin
        pendingGeoCallback = callback
        ActivityCompat.requestPermissions(
            this,
            arrayOf(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            ),
            REQ_LOCATION,
        )
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)

        if (requestCode == REQ_NOTIF) {
            val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            when {
                ok -> {
                    setNotifBlocked(false)
                    emitNotifPermission("granted")
                }
                // The first "Don't allow": Android will show the prompt once more.
                canAskForNotifications() -> emitNotifPermission("default")
                else -> {
                    setNotifBlocked(true)
                    emitNotifPermission("denied")
                }
            }
            return
        }

        if (requestCode != REQ_LOCATION) return

        val callback = pendingGeoCallback ?: return
        val origin = pendingGeoOrigin
        pendingGeoCallback = null
        pendingGeoOrigin = null

        val ok = grantResults.isNotEmpty() &&
            grantResults.any { it == PackageManager.PERMISSION_GRANTED }
        callback.invoke(origin, ok, false)
    }

    override fun onStart() {
        super.onStart()
        AppUpdater.foreground = true
    }

    override fun onStop() {
        AppUpdater.foreground = false
        // A downloaded update installs once the app is out of the way (installing restarts it).
        if (!isChangingConfigurations && AppUpdater.autoEnabled(this)) {
            AppUpdater.installDownloadedSoon(this)
        }
        super.onStop()
    }

    override fun onPause() {
        web.onPause()
        web.pauseTimers()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        web.resumeTimers()
        web.onResume()
        if (NotifyStore(this).enabled) WeatherCheckWorker.checkNow(this)
        // Same for the widgets, unless their forecast is only a few minutes old. The page gives them
        // its own reading once it loads, so this waits, and does nothing if that has come.
        val fetchedAt = WidgetData.cache(this)?.optLong("fetchedAt") ?: 0L
        if (System.currentTimeMillis() - fetchedAt > WIDGET_FRESH_MS) WidgetRefreshWorker.refreshNow(this, delaySeconds = WIDGET_WAIT_S)
        if (AppUpdater.autoEnabled(this)) UpdateWorker.checkSoon(this)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        updateIo.shutdownNow()
        super.onDestroy()
    }

    private fun emitUpdate(event: String, detailJson: String) {
        runOnUiThread {
            web.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('$event', { detail: $detailJson }))",
                null,
            )
        }
    }

    inner class Updater {
        @JavascriptInterface
        fun currentVersion(): String = AppUpdater.installedVersion(this@MainActivity)

        /** Whether updates download and install on their own (Settings > App updates). */
        @JavascriptInterface
        fun isAuto(): Boolean = AppUpdater.autoEnabled(this@MainActivity)

        @JavascriptInterface
        fun setAuto(on: Boolean) = AppUpdater.setAutoEnabled(applicationContext, on)

        /** Android 12+: automatic updates install without asking. Older: a notification asks. */
        @JavascriptInterface
        fun canInstallSilently(): Boolean = AppUpdater.canInstallSilently()

        /** Compare the latest release tag with the installed version; report back. */
        @JavascriptInterface
        fun check() {
            updateIo.execute {
                try {
                    val release = AppUpdater.fetchLatest()
                    val current = AppUpdater.installedVersion(this@MainActivity)
                    offeredApkUrl = release.apkUrl
                    val out = JSONObject()
                        .put("current", current)
                        .put("latest", release.version)
                    if (release.apkUrl != null && AppUpdater.isNewer(release.version, current)) {
                        out.put("status", "available").put("url", release.apkUrl)
                    } else {
                        out.put("status", "current")
                    }
                    emitUpdate("alekupdate", out.toString())
                } catch (e: Exception) {
                    emitUpdate("alekupdate", errorJson(e))
                }
            }
        }

        /** Download the given release APK and launch the system installer. */
        @JavascriptInterface
        fun install(url: String) {
            updateIo.execute {
                try {
                    if (url != offeredApkUrl || !url.startsWith(AppUpdater.RELEASE_DOWNLOAD_PREFIX)) {
                        throw java.io.IOException("Update URL not recognised; check for updates again")
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                        !packageManager.canRequestPackageInstalls()
                    ) {
                        runOnUiThread {
                            startActivity(
                                Intent(
                                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:$packageName"),
                                ),
                            )
                        }
                        emitUpdate("alekupdate", JSONObject().put("status", "permission").toString())
                        return@execute
                    }
                    val apk = File(cacheDir, "update.apk")
                    AppUpdater.download(url, apk) { pct -> emitUpdate("alekupdateprogress", pct.toString()) }
                    if (!AppUpdater.isNewerBuildOfUs(this@MainActivity, apk)) {
                        apk.delete()
                        throw java.io.IOException("The download isn't a newer Alek Weather")
                    }
                    launchInstaller(apk)
                } catch (e: Exception) {
                    emitUpdate("alekupdate", errorJson(e))
                }
            }
        }
    }

    private fun errorJson(e: Exception): String =
        JSONObject().put("status", "error").put("error", e.message ?: "Network error").toString()

    /**
     * The tap-to-update path goes through the classic installer screen rather than a session:
     * it ends on Android's "Open" button, so the app comes straight back after updating.
     */
    private fun launchInstaller(apk: File) {
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apk)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runOnUiThread { startActivity(intent) }
    }
}
