# AnoYun mobile app: plan

Written 2026-12-23. Revised the same day: **mobile app only, with SQLite**. Dexie is removed completely in phase 2.
**Status:** phase 1 is on the phone and its reminders work. Its last phone checks are still to do. SQLite passed its phone test. Phase 2A (notes in SQLite) is on the phone and notes survive closing the app. Phase 2B (photos and recordings as files) works on the phone, also with the real camera, microphone and AI. Phase 2C (backups) works, and the website notes are in AnoYun Dev with matching counts. Phase 2D (Dexie and the website parts removed) is done in code and checked in AnoYun Dev. Still to do: check the normal app's new APK, restore the notes there, and restore once after uninstalling. Phase 3 (reminders) works in AnoYun Dev. A reminder set before a real phone restart came on time on build 9, with the app closed. Its last check is still to do: a reminder missed while the phone was off. Phase 4 (phone features) is done: the user tested the Back button, Dictate, Read aloud, icon shortcuts, sharing and the Offline label on build 9. Final test on 2026-12-23: every page, add/edit/delete/undo, backup and restore, Delete all data (computer only), reminders, saving offline and closing the app all passed. It found one bug, now fixed: a double tap on Save stored a debt, item, person, fact or check button twice (`src/lib/once.ts`). The fixes need a new APK. Still to check by the user: a reminder missed while the phone was off, the notes and AI in the normal app, and a fresh install. Next is phase 5 or the download page.

## Decisions

| Topic | Decision |
|---|---|
| Mobile framework | Capacitor 9 |
| Where AnoYun runs | Mobile app only. After phase 2, the website becomes a download page |
| Database | SQLite (`@capacitor-community/sqlite` 9). Dexie is removed in phase 2 |
| Photos and voice notes | Files in the app's private folder. SQLite keeps their names |
| Reminders | Local notifications (no server, work offline) |
| Platform | Android 8 or newer first. iPhone later (needs a Mac) |
| Building the APK | GitHub Actions, because Android Studio needs more RAM than this PC has |
| Branch | `main` for everything, since 2026-12-24. Pushing it puts `website/` online |
| App ID | `com.anoyun.app` |

## What happened to the website

On 2026-12-24 the download page replaced it (see "Website: download page" below). The old code is still in Git, up to
`eb9274c`. Old notes stay in people's browsers, and the page's Old website notes link saves them to a file for the app.

## What changes

### Stays the same
How the screens look and behave, animations, page routes, the 16 tables and their fields, AI, Ask, check-in rules, the
locked facts' encryption, and the backup file format (so the app can read the website's backups).

### Replaced with a phone version
| Feature | File | New version |
|---|---|---|
| Database | `src/db.ts` | SQLite, behind the same commands the screens use now |
| Photos and recordings | `src/components/ui.tsx`, `PhotoViewer.tsx`, `AudioPlayer.tsx`, `ai.ts` and others | Read from files |
| Backup | `src/lib/backup.ts` | Save to a phone folder and share, plus automatic backups |
| Parking alert | `src/pages/Parking.tsx` | Scheduled notification, works with the app closed |
| Dictate | `src/lib/speech.ts` | Native speech recognition plugin |
| Read aloud | `src/lib/speak.ts`, `ReadAloudSetting.tsx` | Native text-to-speech plugin |
| Calendar file | `src/lib/ics.ts` | Removed in phase 3: real reminders took its place |
| Save photo | `PhotoViewer.tsx` | Native share |

### Removed in phase 2 (done)
- Dexie: `dexie`, `dexie-react-hooks` and `dexie-export-import`. Its answers are kept in `tests/dexie-answers.json`, and two files made by the website in `tests/files/`
- `src/lib/dbGuard.ts`, which only handled two browser tabs sharing one database (done in 2A). `DbNotice.tsx` stays: it now
  says when the notes can't be opened
- The service worker, the "Update available" banner, the Install section, and the separate website build
- Website-only files: `pwa-assets.config.ts`, the `pwa-*`, `maskable`, `apple-touch` and `favicon.ico` icons, and `vercel.json`. All still on `main`.
  `.vercelignore` stays, so the signing key can never be uploaded by mistake
- The "are we in the mobile app?" checks, since the answer is always yes

