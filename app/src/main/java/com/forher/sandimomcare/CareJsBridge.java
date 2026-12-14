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
