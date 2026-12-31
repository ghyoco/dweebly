import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultSettings,
  createDeviceId,
  createEventId,
  mergeWithDefaults,
  validateReviewEvent,
  validateSyncUrl,
  type StorageAdapter,
  type UserSettings,
} from '../../storage/types';
import { MAX_BACKUP_BYTES, parseAndValidateBackup, serializeBackup } from '../../storage/backup';
import { patchSettings, sharedPreferences } from '../../storage/preferences';
import { syncWithServer } from '../../storage/syncClient';
import type { ReviewEvent } from '../types';

function makeEvent(overrides: Partial<ReviewEvent> = {}): ReviewEvent {
  return {
    eventId: 'ev-1',
    itemId: 'hira-a',
    mode: 'recognition',
    rating: 3,
    durationMs: 1200,
    reviewedAt: '2026-01-15T10:00:00.000Z',
    deviceId: 'dev-abc',
    skippedKnown: false,
    ...overrides,
  };
}

function createMemoryAdapter(initialEvents: ReviewEvent[], initialSettings: UserSettings): StorageAdapter {
  let events = [...initialEvents];
  const synced = new Set<string>();
  let settings = { ...initialSettings };
  return {
    async init() {},
    async getAllEvents() {
      return [...events];
    },
    async appendEvent(ev) {
      events.push(ev);
    },
    async saveEvents(incoming) {
      let added = 0;
      const seen = new Set(events.map((e) => e.eventId));
      for (const ev of incoming) {
        if (!seen.has(ev.eventId)) {
          events.push(ev);
          seen.add(ev.eventId);
          added += 1;
        }
        synced.add(ev.eventId);
      }
      return added;
    },
    async getUnsyncedEvents() {
      return events.filter((e) => !synced.has(e.eventId));
    },
    async markEventsSynced(ids) {
      for (const id of ids) synced.add(id);
    },
    async getSettings() {
      return settings;
    },
    async saveSettings(next) {
      settings = { ...next };
    },
    async replaceAll(nextEvents, nextSettings) {
      events = [...nextEvents];
      synced.clear();
      settings = { ...nextSettings };
    },
  };
}

describe('validateSyncUrl', () => {
  it('accepts https and loopback http URLs and strips trailing slashes', () => {
    assert.equal(validateSyncUrl('https://sync.example.com:8787///'), 'https://sync.example.com:8787');
    assert.equal(validateSyncUrl('https://sync.example.com/japun/'), 'https://sync.example.com/japun');
    assert.equal(validateSyncUrl('http://localhost:8787/'), 'http://localhost:8787');
    assert.equal(validateSyncUrl('http://127.0.0.1:8787'), 'http://127.0.0.1:8787');
    assert.equal(validateSyncUrl('http://[::1]:8787/'), 'http://[::1]:8787');
  });

  it('rejects non-loopback http, bogus schemes, credentials, queries, and fragments', () => {
    const bad = [
      '',
      '   ',
      'http://sync.example.com:8787',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'ftp://sync.example.com',
      'https://user:pass@sync.example.com',
      'https://user@sync.example.com',
      'https://sync.example.com?foo=bar',
      'https://sync.example.com#section',
      'not a url',
    ];
    for (const url of bad) {
      assert.throws(() => validateSyncUrl(url), `Expected rejection for: ${url}`);
    }
  });
});