### Added
- `android/`, `capacitor.config.ts`, `.github/workflows/android.yml`
- `src/lib/reminders.ts` (notifications)

## Why SQLite

Dexie saves in the WebView's storage, which Android can clear when the phone is very low on space. Phase 1 showed that
Android never marks that storage as protected inside an app. SQLite is a normal file in the app's own private folder,
which Android doesn't clear to free up space.

**It doesn't replace backups.** Uninstalling the app, tapping "Clear data" or losing the phone still deletes the notes.

### What was checked (2026-12-23)
- 55 files use the database, with 67 self-refreshing queries (`useLiveQuery`) and 17 multi-step saves (`db.transaction`)
- They use a small set of Dexie's commands (about 30), so a layer with the same commands can stand in for Dexie. Most
  screens then don't need to be rewritten
- `@capacitor-community/sqlite` 9.0.0 supports Capacitor 9 and Android 8 or newer. It is not made by the Capacitor team

### Risks
| Risk | What we do about it |
|---|---|
| The new layer answers differently from Dexie | Run the same commands on both and compare the results, before any screen uses it. Dexie stays as a testing tool until 2D |
| Slower: every answer crosses from Android to the WebView, and many screens read whole tables | Rows are read from SQLite once and kept in memory. Every save still goes to SQLite. On the phone, 5,000 notes were read in 276 ms and saved in 1.2 s |
| Two saves at once mix together | One queue for all saves. A multi-step save is written completely or not at all |
| A note and its photo file get out of step | Write the file first, then the note. Clean up unused files when the app opens, so Undo still works |
| The plugin stops being updated | Only one file talks to it, so it can be replaced |

## Testing on the phone without a push

`npm run phone` shows the app in **AnoYun Dev**, a separate app with its own notes, over a USB cable. Changes to the
screens appear by themselves. GitHub builds its APK next to the normal one. Changes to the Android part (plugins,
`android/`, `capacitor.config.ts`) still need a push and an install, and so does the final check of each part, because
the normal app is built differently (shrunk).

## Phases

Each phase ends with something to check. Don't start the next one until the check passes.
**Do not put real notes in the mobile app before the end of phase 2.**

### Phase 1: Android app that opens (small)
The test page (Settings > App test) was removed on 2026-12-24. The signing key is in `signing/`, which git ignores.

- Add Capacitor, the Android project, app icon and splash screen
- Turn off the service worker, update banner and Install section in the mobile build
- Create one permanent signing key. Keep a safe copy, store it in GitHub secrets, and never commit it
- GitHub Actions workflow that builds a signed APK
- A temporary test page: schedule a notification, and show whether storage is protected

**Found on the phone:** storage is never protected, so phase 2 moves to SQLite. The plugin's exact timer came 2 minutes
late with every permission on. Android's alarm clock timer (`AlarmClockPlugin.java`) fixed it.

**Done when:** the APK installs, animations feel smooth, voice recording and photos work, notes are still there after a
phone restart, the test notification arrives with the app closed and airplane mode on, and
a second APK installs over the first without losing notes.

### Phase 2: SQLite, backups and moving your data (large)
Four parts. Each is tested before the next one starts.

**The test notes now in the app will not carry over.** The app starts empty after 2A,
and photos and recordings can't be saved until 2B, so 2A is tested with typed notes.

#### 2A: Notes in SQLite
- Add the plugin, and first check that it builds on GitHub and saves on the phone
- Create the 16 tables. Each row is its key and its full data as text (`src/lib/sqliteDisk.ts`)
- Read each table once, the first time it's needed, and keep it in memory. Searching happens there, so no search columns are needed
- Write the layer with the same commands as Dexie: read, search, save, multi-step saves, and self-refreshing screens
- Point the 40 files that import Dexie to the new layer
- In a browser on this computer there is no SQLite, so rows are kept in the browser's storage (`src/lib/browserDisk.ts`). For testing only
- Tests that run the same commands on Dexie and SQLite and compare the results: `npm test`
- A new table is made by itself when the app opens, and a new field needs no change to the database
- Not encrypted as a whole, the same as today. Locked facts stay encrypted with the PIN

**Done when:** the comparison tests pass, every screen works in the app, notes survive a restart and an app update, lists
stay fast with 5,000 notes.

