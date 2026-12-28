import type { ReviewEvent } from '../engine';
import {
  validateReviewEvent,
  validateSyncUrl,
  type StorageAdapter,
  type UserSettings,
} from './types';

export { validateSyncUrl };

export interface HealthResponse {
  ok: boolean;
  eventsCount?: number;
  datasetItems?: number;
  datasetStrokes?: number;
}

export interface SyncSummary {
  pushed: number;
  pulled: number;
  latestSeq: number;
  syncedAt: string;
}

interface PushResponse {
  accepted: number;
  duplicates: number;
  latestSeq: number;
}

interface ValidatedPullPage {
  events: ReviewEvent[];
  pageMaxSeq: number | null;
  latestSeq: number;
  hasMore: boolean;
}

const SYNC_TIMEOUT_MS = 15_000;
const PUSH_BATCH_SIZE = 500;
const MAX_PULL_PAGES = 200;

function buildHeaders(token: string, json = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  const trimmed = token.trim();
  if (trimmed) headers.Authorization = `Bearer ${trimmed}`;
  return headers;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return fetch(url, { ...init, signal: AbortSignal.timeout(SYNC_TIMEOUT_MS) });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parsePullPage(raw: unknown): ValidatedPullPage {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Pull response is not an object');
  }
  const rec = raw as Record<string, unknown>;
  if (!Array.isArray(rec.events)) {
    throw new Error('Pull response missing events array');
  }
  if (typeof rec.latestSeq !== 'number' || !Number.isSafeInteger(rec.latestSeq) || rec.latestSeq < 0) {
    throw new Error('Pull response has invalid latestSeq');
  }
  const events: ReviewEvent[] = [];
  let pageMaxSeq: number | null = null;
  for (let i = 0; i < rec.events.length; i += 1) {
    const item = rec.events[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`Invalid pulled event at index ${i}`);
    }
    const { seq, ...rest } = item as Record<string, unknown>;
    if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) {
      throw new Error(`Invalid pulled event seq at index ${i}`);
    }
    const valid = validateReviewEvent(rest);
    if (!valid) throw new Error(`Invalid pulled event at index ${i}`);
    events.push(valid);
    if (pageMaxSeq === null || seq > pageMaxSeq) pageMaxSeq = seq;
  }
  return { events, pageMaxSeq, latestSeq: rec.latestSeq, hasMore: rec.hasMore === true };
}

export async function testSyncConnection(
  syncUrl: string,
  syncToken: string,
): Promise<HealthResponse> {
  const base = validateSyncUrl(syncUrl);
  const res = await fetchWithTimeout(`${base}/health`, {
    method: 'GET',
    headers: buildHeaders(syncToken),
  });
  if (!res.ok) {
    throw new Error(`Sync server responded ${res.status}`);
  }
  return (await res.json()) as HealthResponse;
}

async function pushUnsyncedBatches(
  base: string,
  syncToken: string,
  adapter: StorageAdapter,
): Promise<number> {
  const unsynced = await adapter.getUnsyncedEvents();
  let pushed = 0;
  for (let offset = 0; offset < unsynced.length; offset += PUSH_BATCH_SIZE) {
    const batch = unsynced.slice(offset, offset + PUSH_BATCH_SIZE);
    const pushRes = await fetchWithTimeout(`${base}/sync/push`, {
      method: 'POST',
      headers: buildHeaders(syncToken, true),
      body: JSON.stringify({ events: batch }),
    });
    if (!pushRes.ok) throw new Error(`Push failed (${pushRes.status})`);
    const pushData = (await pushRes.json()) as PushResponse;
    pushed += typeof pushData.accepted === 'number' && Number.isFinite(pushData.accepted) ? pushData.accepted : 0;
    await adapter.markEventsSynced(batch.map((e) => e.eventId));
  }
  return pushed;
}

async function pullAllPages(
  base: string,
  syncToken: string,
  sinceSeq: number,
  adapter: StorageAdapter,
): Promise<{ pulled: number; latestSeq: number }> {
  let cursor = Number.isSafeInteger(sinceSeq) && sinceSeq >= 0 ? sinceSeq : 0;
  let pulled = 0;
  for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
    const pullRes = await fetchWithTimeout(`${base}/sync/pull?since_seq=${cursor}`, {
      method: 'GET',
      headers: buildHeaders(syncToken),
    });
    if (!pullRes.ok) throw new Error(`Pull failed (${pullRes.status})`);
    const data = parsePullPage(await pullRes.json());
    pulled += await adapter.saveEvents(data.events);
    if (!data.hasMore) {
      return { pulled, latestSeq: Math.max(cursor, data.latestSeq) };
    }
    if (data.pageMaxSeq === null || data.pageMaxSeq <= cursor) {
      return { pulled, latestSeq: cursor };
    }
    cursor = data.pageMaxSeq;
  }
  return { pulled, latestSeq: cursor };
}

export async function syncWithServer(
  adapter: StorageAdapter,
  settings: UserSettings,
): Promise<{ summary: SyncSummary; updatedSettings: UserSettings; allEvents: ReviewEvent[] }> {
  const base = validateSyncUrl(settings.syncUrl);
  const pushed = await pushUnsyncedBatches(base, settings.syncToken, adapter);
  const { pulled, latestSeq } = await pullAllPages(
    base,
    settings.syncToken,
    settings.lastSyncedSeq,
    adapter,
  );
  const syncedAt = new Date().toISOString();
  const updatedSettings: UserSettings = {
    ...settings,
    lastSyncedSeq: Math.max(settings.lastSyncedSeq, latestSeq),
    lastSyncedAt: syncedAt,
  };
  await adapter.saveSettings(updatedSettings);
  const allEvents = await adapter.getAllEvents();

  return {
    summary: {
      pushed,
      pulled,
      latestSeq: updatedSettings.lastSyncedSeq,
      syncedAt,
    },
    updatedSettings,
    allEvents,
  };
}
