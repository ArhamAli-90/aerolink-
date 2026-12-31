package com.aerolink.app;

import android.webkit.JavascriptInterface;

/** The only things the web page may ask the phone to do. It gets no access to files or saved data. */
public class AerolinkBridge {

    public interface Host {
        void onThemeChanged(boolean isDark);

        void onRetry();
    }

    private final Host host;

    AerolinkBridge(Host host) {
        this.host = host;
    }

    @JavascriptInterface
    public void setStatusBarTheme(boolean isDark) {
        host.onThemeChanged(isDark);
    }

    /** "Try again" on the no-connection page. */
    @JavascriptInterface
    public void retry() {
        host.onRetry();
    }
}
