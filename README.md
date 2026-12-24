<p align="center">
  <img src="docs/images/banner.png" alt="AnoYun: for the little things you always forget" width="100%">
</p>

<div align="center">

A personal memory app for Android that lives on your phone. Say it or type it once, and AnoYun sorts it into tasks, events, where you put things, and who owes you. Later, just ask.

![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)
![Android](https://img.shields.io/badge/Android-8_or_newer-f97316?logo=android&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-9-119eff?logo=capacitor&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-on_the_phone-003b57?logo=sqlite&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini-8e75b2?logo=googlegemini&logoColor=white)

</div>

<p align="center">
  <b><a href="https://anoyun.vercel.app">Download for Android</a></b>
  &nbsp;·&nbsp; <a href="#install">Install</a>
  &nbsp;·&nbsp; <a href="#add-your-gemini-key">Setup</a>
  &nbsp;·&nbsp; <a href="#privacy">Privacy</a>
  &nbsp;·&nbsp; <a href="#development">Development</a>
</p>

You know the feeling: *"Teka, ano nga ba yun?"* Where you left the keys. Who borrowed ₱300. Whether you already took your medicine.

AnoYun is for exactly that, and it understands Filipino, English and Taglish.

<table>
  <tr>
    <td width="33%"><img src="website/img/home.webp" alt="The home screen, with one big button to talk"></td>
    <td width="33%"><img src="website/img/ask.webp" alt="Asking where the passport is, and getting the answer"></td>
    <td width="33%"><img src="website/img/where.webp" alt="A list of things and where they were put"></td>
  </tr>
  <tr>
    <td align="center">Say it once</td>
    <td align="center">Ask for it later</td>
    <td align="center">See where things are</td>
  </tr>
</table>

## What it does

**Keeps what you say.** Tap the button and talk, even with no signal. The recording is turned into text when you're online. You can also type, or add photos.

**Sorts it for you.** "Nilagay ko yung passport sa blue bag" is saved as a place. "Inutang ni Mark ang 500" is saved as a debt. Tasks, events and parking spots work the same way, and you confirm each one with a tap.

**Answers questions.** Ask *"Saan ko nilagay yung susi?"* and it answers from your own notes, with a link to the note it used.

**Reminds you.** Tasks, events, debts and parking send a notification, even when you're offline and the app is closed. A short daily check-in goes through what's left.

<table>
  <tr>
    <td width="33%"><img src="website/img/tasks.webp" alt="Tasks grouped by today, tomorrow and this week"></td>
    <td width="33%"><img src="website/img/debts.webp" alt="Who owes you, and who you owe"></td>
    <td width="33%"><img src="website/img/checks.webp" alt="Buttons that log when you did something"></td>
  </tr>
  <tr>
    <td align="center">Tasks</td>
    <td align="center">Debts and loans</td>
    <td align="center">Did I already do it?</td>
  </tr>
</table>

There's also a timeline of your days, a page for each person, search that forgives typos, text read from photos, and a vault for IDs and Wi-Fi passwords.

## Install

You need Android 8 or newer. AnoYun isn't in the Play Store.

1. On your phone, open **[anoyun.vercel.app](https://anoyun.vercel.app)** and tap **Download for Android**.
2. Open the file. If Android asks, allow installing from this source.

To update, install the new version over the old one. Don't uninstall first, because that deletes your notes.

<details>
<summary>I used the old website. How do I move my notes?</summary>
<br>

In the same browser, open [Old website notes](https://anoyun.vercel.app/old-notes) and save your notes to a file. Then, in the app, go to **Settings → Backup → Restore** and choose that file.

</details>

## Add your Gemini key

AnoYun uses Google's Gemini to turn voice into text, sort your notes, read photos and answer questions. You bring your own key. Without one you can still save notes, recordings, tasks and events, and fill in everything by hand.

1. Sign in to [Google AI Studio](https://aistudio.google.com/apikey), tap **Create API key** and copy it.
2. In AnoYun, open **Settings**, paste it under **Gemini API key**, and tap **Test key**.

A separate key just for AnoYun is easier to replace later.

## Privacy

There's no account and no server. Your notes, recordings and photos are stored on your phone.

With a Gemini key, your recordings, photos, notes and questions go straight from your phone to Google. On Google's free plan, Google may use them to improve its products. Without a key, nothing is sent to the AI.

Sensitive facts in the vault are encrypted with your PIN and are never sent to the AI.

**Keep a copy of your backup.** Once a week, the app saves one in your phone's Documents folder, without your Gemini key. If you lose the phone, you lose that file too, so now and then go to **Settings → Backup**, tap **Back up now**, then **Send a copy** to Google Drive.

## Development

React 19, TypeScript and Tailwind CSS 4, packaged for Android with Capacitor 9. Notes are stored in SQLite, and photos and recordings are files. You need Node.js 24 or newer.

```bash
git clone https://github.com/joshuadaliva/anoyun.git
cd anoyun
npm install
npm run dev
```

This opens the app's screens at `http://localhost:5173`. Notes you make there stay in that browser. There's no `.env`, because the Gemini key is entered in Settings.

| Command | What it does |
|---|---|
| `npm run phone` | Runs the app on a phone over USB, with live reload |
| `npm test` | Tests the database, files, backups, reminders and Back button |
| `npm run build` | Checks types, builds, and copies the result into the Android project |
| `npm run icons:android` | Makes the Android icons from `public/icon.svg` |

<details>
<summary>Project layout</summary>

```
src/pages/        one file per screen
src/components/   shared UI
src/lib/          database, files, AI, search, backup, encryption
android/          the Android project
website/          the download page
tests/            what npm test runs
```

</details>

GitHub Actions builds and signs the app when `mobile-app` is pushed. Pushing a tag such as `v2` also publishes it on the [Releases page](https://github.com/joshuadaliva/anoyun/releases). The signing key isn't in this repository. More detail is in [the mobile app plan](docs/mobile-app-plan.md).
