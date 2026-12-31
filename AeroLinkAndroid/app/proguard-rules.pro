# Keep JavaScript Bridge methods called by AeroLink WebView
-keepclassmembers class com.aerolink.app.AerolinkBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
