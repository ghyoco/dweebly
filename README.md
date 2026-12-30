# Japun

Offline-first Japanese reading and handwriting app for **iPad (Apple Pencil)**, **iPhone**, and **Web** — built with **Expo / React Native**, **Skia**, a custom **Swift `UIKit` Expo Native Module**, **KanjiVG** stroke data, **FSRS-5** spaced repetition, and a self-hosted **Node 24 + SQLite** sync server.

## Highlights

- **Daily Words (FSRS-5)** — Separate `recognition` and `writing` SRS states with daily new/review caps that reset at local midnight, typed and spoken reading checks, four-choice quizzes, `Klee One` textbook typography, and native Japanese TTS (`expo-speech` / Web Speech API).
- **Story quiz** — Read 20 five-line stories with Japanese audio, optional reading hints, and English translations. One story rotates daily at your level. Try any story or replay it freely. Personal bests stay on the device and travel in backups. Quizzes leave the review schedule and streak unchanged.
- **Daily Writing (KanjiVG Stroke Engine)** — Forgiving real-time stroke-order, direction, position, and shape validation backed by 5,030 real KanjiVG `r20260714` strokes (634 unique characters, 576 curriculum items across Hiragana, Katakana, and JLPT N5–N1).
- **Digital Brush Ink & Apple Pencil Module** — Pressure + inverse-velocity tapered fude brush polygon renderer shared between `@shopify/react-native-skia` (iOS) and HTML5 Canvas (Web), paired with a custom Swift Expo module (`UITouch.type == .pencil` palm rejection, 240Hz `coalescedTouches`, normalized `force`).
- **Conflict-Free Local-First Sync** — Append-only review event log with deterministic `(reviewedAt, eventId)` replay so offline iPhone and iPad sessions merge identically across devices.
- **Illustrated study scenes** — Two light and two dark palettes, original coastal and railway artwork, genkō yōshi quadrant writing grid, animated ghost stroke guides, progressive hints after 2 misses, and iPad split-view with Left-Handed Flip.

The 100 new story words also appear in the daily queue, interleaved with core cards. Seeing or marking 85% of the core cards as known unlocks the next level independently for reading and writing. The original 476 item IDs are unchanged. JLPT labels indicate approximate difficulty.

### Reading practice

Daily Words starts in speaking mode unless you have Quiz enabled. Tap **Speak** to read the word aloud in Japanese. **Listen** plays the model reading. Japun checks the transcript against the word and its reading. A match does not measure pitch accent or individual sounds. Your device may process audio online.

The in-app microphone works in native builds with speech recognition and in compatible browsers over HTTPS or localhost. On a plain HTTP LAN address, in Expo Go, or in a browser without speech recognition, **Speak** opens a dictation field. Use the mic on your Japanese keyboard, then tap **Check**. Native builds made before this feature need a rebuild to include the microphone and speech permissions.

Choose **Can’t speak right now** to type for the rest of the session. **Speak instead** switches back. Typed checks work offline. Use romaji for kana prompts and either kana or romaji for kanji prompts. After a miss, retry or choose **Study the answer**. Only rating the card updates the review schedule.

### Writing and review timing

Each writing prompt plays the word once. During the first repetition, each character demonstrates its strokes in order. Start drawing to interrupt the demonstration. Reduced motion shows the completed guide.

The four rating buttons preview the next review interval for that card. **Again** records the miss and immediately repeats the same item, including all configured writing repetitions. The card counts once toward daily completion after a **Hard**, **Good**, or **Easy** rating. Reading and writing maintain separate schedules.

## Architecture

- `frontend/` — Expo SDK 53 (React Native + Expo Router + Expo Web) app, iPad/iPhone UI, offline storage seam (`expo-sqlite` on native, IndexedDB on web), and `assets/data/` offline bundle.
- `frontend/src/engine/` — Pure TypeScript core (zero RN/DOM deps): SVG path parser/resampler, stroke matcher, tapered brush ink geometry, FSRS-5 scheduler + event replay, and multi-char target extractor.
- `frontend/modules/apple-pencil-view/` — Local Swift Expo module capturing Apple Pencil touches on iPadOS. Web input uses Pointer Events in `frontend/src/components/PencilCanvas.web.tsx`.
- `backend/` — KanjiVG dataset builder (`japun.sqlite` + `japun-web.json`) and zero-dependency Node 24 `node:http` + `node:sqlite` sync & static web server.
- `.github/workflows/ios-unsigned.yml` — Free `macos-latest` build pipeline producing an unsigned native iOS/iPadOS `.ipa`.

## Sideload Native iOS / iPadOS for $0 (AltStore / SideStore)

No $99/yr Apple Developer account is required to run the native Swift + Skia build on your own iPad:

1. Push this repo to GitHub (public repos get free `macos-latest` GitHub Actions minutes).
2. Open **Actions → Build Unsigned iOS IPA** and run the workflow (it also triggers on pushes to `frontend/**`).
3. Download the `Japun-unsigned-ipa` artifact (`Japun-unsigned.ipa`).
4. Install it onto your iPad from Windows using **AltStore** or **SideStore** with your free Apple ID (auto-refreshes over Wi-Fi/VPN every 7 days).

If you have a paid Apple Developer account, you can also build via EAS Cloud:

```bash
cd frontend
npx eas login
npx eas build --profile development --platform ios
```

## Run Web + Sync Server over Tailscale / LAN

The backend serves both the built Expo Web app (`frontend/dist/`) and the sync API on port `8787`. API routes stay protected when `SYNC_API_TOKEN` is set while the web app assets remain accessible to Safari.

```bash
cd frontend && npm run build:web   # only needed after frontend edits
cd ../backend && npm start         # optional: SYNC_API_TOKEN="$(openssl rand -hex 32)" npm start
```

Open `http://<tailscale-ip-or-lan-ip>:8787` in iPad Safari, then tap **Share → Add to Home Screen** for a full-screen, offline-capable Apple Pencil experience.

### Sync API (`:8787`)

When `SYNC_API_TOKEN` is set, include `Authorization: Bearer <token>` on API requests:

- `GET /health` — `{ ok, eventsCount, datasetItems, datasetStrokes }`
- `GET /dataset/web` — serves `backend/data/japun-web.json`
- `POST /sync/push` — `{ events: ReviewEvent[] }` → `{ accepted, duplicates, latestSeq }`
- `GET /sync/pull?since_seq=0` — `{ events: Array<ReviewEvent & { seq: number }>, latestSeq }`

### Docker Compose (Ubuntu)

```bash
cd backend
SYNC_API_TOKEN="$(openssl rand -hex 32)" docker compose up -d --build
```

## Local Development & Verification

```bash
# Backend dataset, typecheck & tests (Node 24)
cd backend
npm install
npm run build:data
npm run typecheck
npm test

# Frontend checks & web build
cd ../frontend
npm install
npm run sync:dataset
npm run typecheck
npm run lint
node --import ./src/engine/__tests__/register-ts.mjs --test src/engine/__tests__/*.test.ts
npm run build:web
```

All stroke paths are sourced from [KanjiVG](https://kanjivg.tagaini.net/) (CC BY-SA 3.0).