describe('validateReviewEvent', () => {
  it('accepts valid events and normalizes fields', () => {
    const valid = validateReviewEvent(makeEvent());
    assert.deepEqual(valid, makeEvent());
  });

  it('rejects malformed fields, unknown keys, out-of-range ratings/durations/timestamps', () => {
    assert.equal(validateReviewEvent(null), null);
    assert.equal(validateReviewEvent([]), null);
    assert.equal(validateReviewEvent(makeEvent({ rating: 0 as unknown as 1 })), null);
    assert.equal(validateReviewEvent(makeEvent({ rating: 5 as unknown as 4 })), null);
    assert.equal(validateReviewEvent(makeEvent({ mode: 'other' as unknown as 'writing' })), null);
    assert.equal(validateReviewEvent(makeEvent({ reviewedAt: 'not-a-date' })), null);
    assert.equal(validateReviewEvent(makeEvent({ reviewedAt: '9999-01-01T00:00:00.000Z' })), null);
    assert.equal(validateReviewEvent(makeEvent({ durationMs: -1 })), null);
    assert.equal(validateReviewEvent(makeEvent({ durationMs: 86_400_001 })), null);
    assert.equal(validateReviewEvent(makeEvent({ eventId: 'a'.repeat(129) })), null);
    assert.equal(validateReviewEvent(makeEvent({ itemId: '   ' })), null);
    assert.equal(validateReviewEvent({ ...makeEvent(), extraKey: 'injected' }), null);
    assert.equal(validateReviewEvent(JSON.parse('{"eventId":"e1","itemId":"i1","mode":"writing","rating":3,"durationMs":10,"reviewedAt":"2026-01-01T00:00:00Z","deviceId":"d1","__proto__":{"polluted":true}}')), null);
  });
});

describe('mergeWithDefaults & ID generators', () => {
  it('blocks prototype pollution, drops unknown keys, clamps numeric limits, and validates syncUrl', () => {
    const malicious = JSON.parse(
      JSON.stringify({
        dailyNewLimit: 9999,
        dailyReviewLimit: -50,
        writingRepsPerItem: 99,
        lastSyncedSeq: -5,
        syncUrl: 'javascript:alert(1)',
        extraField: 'drop-me',
        storyScores: {
          'Morning Train': 5,
          InvalidScore: 99,
          constructor: 3,
          prototype: 2,
        },
      }).replace('"Morning Train":5', '"__proto__":4,"Morning Train":5'),
    ) as Partial<UserSettings>;

    const merged = mergeWithDefaults(malicious);
    assert.equal(merged.dailyNewLimit, 40);
    assert.equal(merged.dailyReviewLimit, 5);
    assert.equal(merged.writingRepsPerItem, 10);
    assert.equal(merged.lastSyncedSeq, 0);
    assert.equal(merged.syncUrl, '');
    assert.equal(merged.showFurigana, true);
    assert.equal('extraField' in merged, false);
    assert.deepEqual(merged.storyScores, { 'Morning Train': 5 });
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(mergeWithDefaults({ showFurigana: false }).showFurigana, false);
    assert.equal(
      mergeWithDefaults({ showFurigana: 'yes' as unknown as boolean }).showFurigana,
      true,
    );
  });

  it('generates bounded non-empty device and event IDs', () => {
    const deviceId = createDeviceId();
    const eventId = createEventId(deviceId);
    assert.ok(deviceId.startsWith('dev-') && deviceId.length <= 128);
    assert.ok(eventId.startsWith(`${deviceId}-`) && eventId.length <= 128);
  });
});

describe('Backup export redaction & import validation', () => {
  it('redacts syncToken and syncUrl from exported JSON', () => {
    const settings: UserSettings = {
      ...buildDefaultSettings(),
      syncUrl: 'https://sync.example.com:8787',
      syncToken: 'super-secret-token',
    };
    const json = serializeBackup(settings, [makeEvent()]);
    assert.equal(json.includes('super-secret-token'), false);
    assert.equal(json.includes('sync.example.com'), false);
    const parsed = JSON.parse(json) as { settings: UserSettings };
    assert.equal(parsed.settings.syncUrl, '');
    assert.equal(parsed.settings.syncToken, '');
  });

  it('preserves local syncUrl and syncToken on import even if backup attempts hijack', () => {
    const current: UserSettings = {
      ...buildDefaultSettings(),
      syncUrl: 'https://my-server.example.com',
      syncToken: 'my-local-token',
    };
    const untrustedBackup = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-01-15T12:00:00.000Z',
      settings: {
        theme: 'dark',
        dailyNewLimit: 12,
        syncUrl: 'https://attacker.example.com',
        syncToken: 'attacker-token',
      },
      events: [makeEvent()],
    });
    const res = parseAndValidateBackup(untrustedBackup, current);
    assert.equal(res.events.length, 1);
    assert.equal(res.settings.theme, 'dark');
    assert.equal(res.settings.dailyNewLimit, 12);
    assert.equal(res.settings.syncUrl, 'https://my-server.example.com');
    assert.equal(res.settings.syncToken, 'my-local-token');
  });

  it('rejects wrong schemaVersion, oversized payloads, and corrupt events before bricking state', () => {
    const current = buildDefaultSettings();
    assert.throws(
      () => parseAndValidateBackup(JSON.stringify({ schemaVersion: 2, events: [] }), current),
      /schemaVersion/,
    );
    assert.throws(
      () => parseAndValidateBackup('x'.repeat(MAX_BACKUP_BYTES + 1), current),
      /10 MiB/,
    );
    const corrupt = JSON.stringify({
      schemaVersion: 1,
      events: [makeEvent({ reviewedAt: 'not-a-timestamp' })],
    });
    assert.throws(() => parseAndValidateBackup(corrupt, current), /Invalid review event/);
  });
});

