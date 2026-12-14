package com.forher.sandimomcare;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootCompletedReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            CareDatabaseHelper dbHelper = new CareDatabaseHelper(context);
            try {
                CareNotificationScheduler.rescheduleAllFromDatabase(context, dbHelper);
            } finally {
                dbHelper.close();
            }
        }
    }
}
