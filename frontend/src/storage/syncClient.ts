import type { ReviewEvent } from '../engine';
import type { StorageAdapter, UserSettings } from './types';

export interface HealthResponse {
  ok: boolean;
  eventsCount: number;
  datasetItems: number;
  datasetStrokes: number;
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

interface PullResponse {
  events: (ReviewEvent & { seq: number })[];
  latestSeq: number;
}

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function buildHeaders(token: string, json = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  const trimmed = token.trim();
  if (trimmed) headers.Authorization = `Bearer ${trimmed}`;
  return headers;
}

export async function testSyncConnection(
  syncUrl: string,
  syncToken: string,
): Promise<HealthResponse> {
  const base = normalizeUrl(syncUrl);
  if (!base) throw new Error('Sync server URL is empty');
  const res = await fetch(`${base}/health`, {
    method: 'GET',
    headers: buildHeaders(syncToken),
  });
  if (!res.ok) {
    throw new Error(`Sync server responded ${res.status}`);
  }
  return (await res.json()) as HealthResponse;
}

export async function syncWithServer(
  adapter: StorageAdapter,
  settings: UserSettings,
): Promise<{ summary: SyncSummary; updatedSettings: UserSettings; allEvents: ReviewEvent[] }> {
  const base = normalizeUrl(settings.syncUrl);
  if (!base) throw new Error('Configure a sync server URL first');

  const unsynced = await adapter.getUnsyncedEvents();
  let pushed = 0;

  if (unsynced.length > 0) {
    const pushRes = await fetch(`${base}/sync/push`, {
      method: 'POST',
      headers: buildHeaders(settings.syncToken, true),
      body: JSON.stringify({ events: unsynced }),
    });
    if (!pushRes.ok) {
      throw new Error(`Push failed (${pushRes.status})`);
    }
    const pushData = (await pushRes.json()) as PushResponse;
    pushed = pushData.accepted;
    await adapter.markEventsSynced(unsynced.map((e) => e.eventId));
  }

  const pullRes = await fetch(`${base}/sync/pull?since_seq=${settings.lastSyncedSeq}`, {
    method: 'GET',
    headers: buildHeaders(settings.syncToken),
  });
  if (!pullRes.ok) {
    throw new Error(`Pull failed (${pullRes.status})`);
  }
  const pullData = (await pullRes.json()) as PullResponse;

  const incoming: ReviewEvent[] = pullData.events.map(({ seq: _seq, ...ev }) => ev);
  const pulled = await adapter.saveEvents(incoming);
  const syncedAt = new Date().toISOString();
  const updatedSettings: UserSettings = {
    ...settings,
    lastSyncedSeq: Math.max(settings.lastSyncedSeq, pullData.latestSeq),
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
