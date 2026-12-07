# JS bridges are only called by name from the page; R8 would strip them.
-keep class com.alekweather.app.MainActivity$BarsBridge { *; }
-keep class com.alekweather.app.MainActivity$Updater { *; }
-keep class com.alekweather.app.MainActivity$NotifyBridge { *; }
-keep class com.alekweather.app.MainActivity$BootBridge { *; }
-keep class com.alekweather.app.MainActivity$ThemeBridge { *; }
-keep class com.alekweather.app.MainActivity$HapticBridge { *; }
-keep class com.alekweather.app.MainActivity$LocationBridge { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# WorkManager instantiates workers reflectively by persisted class name.
-keep class com.alekweather.app.WeatherCheckWorker { <init>(...); }
-keep class com.alekweather.app.WidgetRefreshWorker { <init>(...); }
-keep class com.alekweather.app.UpdateWorker { <init>(...); }

-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
