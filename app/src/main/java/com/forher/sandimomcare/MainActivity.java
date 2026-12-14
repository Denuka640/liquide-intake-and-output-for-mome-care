package com.forher.sandimomcare;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {

    private static WeakReference<MainActivity> currentInstanceRef = new WeakReference<>(null);

    private static final int REQ_CREATE_BACKUP_DOC = 4001;
    private static final int REQ_OPEN_BACKUP_DOC = 4002;
    private static final int REQ_POST_NOTIFICATIONS = 4003;
    private static final int MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

    private static final String PERM_POST_NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS";
    private static final String ALLOWED_ASSET_PREFIX = "file:///android_asset/";

    private FrameLayout rootContainer;
    private WebView webView;
    private LinearLayout nativeSplashOverlay;
    private boolean splashDismissed = false;

    private CareDatabaseHelper dbHelper;
    private CloudBackupManager cloudBackupManager;

    private long lastBackgroundedAt = 0L;
    private boolean suppressNextResumeGreeting = false;
    private boolean initialLoadComplete = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        currentInstanceRef = new WeakReference<>(this);

        if (getIntent() != null && getIntent().getBooleanExtra("opened_from_alert", false)) {
            suppressNextResumeGreeting = true;
        }

        WebView.setWebContentsDebuggingEnabled(false);

        dbHelper = new CareDatabaseHelper(this);
        cloudBackupManager = new CloudBackupManager(dbHelper);

        CareNotificationScheduler.ensureNotificationChannels(this);
        CareNotificationScheduler.rescheduleAllFromDatabase(this, dbHelper);

        boolean initialDark = "true".equalsIgnoreCase(dbHelper.getSetting("dark_mode", "false"));
        int initialBg = initialDark ? Color.parseColor("#160E1D") : Color.parseColor("#FFF0F6");

        // Native container that consumes system status/notification bar & gesture navigation insets
        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(initialBg);
        rootContainer.setFitsSystemWindows(true);
        rootContainer.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets sysBars = insets.getInsets(
                            WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                    );
                    v.setPadding(sysBars.left, sysBars.top, sysBars.right, sysBars.bottom);
                    return WindowInsets.CONSUMED;
                } else {
                    v.setPadding(
                            insets.getSystemWindowInsetLeft(),
                            insets.getSystemWindowInsetTop(),
                            insets.getSystemWindowInsetRight(),
                            insets.getSystemWindowInsetBottom()
                    );
                    return insets.consumeSystemWindowInsets();
                }
            }
        });

        webView = new WebView(this);
        webView.setBackgroundColor(initialBg);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        // Hardened WebView Settings
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setGeolocationEnabled(false);
        settings.setSaveFormData(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return true;
                String url = request.getUrl().toString();
                return !url.startsWith(ALLOWED_ASSET_PREFIX);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url == null) return true;
                return !url.startsWith(ALLOWED_ASSET_PREFIX);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                initialLoadComplete = true;
                dismissNativeSplashOverlay();
                if (CareBeeperManager.isBeeping()) {
                    pushBeeperStateToWeb(true, CareBeeperManager.getActiveAlertTitle());
                }
            }
        });
        webView.setWebChromeClient(new WebChromeClient());

        CareJsBridge jsBridge = new CareJsBridge(this, dbHelper, cloudBackupManager);
        webView.addJavascriptInterface(jsBridge, "AndroidCare");

        rootContainer.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Instant Frame-0 Native Splash Screen while WebView loads
        nativeSplashOverlay = buildNativeSplashView(initialDark);
        rootContainer.addView(nativeSplashOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        setContentView(rootContainer);
        applySystemBarTheme(initialDark);

        webView.loadUrl("file:///android_asset/index.html");

        // Safety fallback dismissal so splash can never hang
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override
            public void run() {
                dismissNativeSplashOverlay();
            }
        }, 2600L);

        requestNotificationPermissionIfNeeded(false);
    }

    private LinearLayout buildNativeSplashView(boolean isDark) {
        int bg = isDark ? Color.parseColor("#160E1D") : Color.parseColor("#FFF0F6");
        int titleCol = isDark ? Color.parseColor("#FDF2F8") : Color.parseColor("#431931");
        int subCol = isDark ? Color.parseColor("#FF94BE") : Color.parseColor("#D92B6B");
        int stampCol = isDark ? Color.parseColor("#D5B4C7") : Color.parseColor("#84536D");

        LinearLayout splash = new LinearLayout(this);
        splash.setOrientation(LinearLayout.VERTICAL);
        splash.setGravity(Gravity.CENTER);
        splash.setBackgroundColor(bg);
        int pad = dpToPx(28);
        splash.setPadding(pad, pad, pad, pad);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_launcher);
        int logoSize = dpToPx(96);
        LinearLayout.LayoutParams logoLp = new LinearLayout.LayoutParams(logoSize, logoSize);
        logoLp.bottomMargin = dpToPx(16);
        splash.addView(logo, logoLp);

        TextView appTitle = new TextView(this);
        appTitle.setText("Sandi's Care \uD83D\uDC96");
        appTitle.setTextColor(titleCol);
        appTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        appTitle.setTypeface(Typeface.DEFAULT_BOLD);
        appTitle.setGravity(Gravity.CENTER);
        splash.addView(appTitle);

        TextView sub = new TextView(this);
        sub.setText("Preparing Mom's Care Diary...");
        sub.setTextColor(subCol);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        sub.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        subLp.topMargin = dpToPx(6);
        splash.addView(sub, subLp);

        TextView stamp = new TextView(this);
        stamp.setText("\u2728 Designed by Denuka Jayasundara\nAKA Yours, Samare \uD83D\uDC96");
        stamp.setTextColor(stampCol);
        stamp.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        stamp.setTypeface(Typeface.DEFAULT_BOLD);
        stamp.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams stampLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        stampLp.topMargin = dpToPx(36);
        splash.addView(stamp, stampLp);

        return splash;
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }

    public void dismissNativeSplashOverlay() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (splashDismissed || nativeSplashOverlay == null) return;
                splashDismissed = true;
                nativeSplashOverlay.animate()
                        .alpha(0f)
                        .setDuration(260L)
                        .withEndAction(new Runnable() {
                            @Override
                            public void run() {
                                if (rootContainer != null && nativeSplashOverlay != null) {
                                    rootContainer.removeView(nativeSplashOverlay);
                                    nativeSplashOverlay = null;
                                }
                            }
                        })
                        .start();
            }
        });
    }

    public void applySystemBarTheme(final boolean isDark) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                int statusColor = isDark ? Color.parseColor("#160E1D") : Color.parseColor("#FFF0F6");
                int navColor = isDark ? Color.parseColor("#1D1326") : Color.parseColor("#FFF7FA");

                if (rootContainer != null) {
                    rootContainer.setBackgroundColor(statusColor);
                }
                if (webView != null) {
                    webView.setBackgroundColor(statusColor);
                }

                Window window = getWindow();
                if (window == null) return;
                window.setStatusBarColor(statusColor);
                window.setNavigationBarColor(navColor);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowInsetsController controller = window.getInsetsController();
                    if (controller != null) {
                        int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        controller.setSystemBarsAppearance(isDark ? 0 : mask, mask);
                    }
                }

                int flags = window.getDecorView().getSystemUiVisibility();
                if (!isDark) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                } else {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                }
                window.getDecorView().setSystemUiVisibility(flags);
            }
        });
    }

    public boolean isNotificationPermissionGranted() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        boolean managerEnabled = (nm == null) || nm.areNotificationsEnabled();
        if (Build.VERSION.SDK_INT >= 33) {
            return managerEnabled && (checkSelfPermission(PERM_POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
        }
        return managerEnabled;
    }

    public void requestNotificationPermissionIfNeeded(final boolean openSettingsIfBlocked) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (isNotificationPermissionGranted()) {
                    return;
                }
                if (Build.VERSION.SDK_INT >= 33) {
                    if (checkSelfPermission(PERM_POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        suppressNextResumeGreeting = true;
                        requestPermissions(new String[]{PERM_POST_NOTIFICATIONS}, REQ_POST_NOTIFICATIONS);
                        return;
                    }
                }
                if (openSettingsIfBlocked) {
                    try {
                        suppressNextResumeGreeting = true;
                        Intent settingsIntent = new Intent();
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            settingsIntent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                            settingsIntent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                        } else {
                            settingsIntent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                            settingsIntent.setData(Uri.parse("package:" + getPackageName()));
                        }
                        startActivity(settingsIntent);
                    } catch (Exception ignored) {
                    }
                }
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_POST_NOTIFICATIONS && webView != null) {
            final boolean granted = isNotificationPermissionGranted();
            webView.evaluateJavascript(
                "window.__onNotifPermissionChanged && window.__onNotifPermissionChanged(" + granted + ");",
                null
            );
        }
    }

    public void vibrateGentle() {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(18, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(18);
            }
        } catch (Exception ignored) {
        }
    }

    public void vibrateCelebration() {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            long[] pattern = new long[]{0, 26, 50, 34};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createWaveform(pattern, -1));
            } else {
                v.vibrate(pattern, -1);
            }
        } catch (Exception ignored) {
        }
    }

    public void launchSaveBackupDocument(final String suggestedName) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    suppressNextResumeGreeting = true;
                    String safeName = (suggestedName != null && !suggestedName.trim().isEmpty())
                            ? suggestedName.trim()
                            : "Sandi_Mom_Care_Backup.json";
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/json");
                    intent.putExtra(Intent.EXTRA_TITLE, safeName);
                    startActivityForResult(intent, REQ_CREATE_BACKUP_DOC);
                } catch (Exception e) {
                    notifyWebBackupResult(false, "Could not open file saver: " + e.getMessage());
                }
            }
        });
    }

    public void launchOpenBackupDocument() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    suppressNextResumeGreeting = true;
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    startActivityForResult(intent, REQ_OPEN_BACKUP_DOC);
                } catch (Exception e) {
                    notifyWebBackupResult(false, "Could not open file picker: " + e.getMessage());
                }
            }
        });
    }

    public void launchShareTextIntent(final String title, final String body) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    suppressNextResumeGreeting = true;
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, title != null ? title : "Mom's Daily Fluid Care Report");
                    sendIntent.putExtra(Intent.EXTRA_TEXT, body != null ? body : "");
                    Intent chooser = Intent.createChooser(sendIntent, "Share Mom's Care Summary \uD83D\uDC96");
                    startActivity(chooser);
                } catch (Exception ignored) {
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            return;
        }
        Uri uri = data.getData();
        if (requestCode == REQ_CREATE_BACKUP_DOC) {
            handleExportToUri(uri);
        } else if (requestCode == REQ_OPEN_BACKUP_DOC) {
            handleImportFromUri(uri);
        }
    }

    private void handleExportToUri(Uri uri) {
        try {
            String json = dbHelper.exportFullDatabaseJson();
            OutputStream os = getContentResolver().openOutputStream(uri);
            if (os != null) {
                try {
                    os.write(json.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                } finally {
                    os.close();
                }
            }
            int count = dbHelper.getTotalLogCount();
            String nowTs = String.valueOf(System.currentTimeMillis());
            dbHelper.setSetting("last_local_backup", nowTs);
            dbHelper.recordBackupEvent("LOCAL_FILE", "DEVICE_OR_DRIVE", count, "SUCCESS");
            vibrateCelebration();
            notifyWebBackupResult(true, "Backup saved (" + count + " records), " + CareNotificationScheduler.pickSweetNickname() + "! \uD83D\uDC96");
        } catch (Exception e) {
            notifyWebBackupResult(false, "Backup save failed: " + e.getMessage());
        }
    }

    private void handleImportFromUri(Uri uri) {
        try {
            InputStream is = getContentResolver().openInputStream(uri);
            if (is == null) {
                notifyWebBackupResult(false, "Unable to read selected backup file.");
                return;
            }
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            try {
                byte[] chunk = new byte[4096];
                int totalRead = 0;
                int n;
                while ((n = is.read(chunk)) != -1) {
                    totalRead += n;
                    if (totalRead > MAX_BACKUP_FILE_BYTES) {
                        notifyWebBackupResult(false, "Selected file is too large to be a valid backup.");
                        return;
                    }
                    buffer.write(chunk, 0, n);
                }
            } finally {
                is.close();
            }
            String payload = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
            int restored = dbHelper.importFullDatabaseJson(payload, true);
            vibrateCelebration();
            notifyWebBackupResult(true, "Restored " + restored + " care logs safely, " + CareNotificationScheduler.pickSweetNickname() + "! \uD83D\uDC96");
        } catch (Exception e) {
            notifyWebBackupResult(false, "Restore failed — please select a valid Care JSON backup file.");
        }
    }

    private void notifyWebBackupResult(final boolean success, final String message) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    JSONObject payload = new JSONObject();
                    payload.put("ok", success);
                    payload.put("message", message);
                    String script = "window.__onNativeBackupEvent && window.__onNativeBackupEvent(" + payload.toString() + ");";
                    webView.evaluateJavascript(script, null);
                } catch (Exception ignored) {
                }
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getBooleanExtra("opened_from_alert", false)) {
            suppressNextResumeGreeting = true;
        }
    }

    public static void notifyWebBeeperStateChanged(final boolean isBeeping, final String alertTitle) {
        MainActivity act = currentInstanceRef.get();
        if (act != null) {
            act.pushBeeperStateToWeb(isBeeping, alertTitle);
        }
    }

    public void pushBeeperStateToWeb(final boolean isBeeping, final String alertTitle) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("beeping", isBeeping);
                    obj.put("title", alertTitle != null ? alertTitle : "");
                    webView.evaluateJavascript(
                        "window.__onNativeBeeperState && window.__onNativeBeeperState(" + obj.toString() + ");",
                        null
                    );
                } catch (Exception ignored) {
                }
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        lastBackgroundedAt = System.currentTimeMillis();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            final boolean granted = isNotificationPermissionGranted();
            webView.evaluateJavascript(
                "window.__onNotifPermissionChanged && window.__onNotifPermissionChanged(" + granted + ");",
                null
            );

            if (CareBeeperManager.isBeeping()) {
                pushBeeperStateToWeb(true, CareBeeperManager.getActiveAlertTitle());
            } else {
                pushBeeperStateToWeb(false, "");
            }

            // Show "Good Morning/Afternoon/Evening - I miss u Pupuu" whenever she re-opens the app from background
            // (unless an active alarm beeper is ringing so she can dismiss the alert immediately!)
            if (initialLoadComplete && !suppressNextResumeGreeting && !CareBeeperManager.isBeeping() && lastBackgroundedAt > 0) {
                long awayMs = System.currentTimeMillis() - lastBackgroundedAt;
                if (awayMs >= 5000L) {
                    webView.evaluateJavascript(
                        "window.__onAppReopened && window.__onAppReopened();",
                        null
                    );
                }
            }
            suppressNextResumeGreeting = false;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){ return (window.__handleBackPress && window.__handleBackPress()) ? 'handled' : 'exit'; })()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value != null && value.contains("handled")) {
                            return;
                        }
                        MainActivity.super.onBackPressed();
                    }
                }
            );
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (dbHelper != null) {
            dbHelper.close();
        }
        super.onDestroy();
    }
}
