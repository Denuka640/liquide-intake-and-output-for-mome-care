package com.forher.sandimomcare;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Random;

public class CareNotificationScheduler {

    public static final String CHANNEL_REMINDERS = "sandi_care_reminders_v3";
    public static final String CHANNEL_TIMERS = "sandi_care_timers_v3";

    public static final String EXTRA_KIND = "extra_kind"; // "REMINDER" or "TIMER"
    public static final String EXTRA_ID = "extra_item_id";

    private static final String[] PET_NAMES = new String[]{
        "Chooty Manika",
        "Sandia",
        "My Some",
        "My Baby",
        "Bunny"
    };

    public static String pickSweetNickname() {
        int idx = new Random().nextInt(PET_NAMES.length);
        return PET_NAMES[idx];
    }

    public static void ensureNotificationChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        AudioAttributes audioAttrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();

        Uri defaultSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

        NotificationChannel reminderChannel = new NotificationChannel(
                CHANNEL_REMINDERS,
                "Mom Care Reminders 💖",
                NotificationManager.IMPORTANCE_HIGH
        );
        reminderChannel.setDescription("Daily & interval fluid care reminders with dismissible beeper");
        reminderChannel.enableVibration(true);
        reminderChannel.setVibrationPattern(new long[]{0, 220, 120, 260});
        if (defaultSound != null) {
            reminderChannel.setSound(defaultSound, audioAttrs);
        }
        reminderChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(reminderChannel);