#### 2B: Photos and recordings as files
- Save each one as a file. The note keeps its name, size and type
- Update the places that show, play, edit, compare or send them to the AI
- Delete unused files when the app opens, never right after a delete, so Undo works
- The file is always written before its note. If the app closes midway, the leftover file is removed 15 seconds after the next opening
- The files are in the app's private folder (`src/lib/files.ts`). Only this file talks to the file plugin
- Photos are made smaller in about 0.4 seconds instead of 3 or more, and Save waits for photos that aren't ready (`src/lib/usePhotos.ts`)

**Done when:** adding, viewing, editing, deleting and Undo work for photos and recordings, and nothing is lost if the app
is closed in the middle of a save.

#### 2C: Backups and moving your data
- Export: save to Documents/AnoYun, which survives uninstalling, or Share to Google Drive
- Import a backup made by the website, with our own reader instead of Dexie's. The app's backups use the same format
- Automatic backup once a week if something changed, keeping the last 3 and never replacing the only good one
- Large backups are written in parts, so the app doesn't run out of memory
- "Delete all data" also deletes the SQLite file and the photo files. Backups in Documents stay, and the screen says so
- A restore reads and checks the whole file first, then changes everything in one save. A bad file or a full phone changes nothing
- AnoYun Dev uses its own folder, Documents/AnoYun Dev
- After uninstalling, Android hides the old backups from the new install, so they are picked with the Restore button. The app can't list or remove them
- Android 8 to 10 need a storage permission for this, now in the manifest. Not tested: no such phone here
- Code: `backupFormat.ts` (the file), `backupPlan.ts` (saving, restoring, keeping 3), `backup.ts` (the phone's part). Tests: `tests/backup.test.ts`

**Done when:** a real backup from the website restores with matching counts for notes, photos, audio, tasks, events
and debts, and a backup still restores after uninstalling and reinstalling.

#### 2D: Remove Dexie and the website parts
- Before starting: your website notes are in the app with matching counts, and the backup file is kept somewhere safe
- Remove everything under "Removed in phase 2" above
- Keep the comparison tests' expected answers, so SQLite can still be checked without Dexie
- Update the README
- `npm run build` now builds the app (there is no separate website build), and GitHub runs `npm test` before it builds the APKs
- **Never run `vercel` from this branch:** it would put the app's screens where the website is

**Done when:** no code, package or built file mentions Dexie (except the reader for old backups), the app builds, and
everything from 2A to 2C still works. **Now it's safe for real notes.**

### Website: download page (small, after phase 2)
The website stops being the app and becomes one page that explains AnoYun and lets people download it.

- **What is Ano nga ba yun?** A short introduction, then what it does, with real screenshots and the promo video
- A Download button for Android, the version number, and steps for installing an APK from outside the Play Store
- Common questions: is it free, does it work offline, where are my notes, do I need a Gemini key. Links to Privacy and Terms
- The APK is published on GitHub Releases. The files under GitHub Actions need a login and disappear after 30 days
- Its own `website/` folder, with none of the app's code
- **A way to export old notes stays on the site.** Anyone who used the website still has notes in their browser, and
  replacing the page would leave them no way to get those out
- Turn off the old service worker, or returning visitors keep seeing the old app
- Remove the App test page from the app before sharing the link

**Done when:** the page works on a phone and a computer, the button downloads the newest APK, an old website copy switches
to the new page, and its notes can still be exported.

**Live since 2026-12-24 at anoyun.vercel.app**, with AnoYun 0.1.12 as the first release (`v1`). Built on 2026-12-23. It's in `website/`: plain HTML, CSS and JavaScript, with nothing to build. The user prefers the calm first design: plain background, straight phones, orange only for what matters. A busier redesign was tried and dropped, keeping its sorting demo, download card with QR code and 3 install steps.
- Tested against a copy of the real website (anoyun.vercel.app): the old copy in the browser removes itself and shows the
  new page, about 7 seconds after opening. 1,200 old notes, two photos and a recording were saved to a file and restored in the app with
  nothing changed. `tests/website.test.ts` keeps checking that the app can read that file
- Checked live: every page, the download, a new visitor and an old visitor. Not tested: saving old notes on an iPhone
- `privacy.html` and `terms.html` are made from the app's own text. After changing `src/pages/Info.tsx`: `npm run site:pages`

How it's set up: `mobile-app` was merged into `main` on 2026-12-24. Vercel puts the `website` folder of `main` online (Root Directory is
`website`). **The address has to stay anoyun.vercel.app**, or people's old notes can't be read.
- To change the website: commit and push. It goes live by itself
- To publish a new app version: push a new tag (`git tag v2`, then `git push origin v2`)

