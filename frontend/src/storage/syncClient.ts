import { applyPreferences, sharedPreferences } from './preferences';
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
  listening?: boolean;
  speaking?: boolean;
  datasetItems?: number;
  datasetStrokes?: number;
}

export interface SyncSummary {
  pushed: number;
  deferred: number;
  pulled: number;
  latestSeq: number;
  syncedAt: string;
  preferences: boolean;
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
  preferences: boolean;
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
  return { events, pageMaxSeq, latestSeq: rec.latestSeq, hasMore: rec.hasMore === true, preferences: rec.preferences === true };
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
  settings: UserSettings,
  adapter: StorageAdapter,
) {
  const { syncToken, dailyPlan } = settings;
  const pending = await adapter.getUnsyncedEvents();
  const checkModes = dailyPlan?.speaking || pending.some(e => e.mode === 'listening' || e.mode === 'speaking');
  const health = checkModes ? await testSyncConnection(base, syncToken) : undefined;
  const unsynced = pending.filter(({ mode }) =>
    mode === 'listening' || mode === 'speaking' ? health?.[mode] : true);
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
  // Older preference endpoints silently drop the speaking target on round-trip.
  const canSyncPlan = !dailyPlan?.speaking || health?.speaking === true;
  return { pushed, deferred: pending.length - unsynced.length, canSyncPlan };
}

async function pullAllPages(
  base: string,
  syncToken: string,
  sinceSeq: number,
  adapter: StorageAdapter,
): Promise<{ pulled: number; latestSeq: number; preferences: boolean }> {
  let cursor = Number.isSafeInteger(sinceSeq) && sinceSeq >= 0 ? sinceSeq : 0;
  let pulled = 0;
  for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
    const pullRes = await fetchWithTimeout(`${base}/sync/pull?listening=1&speaking=1&since_seq=${cursor}`, {
      method: 'GET',
      headers: buildHeaders(syncToken),
    });
    if (!pullRes.ok) throw new Error(`Pull failed (${pullRes.status})`);
    const data = parsePullPage(await pullRes.json());
    pulled += await adapter.saveEvents(data.events);
    if (!data.hasMore) {
      return { pulled, latestSeq: Math.max(cursor, data.latestSeq), preferences: data.preferences };
    }
    if (data.pageMaxSeq === null || data.pageMaxSeq <= cursor) {
      return { pulled, latestSeq: cursor, preferences: false };
    }
    cursor = data.pageMaxSeq;
  }
  return { pulled, latestSeq: cursor, preferences: false };
}

async function syncPreferences(base: string, settings: UserSettings) {
  const result = await fetchWithTimeout(base + '/sync/preferences', {
    method: 'POST', headers: buildHeaders(settings.syncToken, true), redirect: 'error',
    body: JSON.stringify(sharedPreferences(settings)),
  });
  if (!result.ok) throw new Error(`Preference sync failed (${result.status})`);
  return applyPreferences(settings, await result.json());
}

export async function syncWithServer(
  adapter: StorageAdapter,
  settings: UserSettings,
  current: () => UserSettings = () => settings,
): Promise<{ summary: SyncSummary; updatedSettings: UserSettings; allEvents: ReviewEvent[] }> {
  const base = validateSyncUrl(settings.syncUrl);
  const { pushed, deferred, canSyncPlan } = await pushUnsyncedBatches(base, settings, adapter);
  const page = await pullAllPages(base, settings.syncToken, settings.lastSyncedSeq, adapter);
  const preferences = canSyncPlan && page.preferences && !!settings.syncToken.trim();
  const merged = preferences ? await syncPreferences(base, settings) : settings;
  const syncedAt = new Date().toISOString();
  // A local change during a request wins until the next sync can merge it.
  const latest = current();
  if (latest.syncUrl !== settings.syncUrl || latest.syncToken !== settings.syncToken) {
    throw new Error('Sync server changed during sync');
  }
  const edits = Object.entries(latest).filter(([k, value]) => settings[k as keyof UserSettings] !== value);
  const updatedSettings = {
    ...merged, ...Object.fromEntries(edits), lastSyncedSeq: page.latestSeq, lastSyncedAt: syncedAt,
  };
  await adapter.saveSettings(updatedSettings);
  const allEvents = await adapter.getAllEvents();
  const summary = { pushed, deferred, pulled: page.pulled, latestSeq: page.latestSeq, syncedAt, preferences };
  return { summary, updatedSettings, allEvents };
}