        NotificationChannel timerChannel = new NotificationChannel(
                CHANNEL_TIMERS,
                "Care Countdown Timers ⏱️",
                NotificationManager.IMPORTANCE_HIGH
        );
        timerChannel.setDescription("Countdown timer completion alerts with dismissible beeper");
        timerChannel.enableVibration(true);
        timerChannel.setVibrationPattern(new long[]{0, 350, 150, 350, 150, 450});
        if (defaultSound != null) {
            timerChannel.setSound(defaultSound, audioAttrs);
        }
        timerChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(timerChannel);
    }

    public static void scheduleReminderAlarm(Context context, long reminderId, long triggerAtMs) {
        if (triggerAtMs <= 0) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        PendingIntent pi = buildReceiverPendingIntent(context, "REMINDER", reminderId, reminderRequestCode(reminderId));
        scheduleExactWithFallback(context, am, triggerAtMs, pi, false);
    }

    public static void cancelReminderAlarm(Context context, long reminderId) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = buildReceiverPendingIntent(context, "REMINDER", reminderId, reminderRequestCode(reminderId));
        am.cancel(pi);
    }

    public static void scheduleTimerAlarm(Context context, long timerId, long targetAtMs) {
        if (targetAtMs <= 0) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        PendingIntent pi = buildReceiverPendingIntent(context, "TIMER", timerId, timerRequestCode(timerId));
        scheduleExactWithFallback(context, am, targetAtMs, pi, true);
    }

    public static void cancelTimerAlarm(Context context, long timerId) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = buildReceiverPendingIntent(context, "TIMER", timerId, timerRequestCode(timerId));
        am.cancel(pi);
    }

    private static void scheduleExactWithFallback(
            Context context,
            AlarmManager am,
            long triggerAtMs,
            PendingIntent alarmPi,
            boolean preferAlarmClock
    ) {
        long safeTime = Math.max(System.currentTimeMillis() + 1000L, triggerAtMs);
        if (preferAlarmClock) {
            try {
                Intent openIntent = new Intent(context, MainActivity.class);
                openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent showPi = PendingIntent.getActivity(
                        context,
                        999,
                        openIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                AlarmManager.AlarmClockInfo clockInfo = new AlarmManager.AlarmClockInfo(safeTime, showPi);
                am.setAlarmClock(clockInfo, alarmPi);
                return;
            } catch (Exception ignored) {
            }
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, safeTime, alarmPi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, safeTime, alarmPi);
                }
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, safeTime, alarmPi);
            }
        } catch (SecurityException se) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, safeTime, alarmPi);
        }
    }

    private static PendingIntent buildReceiverPendingIntent(Context context, String kind, long itemId, int requestCode) {
        Intent intent = new Intent(context, ReminderAlarmReceiver.class);
        intent.putExtra(EXTRA_KIND, kind);
        intent.putExtra(EXTRA_ID, itemId);
        intent.setData(Uri.parse("sandicare://" + kind.toLowerCase() + "/" + itemId));
        return PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static int reminderRequestCode(long reminderId) {
        return 100000 + (int) (reminderId % 80000);
    }

    private static int timerRequestCode(long timerId) {
        return 200000 + (int) (timerId % 80000);
    }

    public static void showPushNotificationWithBeeper(
            Context context,
            boolean isTimer,
            int notificationId,
            String title,
            String message,
            boolean activateBeeper
    ) {
        ensureNotificationChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra("opened_from_alert", true);
        PendingIntent contentPi = PendingIntent.getActivity(
                context,
                notificationId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        // Dismiss Beeper PendingIntent (used for BOTH the "🔇 Dismiss Beeper" button AND notification swipe-away!)
        Intent dismissIntent = new Intent(context, DismissBeeperReceiver.class);
        dismissIntent.putExtra(DismissBeeperReceiver.EXTRA_NOTIF_ID, notificationId);
        dismissIntent.setData(Uri.parse("sandicare://dismiss/" + notificationId));
        PendingIntent dismissPi = PendingIntent.getBroadcast(
                context,
                300000 + (notificationId % 80000),
                dismissIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder = new Notification.Builder(context, isTimer ? CHANNEL_TIMERS : CHANNEL_REMINDERS);
        } else {
            builder = new Notification.Builder(context)
                    .setPriority(Notification.PRIORITY_HIGH)
                    .setDefaults(Notification.DEFAULT_ALL);
        }

        Notification.Action dismissAction = new Notification.Action.Builder(
                R.drawable.ic_launcher,
                "\uD83D\uDD07 Dismiss Beeper",
                dismissPi
        ).build();

        builder.setSmallIcon(R.drawable.ic_launcher)
               .setColor(0xFFFF4D8D)
               .setContentTitle(title)
               .setContentText(message)
               .setStyle(new Notification.BigTextStyle().bigText(message))
               .setAutoCancel(true)
               .setContentIntent(contentPi)
               .setDeleteIntent(dismissPi)
               .addAction(dismissAction);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            builder.setCategory(isTimer ? Notification.CATEGORY_ALARM : Notification.CATEGORY_REMINDER);
            builder.setVisibility(Notification.VISIBILITY_PUBLIC);
        }

        nm.notify(notificationId, builder.build());

        if (activateBeeper) {
            CareBeeperManager.startBeeper(context, notificationId, title);
        }
    }

    public static void rescheduleAllFromDatabase(Context context, CareDatabaseHelper dbHelper) {
        try {
            ensureNotificationChannels(context);
            JSONArray reminders = dbHelper.getAllRemindersJson();
            long now = System.currentTimeMillis();
            for (int i = 0; i < reminders.length(); i++) {
                JSONObject r = reminders.getJSONObject(i);
                if (!r.optBoolean("enabled", false)) continue;
                long id = r.getLong("id");
                long next = r.optLong("nextTriggerAt", 0);
                if (next <= now) {
                    next = CareDatabaseHelper.computeNextReminderTrigger(
                            r.optString("scheduleType", "DAILY"),
                            r.optInt("hourOfDay", 8),
                            r.optInt("minuteOfHour", 0),
                            r.optInt("intervalMinutes", 120)
                    );
                    dbHelper.updateReminderNextTrigger(id, next);
                }
                scheduleReminderAlarm(context, id, next);
            }

            JSONArray timers = dbHelper.getActiveAndRecentTimersJson();
            for (int j = 0; j < timers.length(); j++) {
                JSONObject t = timers.getJSONObject(j);
                long tid = t.getLong("id");
                long target = t.getLong("targetAt");
                if (target > now) {
                    scheduleTimerAlarm(context, tid, target);
                }
            }
        } catch (Exception ignored) {
        }
    }
}
