# Japun

Offline-first Japanese reading and handwriting learning app (iPad Apple Pencil + iPhone + Web) with a self-hosted Ubuntu sync server and KanjiVG stroke dataset.

## Project Structure

- `frontend/` — Expo (React Native + Expo Router + Expo Web) app, FSRS-5 engine, KanjiVG stroke matcher, and custom iOS Apple Pencil native module.
- `backend/` — Offline KanjiVG dataset builder (`japun.sqlite` + `japun-web.json`) and lightweight Node 24 + SQLite append-only sync server.

## Backend: Dataset Pipeline

Requires Node 24 (`node:sqlite` + native TypeScript execution).

```bash
cd backend
npm install
npm run build:data
```

Downloads the latest KanjiVG XML release (cached in `backend/.cache/`) and builds:
- `backend/data/japun.sqlite` (`items`, `strokes`, `meta` tables)
- `backend/data/japun-web.json` (compact offline bundle for Expo Web / mobile)

All stroke paths are sourced directly from [KanjiVG](https://kanjivg.tagaini.net/) (CC BY-SA 3.0).

## Backend: Ubuntu Sync Server

### Run directly with Node 24

```bash
cd backend
SYNC_API_TOKEN="your-secret-token" PORT=8787 npm start
```

### Run with Docker Compose on Ubuntu

```bash
cd backend
SYNC_API_TOKEN="your-secret-token" docker compose up -d --build
```

### HTTP API (`:8787`)

When `SYNC_API_TOKEN` is set, include `Authorization: Bearer <token>` on all requests.

- `GET /health` — `{ ok, eventsCount, datasetItems, datasetStrokes }`
- `GET /dataset/web` — serves `backend/data/japun-web.json`
- `POST /sync/push` — `{ events: ReviewEvent[] }` -> `{ accepted, duplicates, latestSeq }` (idempotent by `eventId`)
- `GET /sync/pull?since_seq=0` — `{ events: Array<ReviewEvent & { seq: number }>, latestSeq }`

## Verification

```bash
cd backend
npm run typecheck
npm test
```