describe('syncWithServer pagination, chunking & validation', () => {
  for (const mode of ['listening', 'speaking'] as const) {
    it(`leaves ${mode} pending on older servers and syncs other events immediately`, async () => {
      const settings = { ...buildDefaultSettings(), syncUrl: 'https://sync.example.com' };
      const event = makeEvent({ mode, eventId: mode });
      const adapter = createMemoryAdapter([event, makeEvent()], settings);
      const origFetch = globalThis.fetch;
      let supported = false;
      globalThis.fetch = async (url, init) => {
        if (String(url).endsWith('/health')) return Response.json({ ok: true, listening: true, [mode]: supported });
        if (String(url).includes('/sync/pull')) return Response.json({ latestSeq: 1, events: [] });
        const { events } = JSON.parse(String(init?.body)) as { events: ReviewEvent[] };
        assert.deepEqual(events.map(e => e.mode), [supported ? mode : 'recognition']);
        return Response.json({ accepted: 1 });
      };
      try {
        assert.equal((await syncWithServer(adapter, settings)).summary.deferred, 1);
        assert.deepEqual(await adapter.getUnsyncedEvents(), [event]);
        supported = true;
        assert.equal((await syncWithServer(adapter, settings)).summary.deferred, 0);
        assert.deepEqual(await adapter.getUnsyncedEvents(), []);
      } finally {
        globalThis.fetch = origFetch;
      }
    });
  }
  it('chunks pushes <= 500 events and follows paginated pulls while validating events', async () => {
    const initialEvents = Array.from({ length: 505 }, (_, i) =>
      makeEvent({ eventId: `local-${i}`, itemId: 'hira-a' }),
    );
    const settings: UserSettings = {
      ...buildDefaultSettings(),
      syncUrl: 'https://sync.example.com',
      syncToken: 'tok-123',
      lastSyncedSeq: 0,
    };
    const adapter = createMemoryAdapter(initialEvents, settings);
    const pushSizes: number[] = [];
    const pullUrls: string[] = [];

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/sync/push')) {
        const body = JSON.parse(String(init?.body)) as { events: ReviewEvent[] };
        pushSizes.push(body.events.length);
        return new Response(JSON.stringify({ accepted: body.events.length, duplicates: 0, latestSeq: 505 }), {
          status: 200,
        });
      }
      if (url.includes('/sync/pull')) {
        pullUrls.push(url);
        if (url.endsWith('since_seq=0')) {
          return new Response(
            JSON.stringify({
              events: [{ ...makeEvent({ eventId: 'remote-1' }), seq: 506 }],
              latestSeq: 507,
              hasMore: true,
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            events: [{ ...makeEvent({ eventId: 'remote-2' }), seq: 507 }],
            latestSeq: 507,
            hasMore: false,
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    try {
      const res = await syncWithServer(adapter, settings);
      assert.deepEqual(pushSizes, [500, 5]);
      assert.deepEqual(pullUrls, [
        'https://sync.example.com/sync/pull?listening=1&speaking=1&since_seq=0',
        'https://sync.example.com/sync/pull?listening=1&speaking=1&since_seq=506',
      ]);
      assert.equal(res.summary.pushed, 505);
      assert.equal(res.summary.pulled, 2);
      assert.equal(res.updatedSettings.lastSyncedSeq, 507);
      assert.ok(res.allEvents.some((e) => e.eventId === 'remote-1'));
      assert.ok(res.allEvents.some((e) => e.eventId === 'remote-2'));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('rejects malformed pulled events or non-integer latestSeq', async () => {
    const settings: UserSettings = {
      ...buildDefaultSettings(),
      syncUrl: 'https://sync.example.com',
      syncToken: 'tok-123',
    };
    const adapter = createMemoryAdapter([], settings);
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          events: [{ ...makeEvent({ reviewedAt: 'bad-date' }), seq: 1 }],
          latestSeq: 1,
          hasMore: false,
        }),
        { status: 200 },
      )) as typeof fetch;

    try {
      await assert.rejects(() => syncWithServer(adapter, settings), /Invalid pulled event/);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('study preference sync', () => {
  it('shares only learning preferences and preserves offline bookmark removals', () => {
    const initial = { ...buildDefaultSettings(), savedItems: ['abc'], kanaMixups: ['めぬ'], syncToken: 'secret' };
    const edited = patchSettings(initial, { savedItems: ['xyz'], dailyReviewLimit: 40 }, 1000);
    const prefs = sharedPreferences(edited);
    assert.equal(prefs.goalsChangedAt, 1000);
    assert.deepEqual(prefs.bookmarkChanges, { abc: -1000, xyz: 1000 });
    assert.equal(prefs.kanaMixups[0].mode, 'recognition');
    assert.equal(sharedPreferences(edited).kanaMixups[0].id, prefs.kanaMixups[0].id);
    assert.deepEqual(Object.keys(prefs).sort(), [
      'bookmarkChanges', 'dailyNewLimit', 'dailyPlan', 'dailyReviewLimit', 'goalsChangedAt', 'kanaMixups',
    ]);
  });

  it('keeps custom speaking targets local while the server lacks speaking support', async () => {
    const orig = globalThis.fetch;
    const settings = { ...buildDefaultSettings(), syncUrl: 'https://sync.example.com', syncToken: 'test' };
    settings.dailyPlan = { ...settings.dailyPlan!, focus: 'custom', speaking: 6 };
    const adapter = createMemoryAdapter([], settings);
    globalThis.fetch = async input => {
      if (String(input).endsWith('/health')) return Response.json({ ok: true, listening: true });
      assert.ok(String(input).includes('/sync/pull?'));
      return Response.json({ events: [], latestSeq: 0, preferences: true });
    };
    try {
      const { updatedSettings, summary } = await syncWithServer(adapter, settings);
      assert.equal(summary.preferences, false);
      assert.equal(updatedSettings.dailyPlan?.speaking, 6);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('requires both the preference capability and a token, and ignores unrelated response fields', async () => {
    const orig = globalThis.fetch;
    const settings = { ...buildDefaultSettings(), syncUrl: 'https://sync.example.com', syncToken: '' };
    const adapter = createMemoryAdapter([], settings);
    let posts = 0;
    globalThis.fetch = async (input, init) => {
      if (String(input).includes('/sync/pull?')) return Response.json({ events: [], latestSeq: 0, preferences: true });
      assert.equal(String(input), settings.syncUrl + '/sync/preferences');
      posts++;
      return Response.json({ ...JSON.parse(String(init?.body)), dailyReviewLimit: 53, theme: 'dark', syncToken: 'bad' });
    };
    try {
      const anonymous = await syncWithServer(adapter, settings);
      assert.equal(anonymous.summary.preferences, false);
      assert.equal(posts, 0);
      const auth = await syncWithServer(adapter, { ...settings, syncToken: 'secret' });
      assert.equal(posts, 1);
      assert.equal(auth.updatedSettings.dailyReviewLimit, 53);
      assert.equal(auth.updatedSettings.syncToken, 'secret');
      assert.equal(auth.updatedSettings.theme, 'system');
    } finally {
      globalThis.fetch = orig;
    }
  });
});
