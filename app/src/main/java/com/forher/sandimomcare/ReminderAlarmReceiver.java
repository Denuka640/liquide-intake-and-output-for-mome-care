package com.forher.sandimomcare;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

public class ReminderAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        String kind = intent.getStringExtra(CareNotificationScheduler.EXTRA_KIND);
        long itemId = intent.getLongExtra(CareNotificationScheduler.EXTRA_ID, -1L);
        if (itemId <= 0) return;

        CareDatabaseHelper dbHelper = new CareDatabaseHelper(context);
        try {
            String momName = dbHelper.getSetting("mom_name", "Mom");
            String petName = CareNotificationScheduler.pickSweetNickname();

            if ("TIMER".equalsIgnoreCase(kind)) {
                JSONObject timer = dbHelper.getTimerByIdJson(itemId);
                if (timer == null) return;
                String status = timer.optString("status", "RUNNING");
                if ("CANCELLED".equalsIgnoreCase(status)) return;

                dbHelper.updateTimerStatus(itemId, "COMPLETED");
                String label = timer.optString("label", "Care Timer");
                int secs = timer.optInt("durationSeconds", 60);
                int mins = Math.max(1, Math.round(secs / 60.0f));

                String title = "⏱️ Timer Up, " + petName + "! 💖";
                String body = label + " (" + mins + "m) finished! Tap to check on " + momName + " and log her reading.";
                CareNotificationScheduler.showPushNotification(context, true, 50000 + (int) (itemId % 40000), title, body);
            } else {
                JSONObject rem = dbHelper.getReminderByIdJson(itemId);
                if (rem == null || !rem.optBoolean("enabled", false)) return;

                String remTitle = rem.optString("title", "Check Mom's Fluids");
                String cat = rem.optString("category", "WATER");
                String emoji = "💧";
                if ("URINE".equalsIgnoreCase(cat)) emoji = "🌼";
                else if ("MEDS".equalsIgnoreCase(cat)) emoji = "💊";
                else if ("CHECK".equalsIgnoreCase(cat)) emoji = "🩺";

                String title = emoji + " " + remTitle;
                String body = "Gentle reminder for " + petName + " 💖 Time to check " + momName + " — so proud of how well you care for her!";
                CareNotificationScheduler.showPushNotification(context, false, 30000 + (int) (itemId % 40000), title, body);

                // Reschedule next repeating occurrence automatically!
                long nextTrigger = CareDatabaseHelper.computeNextReminderTrigger(
                        rem.optString("scheduleType", "DAILY"),
                        rem.optInt("hourOfDay", 8),
                        rem.optInt("minuteOfHour", 0),
                        rem.optInt("intervalMinutes", 120)
                );
                dbHelper.updateReminderNextTrigger(itemId, nextTrigger);
                CareNotificationScheduler.scheduleReminderAlarm(context, itemId, nextTrigger);
            }
        } finally {
            dbHelper.close();
        }
    }
}
