package com.forher.sandimomcare;

import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

public class CareJsBridge {

    private final MainActivity activity;
    private final CareDatabaseHelper dbHelper;
    private final CloudBackupManager cloudManager;

    public CareJsBridge(MainActivity activity, CareDatabaseHelper dbHelper, CloudBackupManager cloudManager) {
        this.activity = activity;
        this.dbHelper = dbHelper;
        this.cloudManager = cloudManager;
    }

    @JavascriptInterface
    public String getSettings() {
        try {
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("data", dbHelper.getAllSettingsJson());
            res.put("notifGranted", activity.isNotificationPermissionGranted());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String saveSettings(String settingsJson) {
        try {
            JSONObject incoming = new JSONObject(settingsJson);
            dbHelper.saveSettingsFromJson(incoming);
            if (incoming.has("dark_mode")) {
                boolean isDark = "true".equalsIgnoreCase(incoming.optString("dark_mode", "false"));
                activity.applySystemBarTheme(isDark);
            }
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("data", dbHelper.getAllSettingsJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public void setDarkModeNative(boolean isDark) {
        dbHelper.setSetting("dark_mode", isDark ? "true" : "false");
        activity.applySystemBarTheme(isDark);
    }

    // =========================================================================
    // FLUID LOGS
    // =========================================================================
    @JavascriptInterface
    public String addFluidLog(
            String logType,
            int amountMl,
            long loggedAt,
            String dateKey,
            String timeLabel,
            String subType,
            String note
    ) {
        try {
            long id = dbHelper.addLog(logType, amountMl, loggedAt, dateKey, timeLabel, subType, note);
            activity.vibrateCelebration();
            JSONObject res = new JSONObject();
            res.put("ok", id > 0);
            res.put("insertedId", id);
            res.put("daily", dbHelper.getDailySummaryAndLogs(dateKey));
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String updateFluidLog(
            long id,
            String logType,
            int amountMl,
            long loggedAt,
            String dateKey,
            String timeLabel,
            String subType,
            String note
    ) {
        try {
            boolean updated = dbHelper.updateLog(id, logType, amountMl, loggedAt, dateKey, timeLabel, subType, note);
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", updated);
            res.put("daily", dbHelper.getDailySummaryAndLogs(dateKey));
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String deleteFluidLog(long id, String currentDateKey) {
        try {
            boolean deleted = dbHelper.deleteLog(id);
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", deleted);
            res.put("daily", dbHelper.getDailySummaryAndLogs(currentDateKey));
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String getDailyDashboard(String dateKey) {
        try {
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("daily", dbHelper.getDailySummaryAndLogs(dateKey));
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String getMultiDayOverview(String dateKeysJsonArray) {
        try {
            JSONArray keys = new JSONArray(dateKeysJsonArray);
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("days", dbHelper.getMultiDayOverview(keys));
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String getHistoryDays(int limit) {
        try {
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("days", dbHelper.getHistoryDaysList(limit));
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    // =========================================================================
    // REMINDERS & TIMERS + REAL ANDROID PUSH NOTIFICATIONS
    // =========================================================================
    @JavascriptInterface
    public boolean hasNotificationPermission() {
        return activity.isNotificationPermissionGranted();
    }

    @JavascriptInterface
    public void requestNotificationPermission() {
        activity.vibrateGentle();
        activity.requestNotificationPermissionIfNeeded(true);
    }

    @JavascriptInterface
    public String sendTestPushNotification() {
        try {
            activity.vibrateCelebration();
            if (!activity.isNotificationPermissionGranted()) {
                activity.requestNotificationPermissionIfNeeded(true);
                JSONObject res = new JSONObject();
                res.put("ok", false);
                res.put("needsPermission", true);
                res.put("message", "Please tap Allow on Android's notification prompt so push alerts can pop up!");
                return res.toString();
            }
            String pet = CareNotificationScheduler.pickSweetNickname();
            String mom = dbHelper.getSetting("mom_name", "Mom");
            CareNotificationScheduler.showPushNotificationWithBeeper(
                    activity,
                    false,
                    77777,
                    "🔔 Care Beeper Test, " + pet + "!",
                    "Beeper & push alerts are working! Tap 'Dismiss Beeper' to silence caring for " + mom + " 💖",
                    true
            );
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("beeping", CareBeeperManager.isBeeping());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String getRemindersAndTimers() {
        try {
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("notifGranted", activity.isNotificationPermissionGranted());
            res.put("beeperEnabled", !"false".equalsIgnoreCase(dbHelper.getSetting("beeper_enabled", "true")));
            res.put("beeping", CareBeeperManager.isBeeping());
            res.put("activeAlertTitle", CareBeeperManager.getActiveAlertTitle());
            res.put("reminders", dbHelper.getAllRemindersJson());
            res.put("timers", dbHelper.getActiveAndRecentTimersJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String dismissActiveBeeper() {
        try {
            CareBeeperManager.stopBeeper(activity, true);
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", true);
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String setBeeperEnabled(boolean enabled) {
        try {
            dbHelper.setSetting("beeper_enabled", enabled ? "true" : "false");
            if (!enabled) {
                CareBeeperManager.stopBeeper(activity, false);
            }
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("beeperEnabled", enabled);
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String addCareReminder(
            String title,
            String category,
            String scheduleType,
            int hourOfDay,
            int minuteOfHour,
            int intervalMinutes
    ) {
        try {
            activity.requestNotificationPermissionIfNeeded(false);
            long id = dbHelper.addReminder(title, category, scheduleType, hourOfDay, minuteOfHour, intervalMinutes);
            JSONObject rem = dbHelper.getReminderByIdJson(id);
            if (rem != null) {
                CareNotificationScheduler.scheduleReminderAlarm(activity, id, rem.optLong("nextTriggerAt", 0));
            }
            activity.vibrateCelebration();
            JSONObject res = new JSONObject();
            res.put("ok", id > 0);
            res.put("reminders", dbHelper.getAllRemindersJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String updateCareReminder(
            long id,
            String title,
            String category,
            String scheduleType,
            int hourOfDay,
            int minuteOfHour,
            int intervalMinutes
    ) {
        try {
            activity.requestNotificationPermissionIfNeeded(false);
            long nextAt = dbHelper.updateReminder(id, title, category, scheduleType, hourOfDay, minuteOfHour, intervalMinutes);
            if (nextAt > 0) {
                CareNotificationScheduler.scheduleReminderAlarm(activity, id, nextAt);
            }
            activity.vibrateCelebration();
            JSONObject res = new JSONObject();
            res.put("ok", nextAt > 0);
            res.put("reminders", dbHelper.getAllRemindersJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String toggleCareReminder(long id, boolean enabled) {
        try {
            activity.vibrateGentle();
            if (enabled) {
                activity.requestNotificationPermissionIfNeeded(false);
                long nextAt = dbHelper.toggleReminder(id, true);
                CareNotificationScheduler.scheduleReminderAlarm(activity, id, nextAt);
            } else {
                dbHelper.toggleReminder(id, false);
                CareNotificationScheduler.cancelReminderAlarm(activity, id);
            }
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("reminders", dbHelper.getAllRemindersJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String deleteCareReminder(long id) {
        try {
            activity.vibrateGentle();
            CareNotificationScheduler.cancelReminderAlarm(activity, id);
            dbHelper.deleteReminder(id);
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("reminders", dbHelper.getAllRemindersJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String startCareTimer(String label, int durationSeconds) {
        try {
            activity.requestNotificationPermissionIfNeeded(false);
            long tid = dbHelper.startCountdownTimer(label, durationSeconds);
            JSONObject timer = dbHelper.getTimerByIdJson(tid);
            if (timer != null) {
                CareNotificationScheduler.scheduleTimerAlarm(activity, tid, timer.optLong("targetAt", 0));
            }
            activity.vibrateCelebration();
            JSONObject res = new JSONObject();
            res.put("ok", tid > 0);
            res.put("timers", dbHelper.getActiveAndRecentTimersJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String cancelCareTimer(long id) {
        try {
            activity.vibrateGentle();
            CareNotificationScheduler.cancelTimerAlarm(activity, id);
            dbHelper.updateTimerStatus(id, "CANCELLED");
            dbHelper.deleteTimer(id);
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("timers", dbHelper.getActiveAndRecentTimersJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    // =========================================================================
    // DOCTOR'S NOTES (GLOBAL REFERENCE NOTES)
    // =========================================================================
    @JavascriptInterface
    public String getDoctorNotes() {
        try {
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("notes", dbHelper.getAllDoctorNotesJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String addDoctorNote(String title, String noteText, String refDate, String refTime, boolean isPinned) {
        try {
            long id = dbHelper.addDoctorNote(title, noteText, refDate, refTime, isPinned);
            activity.vibrateCelebration();
            JSONObject res = new JSONObject();
            res.put("ok", id > 0);
            res.put("notes", dbHelper.getAllDoctorNotesJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String updateDoctorNote(long id, String title, String noteText, String refDate, String refTime, boolean isPinned) {
        try {
            boolean updated = dbHelper.updateDoctorNote(id, title, noteText, refDate, refTime, isPinned);
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", updated);
            res.put("notes", dbHelper.getAllDoctorNotesJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String togglePinDoctorNote(long id, boolean isPinned) {
        try {
            boolean updated = dbHelper.togglePinDoctorNote(id, isPinned);
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", updated);
            res.put("notes", dbHelper.getAllDoctorNotesJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String deleteDoctorNote(long id) {
        try {
            boolean deleted = dbHelper.deleteDoctorNote(id);
            activity.vibrateGentle();
            JSONObject res = new JSONObject();
            res.put("ok", deleted);
            res.put("notes", dbHelper.getAllDoctorNotesJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    // =========================================================================
    // CLOUD & LOCAL BACKUP
    // =========================================================================
    @JavascriptInterface
    public String getCloudBackupStatus() {
        try {
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("status", cloudManager.getCloudStatusJson());
            return res.toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public String triggerCloudSync() {
        try {
            activity.vibrateGentle();
            return cloudManager.triggerCloudSyncAttempt().toString();
        } catch (Exception e) {
            return errorJson(e.getMessage());
        }
    }

    @JavascriptInterface
    public void exportBackupFileToDevice(String suggestedFileName) {
        activity.vibrateGentle();
        activity.launchSaveBackupDocument(suggestedFileName);
    }

    @JavascriptInterface
    public void importBackupFileFromDevice() {
        activity.vibrateGentle();
        activity.launchOpenBackupDocument();
    }

    @JavascriptInterface
    public void shareCareReport(String title, String reportBody) {
        activity.vibrateGentle();
        activity.launchShareTextIntent(title, reportBody);
    }

    @JavascriptInterface
    public void hapticTap() {
        activity.vibrateGentle();
    }

    private String errorJson(String msg) {
        try {
            JSONObject err = new JSONObject();
            err.put("ok", false);
            err.put("error", msg != null ? msg : "Unexpected error");
            return err.toString();
        } catch (Exception ignored) {
            return "{\"ok\":false,\"error\":\"Unexpected error\"}";
        }
    }
}
