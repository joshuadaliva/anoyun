<div align="center">

<img src="docs/images/banner.png" alt="AnoYun: for the little things you always forget" width="100%" />

*"Ano nga ba yun?"*

A personal memory app that lives on your phone. Say it or type it once, and AnoYun sorts it into tasks, events, where you put things, and who owes you. Later, just ask.

### [Open the app →](https://ano-nga-ba-yun.vercel.app)

![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-works_offline-f97316)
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
| 🔔 **Reminders** | Add any task or event to your phone's calendar (.ics). |
| 🔊 **Read aloud** | Ask's answers can be spoken back to you. |
| 💾 **Backup & restore** | Export everything (with audio and photos) to one file. Your API key is never included. |

---

## Install it on your phone

AnoYun is a web app you install from the browser. No Play Store or App Store needed.

**Android (Chrome)**
1. Open **[ano-nga-ba-yun.vercel.app](https://ano-nga-ba-yun.vercel.app)** in Chrome.
2. Tap **⋮ → Add to Home screen → Install** (or open **Settings → Install app** inside AnoYun).
3. Open **AnoYun** from your home screen. It now works like a normal app, even offline.

**iPhone / iPad (Safari)**
1. Open **[ano-nga-ba-yun.vercel.app](https://ano-nga-ba-yun.vercel.app)** in Safari.
2. Tap the **Share** button, then **Add to Home Screen → Add**.
3. Open **AnoYun** from your home screen.

> **Updates:** when a new version is out, the app shows *"A new version is ready"*. Tap **Update**.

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

The first time you tap the mic, your browser asks to use the microphone. Tap **Allow**.

### 3. Make a backup now and then

Everything lives only on your phone. If you clear your browser data or lose the phone, it's gone. In **Settings → Backup**, tap **Export** and keep the file somewhere safe (Google Drive, or email it to yourself). AnoYun reminds you weekly.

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

- **No account and no server.** Your notes, voice recordings, and photos are stored in your browser's storage (IndexedDB) on your device only.
- **AI calls go straight from your phone to Google Gemini** with your own key: your recordings, photos, and the text of what you save (so Ask can find it), plus the questions you ask. On Google's free plan, Google may use this to improve its products. Without a key, nothing is sent to the AI. Details are in the app: **Settings → Privacy Policy**.
- **Sensitive facts** in the Facts vault are encrypted with your PIN and are never sent to the AI.
- **Backups** are a file you control. The API key is never included.

---

## For developers

### Tech stack

| Part | Built with |
|---|---|
| UI | React 19, TypeScript, Tailwind CSS 4, Motion, Lucide icons |
| Storage | IndexedDB via Dexie 4 (offline-first, live queries) |
| AI | Google Gemini via `@google/genai` (transcription, extraction, embeddings, chat) |
| Search | Fuse.js (fuzzy) + on-device vector index for Ask |
| PWA | vite-plugin-pwa (Workbox), installable, offline |
| Build / Host | Vite 8, deployed on Vercel |

### Run it locally

Needs **Node.js 22+**.

```bash
git clone https://github.com/joshuadaliva/anoyun.git
cd anoyun
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the build with the offline service worker (http://localhost:4173) |
| `npm run icons` | Regenerate the app icons from `public/icon.svg` |

No `.env` is needed. The Gemini key is entered in the app's Settings.

### Deploy

`dist/` is a static site. Host it on any HTTPS static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages). HTTPS is required for installing, the microphone, and GPS.

```bash
npm run build
npx vercel --prod
```

### Project layout

```
src/
├─ pages/        # one file per screen (Home, Timeline, Ask, Tasks, Events, Where, Debts, …)
├─ components/   # shared UI (sheets, cards, check-in, AI panel, …)
├─ lib/          # AI, Ask retrieval (rag.ts), parsing, backup, crypto, dates
├─ db.ts         # Dexie database and schema versions
└─ types.ts      # data types
public/          # icons and PWA assets
docs/images/     # pictures used in this README
```

---

<div align="center">

Made with ☕ for everyone who walks into a room and forgets why.

**[ano-nga-ba-yun.vercel.app](https://ano-nga-ba-yun.vercel.app)**

</div>
