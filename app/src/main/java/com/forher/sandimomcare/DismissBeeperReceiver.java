package com.forher.sandimomcare;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Invoked when Sandi taps "🔇 Dismiss Beeper" on a push notification or swipes the notification away.
 */
public class DismissBeeperReceiver extends BroadcastReceiver {

    public static final String EXTRA_NOTIF_ID = "extra_notif_id";

    @Override
    public void onReceive(Context context, Intent intent) {
        int notifId = intent != null ? intent.getIntExtra(EXTRA_NOTIF_ID, -1) : -1;
        CareBeeperManager.stopBeeper(context, true);
        if (notifId > 0 && context != null) {
            try {
                NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.cancel(notifId);
                }
            } catch (Exception ignored) {
            }
        }
    }
}
