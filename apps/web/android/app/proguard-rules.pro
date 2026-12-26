# TrainEngine R8 / ProGuard Rules (Capacitor 8 + Health Connect)
# Enables full R8 DEX code shrinking, optimization, and obfuscation while keeping
# runtime reflection targets intact for Capacitor plugins and Android Health Connect.

# Preserve line numbers for Play Console deobfuscated stack traces (mapping.txt is auto-bundled in .aab)
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Keep WebView JS bridge methods
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep MainActivity & Capacitor bridge entry points
-keep class app.trainengine.mobile.MainActivity { *; }
-keep public class * extends com.getcapacitor.BridgeActivity { *; }
-keep public class * extends com.getcapacitor.Plugin { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.Permission <methods>;
    @com.getcapacitor.PluginMethod public <methods>;
}
-keep @interface com.getcapacitor.annotation.** { *; }
-keep @interface com.getcapacitor.PluginMethod { *; }

# Keep @capgo/capacitor-health plugin & Health Connect record classes used via Kotlin KClass reflection
-keep class app.capgo.plugin.health.** { *; }
-keep class androidx.health.connect.client.records.** { *; }
-keep class androidx.health.connect.client.permission.** { *; }
-keep class androidx.health.connect.client.request.** { *; }
-keep class androidx.health.connect.client.response.** { *; }
-keep class androidx.health.connect.client.aggregate.** { *; }
-keep class androidx.health.connect.client.units.** { *; }
