package com.forher.sandimomcare;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class CareDatabaseHelper extends SQLiteOpenHelper {

    public static final String DATABASE_NAME = "sandi_mom_care.db";
    public static final int DATABASE_VERSION = 1;

    public static final String TABLE_LOGS = "fluid_logs";
    public static final String TABLE_SETTINGS = "app_settings";
    public static final String TABLE_BACKUPS = "backup_history";

    public CareDatabaseHelper(Context context) {
        super(context, DATABASE_NAME, null, DATABASE_VERSION);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE " + TABLE_LOGS + " (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "log_type TEXT NOT NULL, " +
            "amount_ml INTEGER NOT NULL, " +
            "logged_at INTEGER NOT NULL, " +
            "date_key TEXT NOT NULL, " +
            "time_label TEXT NOT NULL, " +
            "sub_type TEXT NOT NULL DEFAULT '', " +
            "note TEXT NOT NULL DEFAULT '', " +
            "synced_to_cloud INTEGER NOT NULL DEFAULT 0, " +
            "updated_at INTEGER NOT NULL" +
            ")"
        );

        db.execSQL("CREATE INDEX idx_logs_date_key ON " + TABLE_LOGS + "(date_key)");
        db.execSQL("CREATE INDEX idx_logs_logged_at ON " + TABLE_LOGS + "(logged_at)");

        db.execSQL(
            "CREATE TABLE " + TABLE_SETTINGS + " (" +
            "setting_key TEXT PRIMARY KEY, " +
            "setting_value TEXT NOT NULL" +
            ")"
        );

        db.execSQL(
            "CREATE TABLE " + TABLE_BACKUPS + " (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "backup_type TEXT NOT NULL, " +
            "provider TEXT NOT NULL, " +
            "record_count INTEGER NOT NULL, " +
            "status TEXT NOT NULL, " +
            "created_at INTEGER NOT NULL" +
            ")"
        );

        seedDefaultSettings(db);
    }

    private void seedDefaultSettings(SQLiteDatabase db) {
        insertDefaultSetting(db, "girl_name", "Sandi");
        insertDefaultSetting(db, "mom_name", "Mom");
        insertDefaultSetting(db, "partner_signature", "Forever Yours 💖");
        insertDefaultSetting(db, "max_water_limit_ml", "1500");
        insertDefaultSetting(db, "theme_style", "sakura_rose");
        insertDefaultSetting(db, "custom_love_note",
            "My sweet Sandi, watching how tenderly and patiently you take care of Mom fills my heart with so much pride. Even on tiring days, remember you are my strongest, sweetest good girl—and I love you more than words can ever say! 💖");
        insertDefaultSetting(db, "cloud_provider", "google_drive_pending");
        insertDefaultSetting(db, "cloud_auto_sync", "false");
        insertDefaultSetting(db, "last_local_backup", "");
        insertDefaultSetting(db, "last_cloud_backup", "");
    }

    private void insertDefaultSetting(SQLiteDatabase db, String key, String value) {
        ContentValues cv = new ContentValues();
        cv.put("setting_key", key);
        cv.put("setting_value", value);
        db.insertWithOnConflict(TABLE_SETTINGS, null, cv, SQLiteDatabase.CONFLICT_IGNORE);
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // Future schema migrations preserve all user care logs safely
    }

    public synchronized long addLog(
            String logType,
            int amountMl,
            long loggedAt,
            String dateKey,
            String timeLabel,
            String subType,
            String note
    ) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("log_type", normalizeType(logType));
        cv.put("amount_ml", Math.max(1, amountMl));
        cv.put("logged_at", loggedAt);
        cv.put("date_key", dateKey);
        cv.put("time_label", timeLabel);
        cv.put("sub_type", subType != null ? subType : "");
        cv.put("note", note != null ? note : "");
        cv.put("synced_to_cloud", 0);
        cv.put("updated_at", System.currentTimeMillis());
        return db.insert(TABLE_LOGS, null, cv);
    }

    public synchronized boolean updateLog(
            long id,
            String logType,
            int amountMl,
            long loggedAt,
            String dateKey,
            String timeLabel,
            String subType,
            String note
    ) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("log_type", normalizeType(logType));
        cv.put("amount_ml", Math.max(1, amountMl));
        cv.put("logged_at", loggedAt);
        cv.put("date_key", dateKey);
        cv.put("time_label", timeLabel);
        cv.put("sub_type", subType != null ? subType : "");
        cv.put("note", note != null ? note : "");
        cv.put("synced_to_cloud", 0);
        cv.put("updated_at", System.currentTimeMillis());
        int rows = db.update(TABLE_LOGS, cv, "id = ?", new String[]{String.valueOf(id)});
        return rows > 0;
    }

    public synchronized boolean deleteLog(long id) {
        SQLiteDatabase db = getWritableDatabase();
        int rows = db.delete(TABLE_LOGS, "id = ?", new String[]{String.valueOf(id)});
        return rows > 0;
    }

    private String normalizeType(String type) {
        if (type != null && type.trim().equalsIgnoreCase("URINE")) {
            return "URINE";
        }
        return "WATER";
    }

    public synchronized String getSetting(String key, String fallback) {
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.query(
            TABLE_SETTINGS,
            new String[]{"setting_value"},
            "setting_key = ?",
            new String[]{key},
            null, null, null
        );
        try {
            if (c.moveToFirst()) {
                return c.getString(0);
            }
        } finally {
            c.close();
        }
        return fallback;
    }

    public synchronized void setSetting(String key, String value) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("setting_key", key);
        cv.put("setting_value", value != null ? value : "");
        db.insertWithOnConflict(TABLE_SETTINGS, null, cv, SQLiteDatabase.CONFLICT_REPLACE);
    }

    public synchronized int getMaxWaterLimitMl() {
        String raw = getSetting("max_water_limit_ml", "1500");
        try {
            int val = Integer.parseInt(raw.trim());
            return val > 0 ? val : 1500;
        } catch (NumberFormatException e) {
            return 1500;
        }
    }

    public synchronized JSONObject getAllSettingsJson() throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        JSONObject obj = new JSONObject();
        Cursor c = db.query(TABLE_SETTINGS, new String[]{"setting_key", "setting_value"},
                null, null, null, null, null);
        try {
            while (c.moveToNext()) {
                obj.put(c.getString(0), c.getString(1));
            }
        } finally {
            c.close();
        }
        obj.put("unsynced_count", getUnsyncedCount());
        obj.put("total_records", getTotalLogCount());
        return obj;
    }

    public synchronized void saveSettingsFromJson(JSONObject incoming) throws JSONException {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            JSONArray names = incoming.names();
            if (names != null) {
                for (int i = 0; i < names.length(); i++) {
                    String key = names.getString(i);
                    String val = incoming.optString(key, "");
                    ContentValues cv = new ContentValues();
                    cv.put("setting_key", key);
                    cv.put("setting_value", val);
                    db.insertWithOnConflict(TABLE_SETTINGS, null, cv, SQLiteDatabase.CONFLICT_REPLACE);
                }
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }

    public synchronized JSONObject getDailySummaryAndLogs(String dateKey) throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        int maxLimit = getMaxWaterLimitMl();

        int waterTotal = 0;
        int urineTotal = 0;
        int waterCount = 0;
        int urineCount = 0;

        int[] hourlyWater = new int[24];
        int[] hourlyUrine = new int[24];

        JSONArray logsArray = new JSONArray();

        Cursor c = db.query(
            TABLE_LOGS,
            new String[]{"id", "log_type", "amount_ml", "logged_at", "date_key", "time_label", "sub_type", "note", "synced_to_cloud"},
            "date_key = ?",
            new String[]{dateKey},
            null, null,
            "logged_at ASC, id ASC"
        );

        try {
            while (c.moveToNext()) {
                long id = c.getLong(0);
                String type = c.getString(1);
                int amount = c.getInt(2);
                long loggedAt = c.getLong(3);
                String dKey = c.getString(4);
                String tLabel = c.getString(5);
                String subType = c.getString(6);
                String note = c.getString(7);
                int synced = c.getInt(8);

                int hour = parseHourFromTimeLabel(tLabel);

                if ("URINE".equals(type)) {
                    urineTotal += amount;
                    urineCount++;
                    hourlyUrine[hour] += amount;
                } else {
                    waterTotal += amount;
                    waterCount++;
                    hourlyWater[hour] += amount;
                }

                JSONObject item = new JSONObject();
                item.put("id", id);
                item.put("logType", type);
                item.put("amountMl", amount);
                item.put("loggedAt", loggedAt);
                item.put("dateKey", dKey);
                item.put("timeLabel", tLabel);
                item.put("subType", subType);
                item.put("note", note);
                item.put("synced", synced == 1);
                logsArray.put(item);
            }
        } finally {
            c.close();
        }

        JSONArray hourlyWaterArr = new JSONArray();
        JSONArray hourlyUrineArr = new JSONArray();
        for (int h = 0; h < 24; h++) {
            hourlyWaterArr.put(hourlyWater[h]);
            hourlyUrineArr.put(hourlyUrine[h]);
        }

        boolean exceeded = waterTotal > maxLimit;
        int exceededBy = exceeded ? (waterTotal - maxLimit) : 0;
        int remaining = exceeded ? 0 : (maxLimit - waterTotal);
        double pct = maxLimit > 0 ? ((waterTotal * 100.0) / maxLimit) : 0.0;

        JSONObject result = new JSONObject();
        result.put("dateKey", dateKey);
        result.put("waterTotalMl", waterTotal);
        result.put("urineTotalMl", urineTotal);
        result.put("netBalanceMl", waterTotal - urineTotal);
        result.put("waterCount", waterCount);
        result.put("urineCount", urineCount);
        result.put("maxWaterLimitMl", maxLimit);
        result.put("isLimitExceeded", exceeded);
        result.put("exceededByMl", exceededBy);
        result.put("remainingMl", remaining);
        result.put("limitPercentage", Math.round(pct * 10.0) / 10.0);
        result.put("hourlyWater", hourlyWaterArr);
        result.put("hourlyUrine", hourlyUrineArr);
        result.put("logs", logsArray);
        return result;
    }

    private int parseHourFromTimeLabel(String timeLabel) {
        if (timeLabel == null || timeLabel.length() < 2) return 12;
        try {
            int colon = timeLabel.indexOf(':');
            String hStr = colon > 0 ? timeLabel.substring(0, colon) : timeLabel.substring(0, 2);
            int h = Integer.parseInt(hStr.trim());
            if (h >= 0 && h <= 23) return h;
        } catch (Exception ignored) {
        }
        return 12;
    }

    public synchronized JSONArray getMultiDayOverview(JSONArray dateKeys) throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        int maxLimit = getMaxWaterLimitMl();
        JSONArray out = new JSONArray();

        for (int i = 0; i < dateKeys.length(); i++) {
            String dKey = dateKeys.getString(i);
            int water = 0;
            int urine = 0;
            int count = 0;
            Cursor c = db.rawQuery(
                "SELECT log_type, SUM(amount_ml), COUNT(*) FROM " + TABLE_LOGS +
                " WHERE date_key = ? GROUP BY log_type",
                new String[]{dKey}
            );
            try {
                while (c.moveToNext()) {
                    String type = c.getString(0);
                    int sum = c.getInt(1);
                    int cnt = c.getInt(2);
                    count += cnt;
                    if ("URINE".equals(type)) {
                        urine += sum;
                    } else {
                        water += sum;
                    }
                }
            } finally {
                c.close();
            }
            JSONObject dayObj = new JSONObject();
            dayObj.put("dateKey", dKey);
            dayObj.put("waterTotalMl", water);
            dayObj.put("urineTotalMl", urine);
            dayObj.put("netBalanceMl", water - urine);
            dayObj.put("entryCount", count);
            dayObj.put("maxWaterLimitMl", maxLimit);
            dayObj.put("isExceeded", water > maxLimit);
            out.put(dayObj);
        }
        return out;
    }

    public synchronized JSONArray getHistoryDaysList(int limit) throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        int maxLimit = getMaxWaterLimitMl();
        JSONArray list = new JSONArray();

        Cursor c = db.rawQuery(
            "SELECT date_key, " +
            "SUM(CASE WHEN log_type = 'WATER' THEN amount_ml ELSE 0 END) AS water_sum, " +
            "SUM(CASE WHEN log_type = 'URINE' THEN amount_ml ELSE 0 END) AS urine_sum, " +
            "COUNT(*) AS total_entries " +
            "FROM " + TABLE_LOGS + " " +
            "GROUP BY date_key " +
            "ORDER BY date_key DESC " +
            "LIMIT ?",
            new String[]{String.valueOf(Math.max(1, limit))}
        );

        try {
            while (c.moveToNext()) {
                String dKey = c.getString(0);
                int water = c.getInt(1);
                int urine = c.getInt(2);
                int entries = c.getInt(3);

                JSONObject obj = new JSONObject();
                obj.put("dateKey", dKey);
                obj.put("waterTotalMl", water);
                obj.put("urineTotalMl", urine);
                obj.put("netBalanceMl", water - urine);
                obj.put("entryCount", entries);
                obj.put("maxWaterLimitMl", maxLimit);
                obj.put("isExceeded", water > maxLimit);
                list.put(obj);
            }
        } finally {
            c.close();
        }
        return list;
    }

    public synchronized int getUnsyncedCount() {
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.rawQuery("SELECT COUNT(*) FROM " + TABLE_LOGS + " WHERE synced_to_cloud = 0", null);
        try {
            if (c.moveToFirst()) return c.getInt(0);
        } finally {
            c.close();
        }
        return 0;
    }

    public synchronized int getTotalLogCount() {
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.rawQuery("SELECT COUNT(*) FROM " + TABLE_LOGS, null);
        try {
            if (c.moveToFirst()) return c.getInt(0);
        } finally {
            c.close();
        }
        return 0;
    }

    public synchronized void recordBackupEvent(String backupType, String provider, int recordCount, String status) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("backup_type", backupType);
        cv.put("provider", provider);
        cv.put("record_count", recordCount);
        cv.put("status", status);
        cv.put("created_at", System.currentTimeMillis());
        db.insert(TABLE_BACKUPS, null, cv);
    }

    public synchronized JSONArray getBackupHistoryJson() throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        JSONArray arr = new JSONArray();
        Cursor c = db.query(
            TABLE_BACKUPS,
            new String[]{"id", "backup_type", "provider", "record_count", "status", "created_at"},
            null, null, null, null,
            "created_at DESC", "15"
        );
        try {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("backupType", c.getString(1));
                o.put("provider", c.getString(2));
                o.put("recordCount", c.getInt(3));
                o.put("status", c.getString(4));
                o.put("createdAt", c.getLong(5));
                arr.put(o);
            }
        } finally {
            c.close();
        }
        return arr;
    }

    public synchronized String exportFullDatabaseJson() throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        JSONObject root = new JSONObject();
        root.put("app", "SandiMomCare");
        root.put("schemaVersion", DATABASE_VERSION);
        root.put("exportedAt", System.currentTimeMillis());
        root.put("settings", getAllSettingsJson());

        JSONArray logs = new JSONArray();
        Cursor c = db.query(
            TABLE_LOGS,
            new String[]{"id", "log_type", "amount_ml", "logged_at", "date_key", "time_label", "sub_type", "note", "updated_at"},
            null, null, null, null,
            "logged_at ASC"
        );
        try {
            while (c.moveToNext()) {
                JSONObject item = new JSONObject();
                item.put("id", c.getLong(0));
                item.put("logType", c.getString(1));
                item.put("amountMl", c.getInt(2));
                item.put("loggedAt", c.getLong(3));
                item.put("dateKey", c.getString(4));
                item.put("timeLabel", c.getString(5));
                item.put("subType", c.getString(6));
                item.put("note", c.getString(7));
                item.put("updatedAt", c.getLong(8));
                logs.put(item);
            }
        } finally {
            c.close();
        }
        root.put("logs", logs);
        return root.toString(2);
    }

    public synchronized int importFullDatabaseJson(String jsonString, boolean replaceExisting) throws JSONException {
        JSONObject root = new JSONObject(jsonString);
        JSONArray logs = root.optJSONArray("logs");
        JSONObject settings = root.optJSONObject("settings");

        SQLiteDatabase db = getWritableDatabase();
        int importedCount = 0;

        db.beginTransaction();
        try {
            if (settings != null) {
                JSONArray names = settings.names();
                if (names != null) {
                    for (int i = 0; i < names.length(); i++) {
                        String k = names.getString(i);
                        if ("unsynced_count".equals(k) || "total_records".equals(k)) continue;
                        ContentValues scv = new ContentValues();
                        scv.put("setting_key", k);
                        scv.put("setting_value", settings.optString(k, ""));
                        db.insertWithOnConflict(TABLE_SETTINGS, null, scv, SQLiteDatabase.CONFLICT_REPLACE);
                    }
                }
            }

            if (replaceExisting) {
                db.delete(TABLE_LOGS, null, null);
            }

            if (logs != null) {
                for (int i = 0; i < logs.length(); i++) {
                    JSONObject item = logs.getJSONObject(i);
                    String logType = normalizeType(item.optString("logType", "WATER"));
                    int amountMl = Math.max(1, item.optInt("amountMl", 100));
                    long loggedAt = item.optLong("loggedAt", System.currentTimeMillis());
                    String dateKey = item.optString("dateKey", "");
                    String timeLabel = item.optString("timeLabel", "12:00");
                    String subType = item.optString("subType", "");
                    String note = item.optString("note", "");

                    if (dateKey.isEmpty()) continue;

                    ContentValues cv = new ContentValues();
                    cv.put("log_type", logType);
                    cv.put("amount_ml", amountMl);
                    cv.put("logged_at", loggedAt);
                    cv.put("date_key", dateKey);
                    cv.put("time_label", timeLabel);
                    cv.put("sub_type", subType);
                    cv.put("note", note);
                    cv.put("synced_to_cloud", 0);
                    cv.put("updated_at", System.currentTimeMillis());
                    db.insert(TABLE_LOGS, null, cv);
                    importedCount++;
                }
            }

            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        recordBackupEvent("RESTORE", "LOCAL_JSON", importedCount, "SUCCESS");
        return importedCount;
    }
}
