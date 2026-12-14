# 💖 Sandi's Care — Patient Fluid Input & Urine Output Companion

> **Official Trade Stamp:** ✨ *Designed by **Denuka Jayasundara** (AKA **Yours, Samare**)* 💖  
> Crafted as a personalized caregiving gift for **Sandi** to lovingly monitor and manage her Mom's daily water consumption and urine output.

---

## 🌸 Overview

**Sandi's Care** is an offline-first Android mobile application built with **Java**, **Android SQLite (`SQLiteOpenHelper`)**, **Exact `AlarmManager` Push Notifications**, and a custom hardware-accelerated **Light & Dark Girly UI**. It makes daily fluid balance tracking effortless, medically informative, and emotionally encouraging.

---

## ✨ Key Features

- **🎬 Native + Animated Splash Screen:** Zero-flash native Android launch screen transitioning into a smooth animated crystal-heart loader stamped with *Designed by Denuka Jayasundara (AKA Yours, Samare)*.
- **🥺 Time-Aware *"I miss u Pupuu!"* Welcome Card:** Every time the app opens, greets her with **Good Morning / Good Afternoon / Good Evening** based on local time, an **"I missed u too Manika"** close button, and a playful **"I don't care"** button that runs away across the screen and cannot be pressed.
- **💧 Maximum Daily Water Limit & Overflow Gauge:**
  - Configurable daily water consumption limit (`ml`) with an animated **Crystal Liquid Vessel** and **Dual-Segment Progress Meter**.
  - **Exceedable with Visual Alert:** Never blocks logging above the limit—clearly highlights overflow (`⚠️ EXCEEDED` badge, striped coral overflow bar, and exact `+ml` over limit).
- **🌼 Fast Water Input & Urine Output Logging:**
  - One-tap `ml` presets (`50 ml` – `500 ml`), `-25 / +25 ml` steppers, slider, custom `ml` entry, drink types, clinical urine shade tags, and care notes.
  - **Smart Log Time:** Defaults automatically to the **current live time**, with one-tap offsets (`15m ago`, `30m ago`, `1h ago`) and full custom **Time & Date** editing.
- **📊 Graphical Daily & Weekly Analytics:**
  - **Cumulative Water vs. Max Limit Curve** (highlighting any exceeded zone).
  - **Time-of-Day Grouped Bar Chart** (`Early`, `Morning`, `Midday`, `Afternoon`, `Evening`, `Night`) comparing Water Input vs. Urine Output.
  - **7-Day Care Trend Chart**, full recorded-days history, and one-tap **Share Daily Report** for doctors or family.
- **🔔 Push Notification Reminders, Dismissible Beepers & Countdown Timers:**
  - Real Android heads-up push notifications (`IMPORTANCE_HIGH`) with an audible repeating **Notification Beeper + Vibration** that can be silenced anytime via the **`🔇 Dismiss Beeper`** action button on the notification, swiping the notification away, or tapping **`🔇 Dismiss`** on the in-app alert bar.
  - Quick countdown timers (`15m`, `30m`, `45m`, `1h`, `2h`, or custom minutes) + repeating **Daily** or **Interval** reminders (including **Every 2 Hours with a customizable *"Starting From Time"*** and full schedule editing).
- **🩺 Rotating Medical & Caregiver Tips:** Practical fluid-balance, pacing, hidden-fluid, and urine-shade tips rotating cleanly across tabs.
- **☀️ Light Mode & 🌙 Velvet Dark Mode:** Instant header toggle syncing both the UI and native Android status/navigation bars (with zero notification bar overlap on Android 7–15+), paired with *Sakura*, *Berry*, and *Lavender* accents.
- **🛡️ Secure Offline SQLite + Cloud Backup Architecture:**
  - Local `sandi_mom_care.db` SQLite database with instant **JSON File Backup & Restore** (to device storage or Google Drive) and a modular `CloudBackupManager` pre-wired for future cloud auto-sync.
  - Hardened Android configuration (`usesCleartextTraffic="false"`, `allowBackup="false"`, CSP-locked local asset WebView, parameterized SQLite queries).

---

## 🗂️ Project Structure

```text
├── app/
│   ├── build.gradle
│   └── src/main/
│       ├── AndroidManifest.xml
│       ├── assets/
│       │   ├── index.html          # App views, splash, modals & CSP policy
│       │   ├── styles.css          # Cute Light & Velvet Dark responsive themes
│       │   └── app.js              # Charts, runaway button, timers & SQLite bridge client
│       ├── java/com/forher/sandimomcare/
│       │   ├── MainActivity.java              # Edge-to-edge insets, native splash & hardened WebView
│       │   ├── CareDatabaseHelper.java        # SQLite schema (logs, settings, reminders, timers, backups)
│       │   ├── CareJsBridge.java              # @JavascriptInterface bridge
│       │   ├── CareNotificationScheduler.java # Exact AlarmManager & NotificationChannel engine
│       │   ├── ReminderAlarmReceiver.java     # Background push notification broadcast receiver
│       │   ├── BootCompletedReceiver.java     # Re-schedules active reminders after device reboot
│       │   └── CloudBackupManager.java        # Modular cloud sync connector layer
│       └── res/
│           ├── drawable/ic_launcher.xml
│           └── values/ (strings.xml, styles.xml)
├── build_apk.ps1                   # Fast, standalone Android SDK APK build + align + sign script
├── build.gradle
├── settings.gradle
└── .gitignore
```

---

## 🚀 Building the APK

### Option 1: Fast CLI Build (PowerShell on Windows)
Requires JDK 21 and Android SDK (`platforms;android-35` and `build-tools;35.0.0`):

```powershell
powershell -ExecutionPolicy Bypass -File .\build_apk.ps1
```

Outputs a zipaligned, v2/v3-signed installable APK at:
- `.\Sandi_Mom_Care.apk`
- `.\app\build\outputs\apk\release\Sandi_Mom_Care.apk`

### Option 2: Android Studio
1. Open **Android Studio** and select **Open** → choose this project folder.
2. Let Gradle sync (`local.properties` points to your local Android SDK).
3. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

---

## 💝 Credits

**Designed by Denuka Jayasundara (AKA Yours, Samare)**  
*All rights reserved • Made with love.*
