# AnoYun mobile app: plan

Written 2026-12-23. Revised the same day: **keep Dexie for now**, SQLite only if it's needed later.
**Status:** phase 1 is built on this computer. The first GitHub build and the phone checks are still to do.

## Decisions

| Topic | Decision |
|---|---|
| Mobile framework | Capacitor 9 |
| Database | Dexie, as it is today |
| Photos and voice notes | Stay inside the database, as they are today |
| Reminders | Local notifications (no server, work offline) |
| Platform | Android 8 or newer first. iPhone later (needs a Mac) |
| Building the APK | GitHub Actions, because Android Studio needs more RAM than this PC has |
| Branch | `mobile-app`. `main` is not affected |
| App ID | `com.anoyun.app` |

## One codebase for the website and the app

With Dexie kept, the same code can run in both places. Phone-only features sit behind one check
(`Capacitor.isNativePlatform()`), so the website keeps its current behavior.
The branch can be merged into `main` later, after checking that the website still works the same.

The two don't share notes. Data moves from one to the other with a backup file.

## What changes

### Stays the same
Screens, design, animations, page routes, all 55 files that use the database, the 16 tables, photos and audio,
AI, Ask, check-in rules, and the locked facts' encryption.

### Gets a phone version (the website keeps the current one)
| Feature | File | In the mobile app |
|---|---|---|
| Backup | `src/lib/backup.ts` | Save to a phone folder and share, plus automatic backups |
| Parking alert | `src/pages/Parking.tsx` | Scheduled notification, works with the app closed |
| Dictate | `src/lib/speech.ts` | Native speech recognition plugin |
| Read aloud | `src/lib/speak.ts`, `ReadAloudSetting.tsx` | Native text-to-speech plugin |
| Calendar file | `src/lib/ics.ts` | Native share |
| Save photo | `PhotoViewer.tsx` | Native share |

### Turned off in the mobile app only
- The service worker and the "Update available" banner (`vite.config.ts`, `Layout.tsx`). The files are already inside the app
- The Install section in Settings

### Added
- `android/`, `capacitor.config.ts`, `.github/workflows/android.yml`
- `src/lib/reminders.ts` (notifications) and a small file for "are we in the mobile app?"

## The risk of keeping Dexie

Dexie saves in the WebView's storage. Capacitor's docs warn that the phone can clear it when space runs low, unless
Android marks it as protected. The app already asks for that protection when it opens (`requestPersistence`).

- Phase 1 checks on a real phone whether Android says yes
- Phase 2 adds automatic backups before any real notes go in
- Uninstalling the app or tapping "Clear data" deletes the notes. SQLite would have the same problem, so backups matter either way

### Move to SQLite later if
- Android refuses the protection in phase 1
- An iPhone version is planned (Capacitor's docs list no such protection there)
- The whole database must be encrypted
- The app gets slow with many notes

It would be a large change: 55 files, 67 self-refreshing queries, 17 multi-step saves, and moving photos and audio
into files. New code should keep using `src/db.ts` the way it does now, so this stays possible.

## Phases

Each phase ends with something to check. Don't start the next one until the check passes.
**Do not put real notes in the mobile app before the end of phase 2.**

### Phase 1: Android app that opens (small)
The test page is in Settings > App test, only in the mobile app. The signing key is in `signing/`, which git ignores.

- Add Capacitor, the Android project, app icon and splash screen
- Turn off the service worker, update banner and Install section in the mobile build
- Create one permanent signing key. Keep a safe copy, store it in GitHub secrets, and never commit it
- GitHub Actions workflow that builds a signed APK
- A temporary test page: schedule a notification, and show whether storage is protected

**Done when:** the APK installs, animations feel smooth, voice recording and photos work, notes are still there after a
phone restart, storage shows as protected, the test notification arrives with the app closed and airplane mode on, and
a second APK installs over the first without losing notes.

### Phase 2: Backups and moving your data (medium)
- Save the backup to a phone folder that survives uninstalling, and Share to send a copy to Google Drive
- Automatic backup, keeping the last few and never replacing the only good one
- Restore a backup made by the website. The file format stays the same, so both can read it
- Large backups with many photos and recordings are written in parts, so the app doesn't run out of memory

**Done when:** a real backup from the website restores with matching counts for notes, photos, audio, tasks, events
and debts, and a backup still restores after uninstalling and reinstalling. **Now it's safe for real notes.**

### Phase 3: Reminders (medium)
- Tasks and events with a time, the daily check-in, parking (10 minutes before), debts with a due date
- Settings: on/off for each type, the daily time, how early to remind
- Update or cancel the reminder on edit, done, move, delete, Undo and restore
- Tapping a notification opens that task or event
- Ask for permission only when the first reminder is set, and explain it when it's refused
- After an offline voice note: "No reminder set yet. Add a time?"

**Done when:** reminders arrive offline, with the app closed and after a phone restart, and none arrive for finished or
deleted items.

### Phase 4: Phone features (medium)
- Dictate and Read aloud, tested in Filipino and English
- Share photos and calendar files
- Back button: close the open sheet or photo first, keep the "Save changes?" question, then go back, then exit
- Camera, location and microphone permissions, the status bar, notch and keyboard
- Long-press icon shortcuts (Voice note, Quick note, Where, Ask, Checks)

**Done when:** everything the website can do also works in the app.

### Phase 5: Finish and daily use (medium)
- Speed on long lists, app start time, battery use
- Update the Help, Privacy and Terms pages, which describe a browser app
- Check that the website still works the same, then decide whether to merge into `main`
- Use it daily and fix what comes up

**Done when:** you've used it as your only AnoYun for two weeks without losing anything.

### Phase 6: Play Store (optional)
- Developer account (one-time $25), store page, privacy policy link, data safety form
- New personal accounts need 12 testers for 14 days
- Decide what other users do about the Gemini key, since each person has to enter their own today

## Not included
SQLite, iPhone, syncing between devices, accounts, and push notifications from a server.
