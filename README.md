<div align="center">

<img src="docs/images/banner.png" alt="AnoYun: for the little things you always forget" width="100%" />

*"Ano nga ba yun?"*

A personal memory app for Android that lives on your phone. Say it or type it once, and AnoYun sorts it into tasks, events, where you put things, and who owes you. Later, just ask.

![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)
![Android](https://img.shields.io/badge/Android-8_or_newer-f97316?logo=android&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-9-119eff?logo=capacitor&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-on_the_phone-003b57?logo=sqlite&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini-8e75b2?logo=googlegemini&logoColor=white)

</div>

---

## What is AnoYun?

Ever said *"Teka, ano nga ba yun?"* — where you left the keys, what you promised a friend, who borrowed your charger, or whether you already took your medicine?

AnoYun is a place to drop all of those, fast. You talk (Filipino, English, or Taglish) or type, and it keeps it. When you have a Gemini key, it also reads what you said and files it for you: a task with a due date, an event on a day, an item you put somewhere, a debt. When you need it back, you search or just ask in your own words.

- **Everything stays on your phone.** No account, no server, no sign-up. Your notes are stored only on your device.
- **Works offline.** Record and save with no signal. The AI part catches up when you're back online.
- **Made for Filipinos.** Understands Tagalog, English, and Taglish, and peso amounts.

---

## Features

<table>
<tr>
<td width="50%"><img src="docs/images/slide-02.png" alt="Just tap and talk" /></td>
<td width="50%"><img src="docs/images/slide-03.png" alt="Say it once, it sorts itself" /></td>
</tr>
<tr>
<td valign="top">

### 🎙️ Just tap and talk
Record a voice note in one tap, even offline. It turns into text by itself (Filipino, English, Taglish). You can also type, dictate, or add photos.

</td>
<td valign="top">

### ✨ Say it once, it sorts itself
The AI gives each note a title and pulls out the **tasks**, **events**, **where you put things**, **who owes who**, and **where you parked**. One tap to save each one.

</td>
</tr>
<tr>
<td><img src="docs/images/slide-04.png" alt="Or add it yourself" /></td>
<td><img src="docs/images/slide-05.png" alt="Just ask, it remembers" /></td>
</tr>
<tr>
<td valign="top">

### ✍️ Or add it yourself
No AI key? No problem. Add a **note**, **task**, or **event** directly. Tasks and events get a daily check-in so they don't slip.

</td>
<td valign="top">

### 💬 Just ask. It remembers.
*"Saan ko nilagay yung passport?"* *"Kailan ko huling ininom yung gamot?"* Ask by voice or text. Answers come from your own notes, tasks, events, and buttons, with links to the source. Chats are saved.

</td>
</tr>
<tr>
<td><img src="docs/images/slide-06.png" alt="Everything in one place" /></td>
<td><img src="docs/images/slide-07.png" alt="Where is it? Who owes you?" /></td>
</tr>
<tr>
<td valign="top">

### 🗂️ Everything in one place
A **Timeline** grouped by day with a week strip, **Search** that forgives typos, **People** pages, and **Starred** notes.

</td>
<td valign="top">

### 🔑 Where is it? Who owes you?
- **Where is it** — where you put your things, with history
- **Debts & loans** — money and borrowed items, partial payments
- **Did I do it?** — tap buttons like "Took medicine", "Locked the door"
- **Parking** — GPS, photo, level and slot, timer

</td>
</tr>
<tr>
<td><img src="docs/images/slide-08.png" alt="Did you do it? daily check-in" /></td>
<td><img src="docs/images/slide-09.png" alt="Private, offline, yours" /></td>
</tr>
<tr>
<td valign="top">

### ✅ Did you do it?
A quick **daily check-in** with swipe cards: swipe right when done, left to skip, or move it to tomorrow. Nothing slips.

</td>
<td valign="top">

### 🔒 Private. Offline. Yours.
Stays on your phone, works offline, light and dark mode. Uses **your own** AI key. Sensitive facts (in the Facts vault) are locked with a PIN and never sent to the AI.

</td>
</tr>
</table>

### More

| Feature | What it does |
|---|---|
| 📋 **Facts vault** | IDs, account numbers, Wi-Fi passwords. Sensitive ones are encrypted (AES-GCM) with your PIN. |
| 🖼️ **Text from photos** | Text in your photos (receipts, bills, signs) is read and becomes searchable. |
| 🔔 **Reminders** | Tasks, events, debts, parking and the daily check-in remind you with a notification, offline and with the app closed. |
| 🔊 **Read aloud** | Ask's answers can be spoken back to you. |
| 👆 **Icon shortcuts** | Long-press the app's icon for Voice note, Quick note, Where, Ask and Checks. |
| 💾 **Backup & restore** | Everything, with audio and photos, in one file in your Documents folder. Made by itself once a week. Your API key is never included. |

---

## Install it on your phone

AnoYun is an Android app (Android 8 or newer). It isn't in the Play Store. A download page is coming.

1. Get the newest `AnoYun-….apk` from this repository's **Actions** tab (needs a GitHub account): open the latest **Android app** run, then **Artifacts**.
2. Open the file on your phone. If Android asks, allow installing from this source.

> **Updates:** install the new APK over the old one. Your notes stay. **Don't uninstall first:** that deletes them.

**Coming from the website?** Open it, go to **Settings → Backup → Export**, then in the app open **Settings → Backup → Restore** and choose that file.

---

## Setup (2 minutes)

### 1. Add your Gemini key (optional, but recommended)

The AI features (voice to text, auto-sorting, text from photos, Ask) use Google's Gemini with **your own key**. Without a key, AnoYun still works: you can save notes, voice recordings, tasks, events, and use every tool by hand.

1. Go to **[Google AI Studio → API keys](https://aistudio.google.com/apikey)** and sign in with your Google account.
2. Tap **Create API key** and copy it.
3. In AnoYun, open **Settings** (⚙️ top right) → paste it under **Gemini API key** → **Test key**.

Your key is saved **only on your phone**. It is never put in backups and never sent anywhere except Google's Gemini API.

> Tip: make a separate key just for AnoYun, so it's easy to replace.

### 2. Allow the microphone

The first time you tap the mic, your phone asks to use the microphone. Tap **Allow**.

### 3. Keep a copy of your backup

Everything lives only on your phone. Once a week the app saves a backup in your phone's **Documents** folder, which stays even if you remove the app. If the phone itself is lost, that's gone too: in **Settings → Backup**, tap **Back up now**, then **Send a copy** to Google Drive.

---

## How to use it

| You want to… | Do this |
|---|---|
| Remember something quickly | On **Home**, tap the big mic and talk, or switch to **Type**. |
| Add a task or event yourself | **Tasks** or **Events** → **Add task / Add event** (a panel opens at the bottom). |
| Save where you put something | **Where is it** → type *"Nilagay ko yung passport sa blue bag"*. |
| Track a debt | **Debts** → *"Inutang ni Mark ang 500 para sa lunch"*. |
| Check if you did something | **Did I do it** → tap your button (e.g. *Took medicine*). Make your own buttons. |
| Remember where you parked | **Parking** → save GPS, a photo, and the level/slot. |
| Find something | 🔍 **Search** (typos are okay, `#tag` works too) or scroll the **Timeline**. |
| Just ask | On **Home**, pick **Ask** and say *"Saan ko nilagay yung susi?"*. Add a date for older things: *"noong Dec 1"*. |
| Review your day | Tap the **cards icon** at the top for the daily check-in. |

---

## Privacy

- **No account and no server.** Your notes, voice recordings, and photos are stored in the app's private folder on your phone only.
- **AI calls go straight from your phone to Google Gemini** with your own key: your recordings, photos, and the text of what you save (so Ask can find it), plus the questions you ask. On Google's free plan, Google may use this to improve its products. Without a key, nothing is sent to the AI. Details are in the app: **Settings → Privacy Policy**.
- **Sensitive facts** in the Facts vault are encrypted with your PIN and are never sent to the AI.
- **Backups** are a file you control. The API key is never included.

---

## For developers

### Tech stack

| Part | Built with |
|---|---|
| UI | React 19, TypeScript, Tailwind CSS 4, Motion, Lucide icons |
| App | Capacitor 9 (Android) |
| Storage | SQLite on the phone, with rows kept in memory and live queries (`src/lib/localDb.ts`). Photos and recordings are files |
| AI | Google Gemini via `@google/genai` (transcription, extraction, embeddings, chat) |
| Search | Fuse.js (fuzzy) + on-device vector index for Ask |
| Build | Vite 8, APKs built by GitHub Actions |

### Run it locally

Needs **Node.js 24+**.

```bash
git clone https://github.com/joshuadaliva/anoyun.git
cd anoyun
npm install
npm run dev        # the screens in a browser: http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | The screens in a browser on the computer, for quick work. Notes are kept in the browser, only for trying things |
| `npm run phone` | The app on a phone over USB, with live reload (see `docs/mobile-app-plan.md`) |
| `npm test` | Test the database, photo files, backups, reminders and the Back button |
| `npm run build` | Type-check, build to `dist/`, and copy it into the Android project |
| `npm run icons:android` | Make the Android icons again from `public/icon.svg` |

No `.env` is needed. The Gemini key is entered in the app's Settings.

### The Android app

Pushing the `mobile-app` branch builds and signs two APKs: **AnoYun**, and **AnoYun Dev** for `npm run phone`. Every version has to be signed with the same key, or Android refuses the update. The key is never in this repository.

### Project layout

```
src/
├─ pages/        # one file per screen (Home, Timeline, Ask, Tasks, Events, Where, Debts, …)
├─ components/   # shared UI (sheets, cards, check-in, AI panel, …)
├─ lib/          # database, files, AI, Ask retrieval (rag.ts), backup, crypto, dates
├─ db.ts         # the tables
└─ types.ts      # data types
android/         # the Android project
tests/           # npm test
public/          # the app's icon
docs/images/     # pictures used in this README
```

---

<div align="center">

Made with ☕ for everyone who walks into a room and forgets why.

</div>
