import * as SQLite from 'expo-sqlite';
import type { Rating, ReviewEvent, ReviewMode } from '../engine';
import {
  mergeWithDefaults,
  type StorageAdapter,
  type UserSettings,
} from './types';

interface EventRow {
  event_id: string;
  item_id: string;
  mode: string;
  rating: number;
  duration_ms: number;
  reviewed_at: string;
  device_id: string;
  skipped_known: number;
}

function rowToEvent(row: EventRow): ReviewEvent {
  return {
    eventId: row.event_id,
    itemId: row.item_id,
    mode: row.mode as ReviewMode,
    rating: row.rating as Rating,
    durationMs: row.duration_ms,
    reviewedAt: row.reviewed_at,
    deviceId: row.device_id,
    skippedKnown: row.skipped_known === 1,
  };
}

export function createNativeStorage(): StorageAdapter {
  let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

  async function getDb(): Promise<SQLite.SQLiteDatabase> {
    if (!dbPromise) {
      dbPromise = (async () => {
        const db = await SQLite.openDatabaseAsync('japun_user.db');
        await db.execAsync(`
          PRAGMA journal_mode = WAL;
          CREATE TABLE IF NOT EXISTS review_events (
            event_id TEXT PRIMARY KEY NOT NULL,
            item_id TEXT NOT NULL,
            mode TEXT NOT NULL,
            rating INTEGER NOT NULL,
            duration_ms INTEGER NOT NULL,
            reviewed_at TEXT NOT NULL,
            device_id TEXT NOT NULL,
            skipped_known INTEGER NOT NULL DEFAULT 0,
            synced INTEGER NOT NULL DEFAULT 0
          );
          CREATE TABLE IF NOT EXISTS kv (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
          );
        `);
        return db;
      })();
    }
    return dbPromise;
  }

  return {
    async init() {
      await getDb();
    },

    async getAllEvents() {
      const db = await getDb();
      const rows = await db.getAllAsync<EventRow>(
        'SELECT event_id, item_id, mode, rating, duration_ms, reviewed_at, device_id, skipped_known FROM review_events ORDER BY reviewed_at ASC, event_id ASC',
      );
      return rows.map(rowToEvent);
    },

    async appendEvent(event) {
      const db = await getDb();
      await db.runAsync(
        `INSERT OR IGNORE INTO review_events
          (event_id, item_id, mode, rating, duration_ms, reviewed_at, device_id, skipped_known, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        event.eventId,
        event.itemId,
        event.mode,
        event.rating,
        event.durationMs,
        event.reviewedAt,
        event.deviceId,
        event.skippedKnown ? 1 : 0,
      );
    },

    async saveEvents(events) {
      if (events.length === 0) return 0;
      const db = await getDb();
      let inserted = 0;
      await db.withTransactionAsync(async () => {
        for (const ev of events) {
          const res = await db.runAsync(
            `INSERT OR IGNORE INTO review_events
              (event_id, item_id, mode, rating, duration_ms, reviewed_at, device_id, skipped_known, synced)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
            ev.eventId,
            ev.itemId,
            ev.mode,
            ev.rating,
            ev.durationMs,
            ev.reviewedAt,
            ev.deviceId,
            ev.skippedKnown ? 1 : 0,
          );
          if (res.changes > 0) inserted += 1;
        }
      });
      return inserted;
    },

    async getUnsyncedEvents() {
      const db = await getDb();
      const rows = await db.getAllAsync<EventRow>(
        'SELECT event_id, item_id, mode, rating, duration_ms, reviewed_at, device_id, skipped_known FROM review_events WHERE synced = 0 ORDER BY reviewed_at ASC',
      );
      return rows.map(rowToEvent);
    },

    async markEventsSynced(eventIds) {
      if (eventIds.length === 0) return;
      const db = await getDb();
      await db.withTransactionAsync(async () => {
        for (const id of eventIds) {
          await db.runAsync('UPDATE review_events SET synced = 1 WHERE event_id = ?', id);
        }
      });
    },

    async getSettings() {
      const db = await getDb();
      const row = await db.getFirstAsync<{ value: string }>(
        'SELECT value FROM kv WHERE key = ?',
        'settings',
      );
      let parsed: Partial<UserSettings> | null = null;
      if (row) {
        try {
          parsed = JSON.parse(row.value) as Partial<UserSettings>;
        } catch (err) {
          console.warn('[storage.native] Corrupt settings JSON, falling back to defaults:', err);
        }
      }
      const merged = mergeWithDefaults(parsed);
      if (!row || !parsed) {
        await db.runAsync(
          'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
          'settings',
          JSON.stringify(merged),
        );
      }
      return merged;
    },

    async saveSettings(settings) {
      const db = await getDb();
      await db.runAsync(
        'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
        'settings',
        JSON.stringify(settings),
      );
    },

    async replaceAll(events, settings) {
      const db = await getDb();
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM review_events');
        for (const ev of events) {
          await db.runAsync(
            `INSERT OR IGNORE INTO review_events
              (event_id, item_id, mode, rating, duration_ms, reviewed_at, device_id, skipped_known, synced)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            ev.eventId,
            ev.itemId,
            ev.mode,
            ev.rating,
            ev.durationMs,
            ev.reviewedAt,
            ev.deviceId,
            ev.skippedKnown ? 1 : 0,
          );
        }
        await db.runAsync(
          'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
          'settings',
          JSON.stringify(settings),
        );
      });
    },
  };
}

export const storageAdapter: StorageAdapter = createNativeStorage();