To undo it: in Vercel, bring back the deployment from before (Instant Rollback). The notes in people's browsers stay either way.

Google will require apps from outside the Play Store to come from a verified developer. It was set to begin in four countries in
September 2026 (not the Philippines) and is planned for the rest of the world from 2027. Check this before sharing the page widely.

### Phase 3: Reminders (medium)
- Tasks and events with a time, the daily check-in, parking (10 minutes before), debts with a due date
- Settings: on/off for each type, the daily time, how early to remind
- Update or cancel the reminder on edit, done, move, delete, Undo and restore
- Tapping a notification opens that task or event
- Ask for permission only when the first reminder is set, and explain it when it's refused
- After an offline voice note: "No reminder set yet. Add a time?"
- Use the alarm clock timer for anything with an exact time. After a phone restart the plugin sets its ordinary timer
  again, so those reminders must be moved back to the alarm clock timer

How it was built:
- `src/lib/reminderPlan.ts` makes the list of reminders from what is saved. `src/lib/reminders.ts` compares it with what the
  phone has waiting after every change, so edit, done, move, delete, Undo and restore need no code of their own
- Things with only a day (tasks, events, debts) come together in one reminder, 8:00 AM unless changed in Settings
- "Remind me" on a whole note, also for a recording that isn't text yet
- `RemindersAfterRestart.java` sets the reminders again after a restart, on the alarm clock timer. It also shows the ones that
  came due while the phone was off, which the plugin leaves out
- Only times you chose use the alarm clock timer. The morning reminder and the check-in use the ordinary one
- At most 100 are waiting at a time. The rest are set when the app is opened again

Still to check on the phone, with the new APK: a restart, a reminder missed while the phone was off, and "Allow reminders"
on a fresh install.

**Done when:** reminders arrive offline, with the app closed and after a phone restart, and none arrive for finished or
deleted items.

### Phase 4: Phone features (medium)
- Dictate and Read aloud, tested in Filipino and English. Dictate is our own plugin (`DictationPlugin.java`): the ready-made one never says when listening failed. Read aloud uses `@capacitor-community/text-to-speech`
- Share photos (`src/lib/share.ts`)
- Back button: close the open sheet or photo first, keep the "Save changes?" question, then go back. On Home, Timeline and People it asks for a second press before leaving the app (`src/lib/back.ts`)
- Camera, location and microphone permissions, the status bar, notch and keyboard
- Long-press icon shortcuts (Voice note, Quick note, Where, Ask, Checks), made by `ShortcutsPlugin.java`. Voice note starts recording at once

**Done when:** everything the website could do also works in the app.

### Phase 5: Finish and daily use (medium)
- Speed on long lists, app start time, battery use
- Update the Help, Privacy and Terms pages, which describe a browser app
- Use it daily and fix what comes up

**Done when:** you've used it as your only AnoYun for two weeks without losing anything.

### Home screen widget (started 2026-12-24)
Voice, Type and Ask on the home screen (`VoiceWidget.java`). Ask opens the app, like the icon shortcut.
- **Voice records without opening the app** (`VoiceService.java`, a microphone foreground service). Works on the OPPO with Android 16, also with the screen locked. If the phone refuses, the widget says so and a tap records in the app
- The recording is saved as a file in the app's private `widget` folder. The app turns it into a note when it opens (`src/lib/widgetNotes.ts`), and removes the file only after the note is saved
- **Type opens a small box over the home screen** (`NoteBox.java`), and saves a text file in the same folder. Closing it without Save or Discard keeps the words for the next time

### Phase 6: Play Store (optional)
- Developer account (one-time $25), store page, privacy policy link, data safety form
- New personal accounts need 12 testers for 14 days
- Decide what other users do about the Gemini key, since each person has to enter their own today

## Not included
The website as an app, iPhone, syncing between devices, accounts, and push notifications from a server.
