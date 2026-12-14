package com.forher.sandimomcare;

import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * Manages audible repeating notification beeper + vibration pulses for Reminders & Countdown Timers,
 * with instant dismissal from the notification action button, notification swipe, or inside the app.
 */
public class CareBeeperManager {

    private static final long AUTO_STOP_TIMEOUT_MS = 45000L; // Safety auto-stop after 45s
    private static final long BEEP_CYCLE_MS = 2200L;

    private static final Handler HANDLER = new Handler(Looper.getMainLooper());
    private static boolean beeping = false;
    private static int activeNotificationId = -1;
    private static String activeAlertTitle = "";
    private static Ringtone activeRingtone = null;
    private static ToneGenerator toneGen = null;

    private static final Runnable BEEP_LOOP = new Runnable() {
        @Override
        public void run() {
            if (!beeping) return;
            playSingleBeepBurst();
            HANDLER.postDelayed(this, BEEP_CYCLE_MS);
        }
    };

    private static final Runnable AUTO_STOP_RUNNABLE = new Runnable() {
        @Override
        public void run() {
            stopBeeper(null, false);
        }
    };

    private static Context appCtx;

    public static synchronized void startBeeper(Context context, int notificationId, String alertTitle) {
        stopBeeper(context, false);

        if (context != null) {
            appCtx = context.getApplicationContext();
            CareDatabaseHelper db = new CareDatabaseHelper(appCtx);
            try {
                if ("false".equalsIgnoreCase(db.getSetting("beeper_enabled", "true"))) {
                    return;
                }
            } finally {
                db.close();
            }
        }

        beeping = true;
        activeNotificationId = notificationId;
        activeAlertTitle = alertTitle != null ? alertTitle : "Mom Care Alert";

        // Setup crisp ToneGenerator alarm beeper (works reliably even if ringtone stream is quiet)
        try {
            toneGen = new ToneGenerator(AudioManager.STREAM_ALARM, 92);
        } catch (Exception ignored) {
            try {
                toneGen = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 92);
            } catch (Exception ignored2) {
            }
        }

        // Also prepare system alarm/notification chime fallback
        if (appCtx != null) {
            try {
                Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (uri == null) {
                    uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                }
                if (uri != null) {
                    activeRingtone = RingtoneManager.getRingtone(appCtx, uri);
                    if (activeRingtone != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        activeRingtone.setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_ALARM)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build());
                    }
                }
            } catch (Exception ignored) {
            }
        }

        HANDLER.post(BEEP_LOOP);
        HANDLER.postDelayed(AUTO_STOP_RUNNABLE, AUTO_STOP_TIMEOUT_MS);
        MainActivity.notifyWebBeeperStateChanged(true, activeAlertTitle);
    }

    private static synchronized void playSingleBeepBurst() {
        if (!beeping) return;

        // Play crisp double-beep electronic pager chime via ToneGenerator
        boolean playedTone = false;
        if (toneGen != null) {
            try {
                toneGen.startTone(ToneGenerator.TONE_PROP_BEEP2, 320);
                playedTone = true;
            } catch (Exception ignored) {
            }
        }

        // Fallback to system ringtone if ToneGenerator unavailable
        if (!playedTone && activeRingtone != null) {
            try {
                if (!activeRingtone.isPlaying()) {
                    activeRingtone.play();
                }
            } catch (Exception ignored) {
            }
        }

        // Gentle rhythmic vibration pulse alongside beep
        if (appCtx != null) {
            try {
                Vibrator v = (Vibrator) appCtx.getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    long[] pattern = new long[]{0, 220, 130, 240};
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createWaveform(pattern, -1));
                    } else {
                        v.vibrate(pattern, -1);
                    }
                }
            } catch (Exception ignored) {
            }
        }
    }

    public static synchronized void stopBeeper(Context context, boolean cancelNotificationToo) {
        boolean wasBeeping = beeping;
        int prevNotifId = activeNotificationId;

        beeping = false;
        activeNotificationId = -1;
        activeAlertTitle = "";

        HANDLER.removeCallbacks(BEEP_LOOP);
        HANDLER.removeCallbacks(AUTO_STOP_RUNNABLE);

        if (activeRingtone != null) {
            try {
                if (activeRingtone.isPlaying()) {
                    activeRingtone.stop();
                }
            } catch (Exception ignored) {
            }
            activeRingtone = null;
        }

        if (toneGen != null) {
            try {
                toneGen.stopTone();
                toneGen.release();
            } catch (Exception ignored) {
            }
            toneGen = null;
        }

        Context ctx = context != null ? context.getApplicationContext() : appCtx;
        if (ctx != null) {
            try {
                Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null) v.cancel();
            } catch (Exception ignored) {
            }

            if (cancelNotificationToo && prevNotifId > 0) {
                try {
                    NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                    if (nm != null) nm.cancel(prevNotifId);
                } catch (Exception ignored) {
                }
            }
        }

        if (wasBeeping) {
            MainActivity.notifyWebBeeperStateChanged(false, "");
        }
    }

    public static synchronized boolean isBeeping() {
        return beeping;
    }

    public static synchronized String getActiveAlertTitle() {
        return activeAlertTitle;
    }
}
