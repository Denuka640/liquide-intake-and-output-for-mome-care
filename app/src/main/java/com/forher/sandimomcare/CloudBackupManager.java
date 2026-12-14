package com.forher.sandimomcare;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Modular Cloud Backup Abstraction Layer.
 * Ready for future plug-in of Google Drive REST API, Firebase Firestore/Storage, or Supabase Cloud Sync
 * without modifying SQLite schema or UI code.
 */
public class CloudBackupManager {

    public interface CloudProviderConnector {
        String getProviderId();
        String getDisplayName();
        boolean isConnected();
        boolean pushSnapshot(String payloadJson) throws Exception;
        String pullLatestSnapshot() throws Exception;
    }

    private final CareDatabaseHelper dbHelper;
    private CloudProviderConnector activeConnector;

    public CloudBackupManager(CareDatabaseHelper dbHelper) {
        this.dbHelper = dbHelper;
        this.activeConnector = null; // Ready for future Cloud connector registration
    }

    public void registerCloudConnector(CloudProviderConnector connector) {
        this.activeConnector = connector;
    }

    public JSONObject getCloudStatusJson() throws JSONException {
        JSONObject status = new JSONObject();
        boolean connected = activeConnector != null && activeConnector.isConnected();
        status.put("cloudConnected", connected);
        status.put("selectedProvider", dbHelper.getSetting("cloud_provider", "google_drive_pending"));
        status.put("autoSyncEnabled", "true".equalsIgnoreCase(dbHelper.getSetting("cloud_auto_sync", "false")));
        status.put("unsyncedRecords", dbHelper.getUnsyncedCount());
        status.put("totalRecords", dbHelper.getTotalLogCount());
        status.put("lastLocalBackup", dbHelper.getSetting("last_local_backup", ""));
        status.put("lastCloudBackup", dbHelper.getSetting("last_cloud_backup", ""));
        status.put("architectureReady", true);
        status.put("history", dbHelper.getBackupHistoryJson());
        return status;
    }

    public JSONObject triggerCloudSyncAttempt() throws JSONException {
        JSONObject res = new JSONObject();
        if (activeConnector == null || !activeConnector.isConnected()) {
            res.put("ok", false);
            res.put("pendingSetup", true);
            res.put("message", "Cloud sync slot is pre-wired and ready for our next update! You can save a backup file to your phone or Google Drive folder right now using Instant Backup below.");
            return res;
        }
        try {
            String payload = dbHelper.exportFullDatabaseJson();
            boolean pushed = activeConnector.pushSnapshot(payload);
            if (pushed) {
                String ts = String.valueOf(System.currentTimeMillis());
                dbHelper.setSetting("last_cloud_backup", ts);
                dbHelper.recordBackupEvent("CLOUD_SYNC", activeConnector.getProviderId(), dbHelper.getTotalLogCount(), "SUCCESS");
                res.put("ok", true);
                res.put("message", "Backed up safely to " + activeConnector.getDisplayName() + "!");
            } else {
                res.put("ok", false);
                res.put("message", "Cloud provider returned busy status. Local SQLite data is completely safe.");
            }
        } catch (Exception e) {
            res.put("ok", false);
            res.put("message", "Cloud sync error: " + e.getMessage());
        }
        return res;
    }
}
