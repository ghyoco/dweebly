import type { ReviewEvent } from '../engine';
import {
  mergeWithDefaults,
  type StorageAdapter,
  type UserSettings,
} from './types';

const DB_NAME = 'japun_web_v1';
const DB_VERSION = 1;
const STORE_EVENTS = 'events';
const STORE_KV = 'kv';
const KEY_SETTINGS = 'settings';
const LS_EVENTS = 'japun:events:v1';
const LS_SETTINGS = 'japun:settings:v1';
const LS_SYNCED = 'japun:synced:v1';

interface StoredWebEvent extends ReviewEvent {
  synced: 0 | 1;
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_EVENTS)) {
          db.createObjectStore(STORE_EVENTS, { keyPath: 'eventId' });
        }
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        console.warn('[storage.web] IndexedDB open failed, falling back to localStorage');
        resolve(null);
      };
    } catch (err) {
      console.warn('[storage.web] IndexedDB unavailable:', err);
      resolve(null);
    }
  });
}

function idbTx<T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = run(tx.objectStore(storeName));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB request failed'));
  });
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch (err) {
    console.warn(`[storage.web] Failed reading ${key}:`, err);
    return fallback;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[storage.web] Failed writing ${key}:`, err);
    throw err;
  }
}

function stripSyncFlag(row: StoredWebEvent): ReviewEvent {
  const { synced: _synced, ...event } = row;
  return event;
}

export function createWebStorage(): StorageAdapter {
  let db: IDBDatabase | null = null;
  let initialized = false;

  async function ensureDb(): Promise<IDBDatabase | null> {
    if (!initialized) {
      db = await openIdb();
      initialized = true;
    }
    return db;
  }

  return {
    async init() {
      await ensureDb();
    },

    async getAllEvents() {
      const conn = await ensureDb();
      if (!conn) return readLocalJson<ReviewEvent[]>(LS_EVENTS, []);
      const rows = await idbTx<StoredWebEvent[]>(conn, STORE_EVENTS, 'readonly', (s) =>
        s.getAll(),
      );
      return rows.map(stripSyncFlag);
    },

    async appendEvent(event) {
      const conn = await ensureDb();
      if (!conn) {
        const current = readLocalJson<ReviewEvent[]>(LS_EVENTS, []);
        if (!current.some((e) => e.eventId === event.eventId)) {
          writeLocalJson(LS_EVENTS, [...current, event]);
        }
        return;
      }
      const record: StoredWebEvent = { ...event, synced: 0 };
      await idbTx(conn, STORE_EVENTS, 'readwrite', (s) => s.put(record));
    },

    async saveEvents(events) {
      if (events.length === 0) return 0;
      const conn = await ensureDb();
      if (!conn) {
        const current = readLocalJson<ReviewEvent[]>(LS_EVENTS, []);
        const seen = new Set(current.map((e) => e.eventId));
        const synced = new Set(readLocalJson<string[]>(LS_SYNCED, []));
        let added = 0;
        for (const ev of events) {
          if (!seen.has(ev.eventId)) {
            current.push(ev);
            seen.add(ev.eventId);
            added += 1;
          }
          synced.add(ev.eventId);
        }
        writeLocalJson(LS_EVENTS, current);
        writeLocalJson(LS_SYNCED, Array.from(synced));
        return added;
      }

      const existing = await idbTx<IDBValidKey[]>(conn, STORE_EVENTS, 'readonly', (s) =>
        s.getAllKeys(),
      );
      const seen = new Set(existing.map(String));
      let added = 0;
      await new Promise<void>((resolve, reject) => {
        const tx = conn.transaction(STORE_EVENTS, 'readwrite');
        const store = tx.objectStore(STORE_EVENTS);
        for (const ev of events) {
          if (!seen.has(ev.eventId)) added += 1;
          store.put({ ...ev, synced: 1 } satisfies StoredWebEvent);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IDB batch save failed'));
      });
      return added;
    },

    async getUnsyncedEvents() {
      const conn = await ensureDb();
      if (!conn) {
        const synced = new Set(readLocalJson<string[]>(LS_SYNCED, []));
        return readLocalJson<ReviewEvent[]>(LS_EVENTS, []).filter((e) => !synced.has(e.eventId));
      }
      const rows = await idbTx<StoredWebEvent[]>(conn, STORE_EVENTS, 'readonly', (s) =>
        s.getAll(),
      );
      return rows.filter((r) => r.synced === 0).map(stripSyncFlag);
    },

    async markEventsSynced(eventIds) {
      if (eventIds.length === 0) return;
      const conn = await ensureDb();
      if (!conn) {
        const synced = new Set(readLocalJson<string[]>(LS_SYNCED, []));
        for (const id of eventIds) synced.add(id);
        writeLocalJson(LS_SYNCED, Array.from(synced));
        return;
      }
      const idSet = new Set(eventIds);
      const rows = await idbTx<StoredWebEvent[]>(conn, STORE_EVENTS, 'readonly', (s) =>
        s.getAll(),
      );
      await new Promise<void>((resolve, reject) => {
        const tx = conn.transaction(STORE_EVENTS, 'readwrite');
        const store = tx.objectStore(STORE_EVENTS);
        for (const row of rows) {
          if (idSet.has(row.eventId) && row.synced === 0) {
            store.put({ ...row, synced: 1 } satisfies StoredWebEvent);
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IDB mark synced failed'));
      });
    },

    async getSettings() {
      const conn = await ensureDb();
      if (!conn) {
        const saved = readLocalJson<Partial<UserSettings> | null>(LS_SETTINGS, null);
        const merged = mergeWithDefaults(saved);
        if (!saved) writeLocalJson(LS_SETTINGS, merged);
        return merged;
      }
      const saved = await idbTx<Partial<UserSettings> | undefined>(
        conn,
        STORE_KV,
        'readonly',
        (s) => s.get(KEY_SETTINGS),
      );
      const merged = mergeWithDefaults(saved ?? null);
      if (!saved) {
        await idbTx(conn, STORE_KV, 'readwrite', (s) => s.put(merged, KEY_SETTINGS));
      }
      return merged;
    },

    async saveSettings(settings) {
      const conn = await ensureDb();
      if (!conn) {
        writeLocalJson(LS_SETTINGS, settings);
        return;
      }
      await idbTx(conn, STORE_KV, 'readwrite', (s) => s.put(settings, KEY_SETTINGS));
    },

    async replaceAll(events, settings) {
      const conn = await ensureDb();
      if (!conn) {
        writeLocalJson(LS_EVENTS, events);
        writeLocalJson(LS_SETTINGS, settings);
        writeLocalJson(LS_SYNCED, []);
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const tx = conn.transaction([STORE_EVENTS, STORE_KV], 'readwrite');
        const evStore = tx.objectStore(STORE_EVENTS);
        evStore.clear();
        for (const ev of events) {
          evStore.put({ ...ev, synced: 0 } satisfies StoredWebEvent);
        }
        tx.objectStore(STORE_KV).put(settings, KEY_SETTINGS);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IDB replaceAll failed'));
      });
    },
  };
}

export const storageAdapter: StorageAdapter = createWebStorage();
