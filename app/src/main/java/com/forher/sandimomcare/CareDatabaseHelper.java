package com.forher.sandimomcare;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;

public class CareDatabaseHelper extends SQLiteOpenHelper {

    public static final String DATABASE_NAME = "sandi_mom_care.db";
    public static final int DATABASE_VERSION = 4;

    public static final String TABLE_LOGS = "fluid_logs";
    public static final String TABLE_SETTINGS = "app_settings";
    public static final String TABLE_BACKUPS = "backup_history";
    public static final String TABLE_REMINDERS = "care_reminders";
    public static final String TABLE_TIMERS = "care_timers";
    public static final String TABLE_DOCTOR_NOTES = "doctor_notes";

    public CareDatabaseHelper(Context context) {
        super(context, DATABASE_NAME, null, DATABASE_VERSION);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_LOGS + " (" +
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

        db.execSQL("CREATE INDEX IF NOT EXISTS idx_logs_date_key ON " + TABLE_LOGS + "(date_key)");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_logs_logged_at ON " + TABLE_LOGS + "(logged_at)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_SETTINGS + " (" +
            "setting_key TEXT PRIMARY KEY, " +
            "setting_value TEXT NOT NULL" +
            ")"
        );

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_BACKUPS + " (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "backup_type TEXT NOT NULL, " +
            "provider TEXT NOT NULL, " +
            "record_count INTEGER NOT NULL, " +
            "status TEXT NOT NULL, " +
            "created_at INTEGER NOT NULL" +
            ")"
        );

        createReminderAndTimerTables(db);
        createDoctorNotesTable(db);
        seedDefaultSettings(db);
    }

    private void createReminderAndTimerTables(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_REMINDERS + " (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "title TEXT NOT NULL, " +
            "category TEXT NOT NULL DEFAULT 'WATER', " +
            "schedule_type TEXT NOT NULL DEFAULT 'DAILY', " +
            "hour_of_day INTEGER NOT NULL DEFAULT 8, " +
            "minute_of_hour INTEGER NOT NULL DEFAULT 0, " +
            "interval_minutes INTEGER NOT NULL DEFAULT 120, " +
            "enabled INTEGER NOT NULL DEFAULT 1, " +
            "next_trigger_at INTEGER NOT NULL DEFAULT 0, " +
            "created_at INTEGER NOT NULL" +
            ")"
        );

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_TIMERS + " (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "label TEXT NOT NULL, " +
            "duration_seconds INTEGER NOT NULL, " +
            "target_at INTEGER NOT NULL, " +
            "status TEXT NOT NULL DEFAULT 'RUNNING', " +
            "created_at INTEGER NOT NULL" +
            ")"
        );
    }

    private void createDoctorNotesTable(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_DOCTOR_NOTES + " (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "title TEXT NOT NULL DEFAULT '', " +
            "note_text TEXT NOT NULL, " +
            "ref_date TEXT NOT NULL, " +
            "ref_time TEXT NOT NULL DEFAULT '', " +
            "is_pinned INTEGER NOT NULL DEFAULT 0, " +
            "created_at INTEGER NOT NULL, " +
            "updated_at INTEGER NOT NULL" +
            ")"
        );
    }

    private void seedDefaultSettings(SQLiteDatabase db) {
        insertDefaultSetting(db, "girl_name", "Sandi");
        insertDefaultSetting(db, "mom_name", "Mom");
        insertDefaultSetting(db, "partner_signature", "Forever Yours 💖");
        insertDefaultSetting(db, "max_water_limit_ml", "1500");
        insertDefaultSetting(db, "theme_style", "sakura_rose");
        insertDefaultSetting(db, "dark_mode", "false");
        insertDefaultSetting(db, "beeper_enabled", "true");
        insertDefaultSetting(db, "custom_love_note",
            "Chooty Manika, watching how gently and patiently you care for Mom fills my heart with pride. Even on tiring days, remember you are my strongest good girl, my baby, my some, my cute bunny—and I love you endlessly! 💖");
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
        if (oldVersion < 2) {
            createReminderAndTimerTables(db);
            insertDefaultSetting(db, "dark_mode", "false");
        }
        if (oldVersion < 3) {
            createReminderAndTimerTables(db);
            insertDefaultSetting(db, "beeper_enabled", "true");
        }
        if (oldVersion < 4) {
            createDoctorNotesTable(db);
        }
    }

    // =========================================================================
    // FLUID LOGS CRUD
    // =========================================================================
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

    // =========================================================================
    // REMINDERS & TIMERS CRUD (WITH EXACT "STARTING FROM TIME" INTERVAL SUPPORT)
    // =========================================================================
    public static long computeNextReminderTrigger(String scheduleType, int hourOfDay, int minuteOfHour, int intervalMinutes) {
        long now = System.currentTimeMillis();
        int safeHour = Math.max(0, Math.min(23, hourOfDay));
        int safeMin = Math.max(0, Math.min(59, minuteOfHour));

        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(now);
        cal.set(Calendar.HOUR_OF_DAY, safeHour);
        cal.set(Calendar.MINUTE, safeMin);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long anchorToday = cal.getTimeInMillis();

        if ("INTERVAL".equalsIgnoreCase(scheduleType)) {
            long intervalMs = Math.max(5, intervalMinutes) * 60L * 1000L;
            // If today's "Starting From Time" is still in the future, start right at that time!
            if (anchorToday > now + 2000L) {
                return anchorToday;
            }
            // Otherwise step forward in exact multiples of intervalMs from today's Starting From Time
            long elapsed = (now + 2000L) - anchorToday;
            long steps = (elapsed / intervalMs) + 1L;
            return anchorToday + (steps * intervalMs);
        }

        if (anchorToday <= now + 2000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
            return cal.getTimeInMillis();
        }
        return anchorToday;
    }

    public synchronized long addReminder(
            String title,
            String category,
            String scheduleType,
            int hourOfDay,
            int minuteOfHour,
            int intervalMinutes
    ) {
        SQLiteDatabase db = getWritableDatabase();
        String safeType = "INTERVAL".equalsIgnoreCase(scheduleType) ? "INTERVAL" : "DAILY";
        int safeHour = Math.max(0, Math.min(23, hourOfDay));
        int safeMin = Math.max(0, Math.min(59, minuteOfHour));
        int safeInterval = Math.max(5, intervalMinutes);
        long nextTrigger = computeNextReminderTrigger(safeType, safeHour, safeMin, safeInterval);

        ContentValues cv = new ContentValues();
        cv.put("title", (title != null && !title.trim().isEmpty()) ? title.trim() : "Check Mom's Care");
        cv.put("category", category != null ? category.trim().toUpperCase() : "WATER");
        cv.put("schedule_type", safeType);
        cv.put("hour_of_day", safeHour);
        cv.put("minute_of_hour", safeMin);
        cv.put("interval_minutes", safeInterval);
        cv.put("enabled", 1);
        cv.put("next_trigger_at", nextTrigger);
        cv.put("created_at", System.currentTimeMillis());
        return db.insert(TABLE_REMINDERS, null, cv);
    }

    public synchronized long updateReminder(
            long id,
            String title,
            String category,
            String scheduleType,
            int hourOfDay,
            int minuteOfHour,
            int intervalMinutes
    ) {
        SQLiteDatabase db = getWritableDatabase();
        String safeType = "INTERVAL".equalsIgnoreCase(scheduleType) ? "INTERVAL" : "DAILY";
        int safeHour = Math.max(0, Math.min(23, hourOfDay));
        int safeMin = Math.max(0, Math.min(59, minuteOfHour));
        int safeInterval = Math.max(5, intervalMinutes);
        long nextTrigger = computeNextReminderTrigger(safeType, safeHour, safeMin, safeInterval);

        ContentValues cv = new ContentValues();
        cv.put("title", (title != null && !title.trim().isEmpty()) ? title.trim() : "Check Mom's Care");
        cv.put("category", category != null ? category.trim().toUpperCase() : "WATER");
        cv.put("schedule_type", safeType);
        cv.put("hour_of_day", safeHour);
        cv.put("minute_of_hour", safeMin);
        cv.put("interval_minutes", safeInterval);
        cv.put("enabled", 1);
        cv.put("next_trigger_at", nextTrigger);
        int rows = db.update(TABLE_REMINDERS, cv, "id = ?", new String[]{String.valueOf(id)});
        return rows > 0 ? nextTrigger : 0L;
    }

    public synchronized long toggleReminder(long id, boolean enabled) {
        SQLiteDatabase db = getWritableDatabase();
        JSONObject existing = getReminderByIdJson(id);
        if (existing == null) return 0;

        long nextTrigger = 0;
        if (enabled) {
            nextTrigger = computeNextReminderTrigger(
                existing.optString("scheduleType", "DAILY"),
                existing.optInt("hourOfDay", 8),
                existing.optInt("minuteOfHour", 0),
                existing.optInt("intervalMinutes", 120)
            );
        }
        ContentValues cv = new ContentValues();
        cv.put("enabled", enabled ? 1 : 0);
        cv.put("next_trigger_at", nextTrigger);
        db.update(TABLE_REMINDERS, cv, "id = ?", new String[]{String.valueOf(id)});
        return nextTrigger;
    }

    public synchronized void updateReminderNextTrigger(long id, long nextTriggerAt) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("next_trigger_at", nextTriggerAt);
        db.update(TABLE_REMINDERS, cv, "id = ?", new String[]{String.valueOf(id)});
    }

    public synchronized boolean deleteReminder(long id) {
        SQLiteDatabase db = getWritableDatabase();
        return db.delete(TABLE_REMINDERS, "id = ?", new String[]{String.valueOf(id)}) > 0;
    }

    public synchronized JSONObject getReminderByIdJson(long id) {
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.query(
            TABLE_REMINDERS,
            new String[]{"id", "title", "category", "schedule_type", "hour_of_day", "minute_of_hour", "interval_minutes", "enabled", "next_trigger_at"},
            "id = ?",
            new String[]{String.valueOf(id)},
            null, null, null
        );
        try {
            if (c.moveToFirst()) {
                return cursorToReminderJson(c);
            }
        } catch (JSONException ignored) {
        } finally {
            c.close();
        }
        return null;
    }

    public synchronized JSONArray getAllRemindersJson() throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        JSONArray arr = new JSONArray();
        Cursor c = db.query(
            TABLE_REMINDERS,
            new String[]{"id", "title", "category", "schedule_type", "hour_of_day", "minute_of_hour", "interval_minutes", "enabled", "next_trigger_at"},
            null, null, null, null,
            "enabled DESC, hour_of_day ASC, minute_of_hour ASC, id DESC"
        );
        try {
            while (c.moveToNext()) {
                arr.put(cursorToReminderJson(c));
            }
        } finally {
            c.close();
        }
        return arr;
    }

    private JSONObject cursorToReminderJson(Cursor c) throws JSONException {
        JSONObject o = new JSONObject();
        o.put("id", c.getLong(0));
        o.put("title", c.getString(1));
        o.put("category", c.getString(2));
        o.put("scheduleType", c.getString(3));
        o.put("hourOfDay", c.getInt(4));
        o.put("minuteOfHour", c.getInt(5));
        o.put("intervalMinutes", c.getInt(6));
        o.put("enabled", c.getInt(7) == 1);
        o.put("nextTriggerAt", c.getLong(8));
        return o;
    }

    public synchronized long startCountdownTimer(String label, int durationSeconds) {
        SQLiteDatabase db = getWritableDatabase();
        int safeSecs = Math.max(10, durationSeconds);
        long now = System.currentTimeMillis();
        long targetAt = now + (safeSecs * 1000L);

        ContentValues cv = new ContentValues();
        cv.put("label", (label != null && !label.trim().isEmpty()) ? label.trim() : "Mom Care Timer");
        cv.put("duration_seconds", safeSecs);
        cv.put("target_at", targetAt);
        cv.put("status", "RUNNING");
        cv.put("created_at", now);
        return db.insert(TABLE_TIMERS, null, cv);
    }

    public synchronized JSONObject getTimerByIdJson(long id) {
        SQLiteDatabase db = getReadableDatabase();
        Cursor c = db.query(
            TABLE_TIMERS,
            new String[]{"id", "label", "duration_seconds", "target_at", "status"},
            "id = ?",
            new String[]{String.valueOf(id)},
            null, null, null
        );
        try {
            if (c.moveToFirst()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("label", c.getString(1));
                o.put("durationSeconds", c.getInt(2));
                o.put("targetAt", c.getLong(3));
                o.put("status", c.getString(4));
                return o;
            }
        } catch (JSONException ignored) {
        } finally {
            c.close();
        }
        return null;
    }

    public synchronized void updateTimerStatus(long id, String status) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("status", status);
        db.update(TABLE_TIMERS, cv, "id = ?", new String[]{String.valueOf(id)});
    }

    public synchronized boolean deleteTimer(long id) {
        SQLiteDatabase db = getWritableDatabase();
        return db.delete(TABLE_TIMERS, "id = ?", new String[]{String.valueOf(id)}) > 0;
    }

    public synchronized JSONArray getActiveAndRecentTimersJson() throws JSONException {
        SQLiteDatabase db = getWritableDatabase();
        long now = System.currentTimeMillis();

        // Auto-mark expired RUNNING timers as COMPLETED in DB
        ContentValues expiredCv = new ContentValues();
        expiredCv.put("status", "COMPLETED");
        db.update(TABLE_TIMERS, expiredCv, "status = 'RUNNING' AND target_at <= ?", new String[]{String.valueOf(now)});

        JSONArray arr = new JSONArray();
        Cursor c = db.query(
            TABLE_TIMERS,
            new String[]{"id", "label", "duration_seconds", "target_at", "status"},
            "status = 'RUNNING'",
            null, null, null,
            "target_at ASC"
        );
        try {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("label", c.getString(1));
                o.put("durationSeconds", c.getInt(2));
                o.put("targetAt", c.getLong(3));
                o.put("status", c.getString(4));
                arr.put(o);
            }
        } finally {
            c.close();
        }
        return arr;
    }

    // =========================================================================
    // SETTINGS & DASHBOARD SUMMARIES
    // =========================================================================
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

    // =========================================================================
    // DOCTOR'S NOTES (GLOBAL — NOT BOUND TO DATE, DATE STORED AS REFERENCE)
    // =========================================================================
    public synchronized long addDoctorNote(String title, String noteText, String refDate, String refTime, boolean isPinned) {
        if (noteText == null || noteText.trim().isEmpty()) return -1L;
        SQLiteDatabase db = getWritableDatabase();
        long now = System.currentTimeMillis();
        ContentValues cv = new ContentValues();
        cv.put("title", title != null ? title.trim() : "");
        cv.put("note_text", noteText.trim());
        cv.put("ref_date", refDate != null ? refDate.trim() : "");
        cv.put("ref_time", refTime != null ? refTime.trim() : "");
        cv.put("is_pinned", isPinned ? 1 : 0);
        cv.put("created_at", now);
        cv.put("updated_at", now);
        return db.insert(TABLE_DOCTOR_NOTES, null, cv);
    }

    public synchronized boolean updateDoctorNote(long id, String title, String noteText, String refDate, String refTime, boolean isPinned) {
        if (noteText == null || noteText.trim().isEmpty()) return false;
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("title", title != null ? title.trim() : "");
        cv.put("note_text", noteText.trim());
        cv.put("ref_date", refDate != null ? refDate.trim() : "");
        cv.put("ref_time", refTime != null ? refTime.trim() : "");
        cv.put("is_pinned", isPinned ? 1 : 0);
        cv.put("updated_at", System.currentTimeMillis());
        return db.update(TABLE_DOCTOR_NOTES, cv, "id = ?", new String[]{String.valueOf(id)}) > 0;
    }

    public synchronized boolean togglePinDoctorNote(long id, boolean isPinned) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("is_pinned", isPinned ? 1 : 0);
        cv.put("updated_at", System.currentTimeMillis());
        return db.update(TABLE_DOCTOR_NOTES, cv, "id = ?", new String[]{String.valueOf(id)}) > 0;
    }

    public synchronized boolean deleteDoctorNote(long id) {
        SQLiteDatabase db = getWritableDatabase();
        return db.delete(TABLE_DOCTOR_NOTES, "id = ?", new String[]{String.valueOf(id)}) > 0;
    }

    public synchronized JSONArray getAllDoctorNotesJson() throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        JSONArray arr = new JSONArray();
        Cursor c = db.query(
            TABLE_DOCTOR_NOTES,
            new String[]{"id", "title", "note_text", "ref_date", "ref_time", "is_pinned", "created_at", "updated_at"},
            null, null, null, null,
            "is_pinned DESC, updated_at DESC, id DESC"
        );
        try {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("title", c.getString(1));
                o.put("noteText", c.getString(2));
                o.put("refDate", c.getString(3));
                o.put("refTime", c.getString(4));
                o.put("isPinned", c.getInt(5) == 1);
                o.put("createdAt", c.getLong(6));
                o.put("updatedAt", c.getLong(7));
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
        root.put("reminders", getAllRemindersJson());
        root.put("doctorNotes", getAllDoctorNotesJson());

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

            JSONArray docNotes = root.optJSONArray("doctorNotes");
            if (docNotes != null) {
                if (replaceExisting) {
                    db.delete(TABLE_DOCTOR_NOTES, null, null);
                }
                for (int j = 0; j < docNotes.length(); j++) {
                    JSONObject dn = docNotes.getJSONObject(j);
                    String nText = dn.optString("noteText", "").trim();
                    if (nText.isEmpty()) continue;
                    ContentValues dcv = new ContentValues();
                    dcv.put("title", dn.optString("title", ""));
                    dcv.put("note_text", nText);
                    dcv.put("ref_date", dn.optString("refDate", ""));
                    dcv.put("ref_time", dn.optString("refTime", ""));
                    dcv.put("is_pinned", dn.optBoolean("isPinned", false) ? 1 : 0);
                    dcv.put("created_at", dn.optLong("createdAt", System.currentTimeMillis()));
                    dcv.put("updated_at", dn.optLong("updatedAt", System.currentTimeMillis()));
                    db.insert(TABLE_DOCTOR_NOTES, null, dcv);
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
