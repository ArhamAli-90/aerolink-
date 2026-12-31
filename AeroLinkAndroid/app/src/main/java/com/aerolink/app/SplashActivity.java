package com.aerolink.app;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.appcompat.app.AppCompatActivity;

/**
 * Pure Java launch entry for AeroLink.
 * Immediately hands off to MainActivity with zero transition flash so the
 * cinematic cursor-reveal and 2D sky opening animation plays smoothly once.
 */
public class SplashActivity extends AppCompatActivity {

    private static final long HANDOFF_DELAY_MS = 90L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_splash);

        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override
            public void run() {
                Intent intent = new Intent(SplashActivity.this, MainActivity.class);
                startActivity(intent);
                overridePendingTransition(0, 0);
                finish();
            }
        }, HANDOFF_DELAY_MS);
    }
}
