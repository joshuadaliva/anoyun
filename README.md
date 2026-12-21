# AnoYun

A personal, offline-first "second brain" PWA for forgetful people. React + TypeScript + Tailwind CSS, data stored on-device in IndexedDB (Dexie).

## Run

```bash
npm install
npm run dev        # development (http://localhost:5173)
npm run build      # production build -> dist/
npm run preview    # serve the build with the offline service worker (http://localhost:4173)
```

To install it on your phone, deploy `dist/` to any HTTPS static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages), open it, then "Install app" / "Add to Home Screen".

## Phase 1 (done)

- **Capture**: text, voice recording (works offline), live dictation (online), photos, people, tags, place, mood, important, optional GPS
- **Recall**: home/today, timeline with filters, calendar (memories + checks + placements + debts per day), people profiles, fuzzy search across everything (`#tag` search too)
- **Quick actions**: Where did I put it? (with history + one-line phrase parsing, Filipino and English), Did I already do it? (custom buttons, daily targets, undo), Parking (GPS, photo, note, timer, distance/direction, map when online), Debts & loans (partial payments, borrowed items, due dates → .ics), Facts vault (templates, copy, sensitive facts AES-GCM encrypted with a PIN)
- **Safety**: export/import backup (JSON, includes audio/photos, never the API key), weekly backup reminder, `navigator.storage.persist()`
- **Settings**: Gemini API key (stored on device only) with "Test key"

## Phase 2: AI (done)

Uses your own Gemini API key (Settings), stored only on this device. Models are auto-detected (prefers `gemini-3.8-flash` and `gemini-embedding-2`); override under Settings → Models.

- **Voice transcription**: voice notes recorded offline are transcribed automatically when back online (Filipino/English/Taglish). Falls back to WAV if Gemini rejects the browser's recording format.
- **Auto-organize**: each new/edited note gets a title, linked people, tags, promises/to-dos (with "add to calendar"), and dates. Suggestions to save a placement or a debt are one tap.
- **Photo-to-text**: text in photos is read in the background and becomes searchable; "Copy text from photo" puts it in the note.
- **Natural language**: "Inutang ni Mark ang 500 para sa lunch" and "Nilagay ko ang passport sa asul na bag" fill the forms (offline patterns first, AI for messy phrasing).
- **Ask your memory**: chat over everything you saved (semantic + keyword + date-aware retrieval, on-device vector index), answers cite their sources. Ask by voice; answers can be read aloud. Offline it falls back to keyword matches.
- **Privacy**: sensitive vault facts are never sent; the search index is excluded from backups and rebuilds itself.

## Possible extras

Conversation mode (meeting summaries), share-to-app (Android), app lock (PIN/fingerprint), mood insights.
