# WorkManager instantiates workers reflectively by persisted class name.
-keep class com.alekweather.wear.RefreshWorker { <init>(...); }

-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
