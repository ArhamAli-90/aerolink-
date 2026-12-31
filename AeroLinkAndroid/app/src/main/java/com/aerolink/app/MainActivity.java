package com.aerolink.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

/**
 * Shows AeroLink full screen. With a server address (strings.xml) it opens that server, where login and
 * booking work. Without one, a debug build uses the server on your own PC and a release build shows
 * only the bundled first screens.
 */
public class MainActivity extends AppCompatActivity {

    private static final String START_URL =
            "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String INTERNAL_HOST = "appassets.androidplatform.net";
    private static final String OFFLINE_URL = "https://appassets.androidplatform.net/assets/offline.html";
    /** Your PC, after: adb reverse tcp:8080 tcp:8080 */
    private static final String DEBUG_URL = "http://localhost:8080";

    private String startUrl = START_URL;
    private String internalHost = INTERNAL_HOST;
    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        setContentView(R.layout.activity_main);

        View rootView = findViewById(R.id.main_root);
        ViewCompat.setOnApplyWindowInsetsListener(rootView, (view, windowInsets) -> {
            Insets safeInsets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(
                    safeInsets.left,
                    safeInsets.top,
                    safeInsets.right,
                    safeInsets.bottom
            );
            return WindowInsetsCompat.CONSUMED;
        });

        applySystemBarTheme(false);

        // Only HTTPS, so the login and session cookie are never sent in the clear.
        String serverUrl = getString(R.string.aerolink_server_url).trim();
        if (serverUrl.startsWith("https://")) {
            startUrl = serverUrl;
            internalHost = Uri.parse(serverUrl).getHost();
        } else if (BuildConfig.DEBUG) {
            startUrl = DEBUG_URL;
            internalHost = "localhost";
        }

        webView = findViewById(R.id.aerolink_webview);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(false);

        // The page uses this to switch to the app's own look (boot.js).
        settings.setUserAgentString(settings.getUserAgentString() + " AeroLinkApp/" + BuildConfig.VERSION_NAME);

        AerolinkBridge bridge = new AerolinkBridge(new AerolinkBridge.Host() {
            @Override
            public void onThemeChanged(boolean isDark) {
                runOnUiThread(() -> applySystemBarTheme(isDark));
            }

            @Override
            public void onRetry() {
                runOnUiThread(() -> webView.loadUrl(startUrl));
            }
        });
        webView.addJavascriptInterface(bridge, "AndroidNative");

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) view.loadUrl(OFFLINE_URL);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url != null && internalHost.equalsIgnoreCase(url.getHost()) && Uri.parse(startUrl).getScheme().equalsIgnoreCase(url.getScheme())) {
                    return false;
                }
                if (url != null && ("https".equalsIgnoreCase(url.getScheme()) || "http".equalsIgnoreCase(url.getScheme()))) {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                    return true;
                }
                return true;
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                        "(function(){ return window.aerolinkHandleAndroidBack ? window.aerolinkHandleAndroidBack() : 'exit'; })();",
                        new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String value) {
                                if ("\"handled\"".equals(value)) {
                                    return;
                                }
                                if (webView.canGoBack()) {
                                    webView.goBack();
                                } else {
                                    finish();
                                }
                            }
                        }
                );
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(startUrl);
        }
    }

    private void applySystemBarTheme(boolean isDark) {
        Window window = getWindow();
        int bgColor = isDark ? Color.parseColor("#0B111D") : Color.parseColor("#F4F3F0");
        View rootView = findViewById(R.id.main_root);
        if (rootView != null) {
            rootView.setBackgroundColor(bgColor);
        }
        window.setStatusBarColor(bgColor);
        window.setNavigationBarColor(bgColor);

        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
