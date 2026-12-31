import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { once } from 'node:events';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createSyncServer, type SyncServerConfig, type SyncServerHandle } from '../src/app.ts';
import { createRateLimiter, normalizeClientIp } from '../src/rateLimit.ts';
import { parseByteRange } from '../src/ttsAudio.ts';
import type { ReviewEvent, StoredReviewEvent } from '../src/types.ts';

const execFileAsync = promisify(execFile);
const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(TEST_DIR, '../data');

interface TestContext {
  baseUrl: string;
  handle: SyncServerHandle;
  tempDir: string;
}

const activeContexts: TestContext[] = [];

async function startTestServer(
  syncApiToken = '',
  webDistDir?: string,
  audioCacheDir?: string,
  extraConfig?: Partial<SyncServerConfig>,
): Promise<TestContext> {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'japun-sync-test-'));
  const handle = createSyncServer({
    syncDbPath: path.join(tempDir, 'sync.sqlite'),
    datasetWebPath: path.join(DATA_DIR, 'japun-web.json'),
    datasetSqlitePath: path.join(DATA_DIR, 'japun.sqlite'),
    syncApiToken,
    webDistDir,
    audioCacheDir,
    ...extraConfig,
  });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
  const { port } = handle.server.address() as AddressInfo;
  const ctx: TestContext = { baseUrl: `http://127.0.0.1:${port}`, handle, tempDir };
  activeContexts.push(ctx);
  return ctx;
}

afterEach(async () => {
  while (activeContexts.length > 0) {
    const ctx = activeContexts.pop()!;
    await ctx.handle.close();
    rmSync(ctx.tempDir, { recursive: true, force: true });
  }
});

function sampleEvent(eventId: string, itemId: string, deviceId = 'ipad-1'): ReviewEvent {
  return {
    eventId,
    itemId,
    mode: 'writing',
    rating: 3,
    durationMs: 4200,
    reviewedAt: '2026-12-25T02:00:00.000Z',
    deviceId,
    skippedKnown: false,
  };
}

function buildSilentWav(seconds: number) {
  const samples = Math.floor(16000 * seconds);
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

describe('Ubuntu sync server', () => {
  it('protects preferences and disables the endpoint on tokenless servers', async () => {
    const open = await startTestServer();
    const auth = await startTestServer('secret');
    const url = '/sync/preferences';
    const request = { method: 'POST', body: '{}' };
    assert.equal((await fetch(open.baseUrl + url, request)).status, 404);
    assert.equal((await fetch(auth.baseUrl + url, request)).status, 401);
    const headers = { Authorization: 'Bearer secret' };
    assert.equal((await fetch(auth.baseUrl + url, { ...request, headers })).status, 400);
  });

  it('merges offline bookmarks and mix-ups without overwriting newer goals or leaking device settings', async () => {
    const { baseUrl } = await startTestServer('secret');
    const sync = async (body: object) => {
      const res = await fetch(baseUrl + '/sync/preferences', {
        method: 'POST', headers: { Authorization: 'Bearer secret' }, body: JSON.stringify(body),
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    const first = { id: '1760000000000-a', mode: 'listening', pair: 'あい' };
    const second = { id: '1760000000000-b', mode: 'recognition', pair: 'めぬ' };
    const base = { dailyPlan: null, dailyNewLimit: 5, dailyReviewLimit: 8, goalsChangedAt: 3 };
    const original = { ...base, bookmarkChanges: { a: 12, b: 14 }, kanaMixups: [first] };
    assert.deepEqual(await sync({ ...original, syncToken: 'private', theme: 'dark' }), original);
    const other = { ...base, goalsChangedAt: 1, dailyNewLimit: 6, bookmarkChanges: { a: -15, c: 22 }, kanaMixups: [second] };
    const expected = { ...base, bookmarkChanges: { a: -15, b: 14, c: 22 }, kanaMixups: [first, second] };
    assert.deepEqual(await sync(other), expected);
    assert.deepEqual(await sync(original), expected);
    const dailyPlan = { script: 'hiragana', focus: 'custom', recognition: 1, listening: 2, writing: 0,
      mistakes: 0, vocabulary: 0, speaking: 3 };
    const custom = { ...expected, dailyPlan, goalsChangedAt: 4 };
    assert.deepEqual(await sync(custom), custom);
    assert.deepEqual(await sync(original), custom);
  });

  it('syncs speaking separately and hides it from clients with older review modes', async () => {
    const { baseUrl } = await startTestServer();
    const events = [sampleEvent('read', 'hiragana-001'), sampleEvent('say', 'hiragana-001')]
      .map((event, i) => ({ ...event, mode: i ? 'speaking' : 'recognition' }));
    const push = await fetch(baseUrl + '/sync/push', { method: 'POST', body: JSON.stringify({ events }) });
    assert.equal(push.status, 200);
    const pull = async (query: string) => (await fetch(baseUrl + '/sync/pull?since_seq=0&' + query)).json() as
      Promise<{ events: StoredReviewEvent[] }>;
    assert.deepEqual((await pull('listening=1')).events.map(e => e.mode), ['recognition']);
    assert.deepEqual((await pull('listening=1&speaking=1')).events.map(e => e.mode), ['recognition', 'speaking']);
    const health = await (await fetch(baseUrl + '/health')).json() as { speaking: boolean };
    assert.equal(health.speaking, true);
  });

  it('preserves listening in opt-in pulls and lets older readers pass listening-only ranges', async () => {
    const { baseUrl } = await startTestServer();
    const batch = [
      sampleEvent('old', 'hiragana-001'),
      { ...sampleEvent('new', 'combo:きゃ'), mode: 'listening' },
    ];
    const push = await fetch(`${baseUrl}/sync/push`, { method: 'POST', body: JSON.stringify({ events: batch }) });
    assert.equal(push.status, 200);
    const pull = async (query: string) => (await fetch(`${baseUrl}/sync/pull?${query}`)).json();
    assert.deepEqual(await pull('since_seq=1'), { latestSeq: 2, events: [], hasMore: false });
    const page = await pull('listening=1&since_seq=0') as { events: StoredReviewEvent[] };
    assert.deepEqual(page.events, batch.map((event, i) => ({ ...event, seq: i + 1 })));
    const health = await (await fetch(`${baseUrl}/health`)).json() as { listening: boolean };
    assert.equal(health.listening, true);
  });
  it('serves /health, /dataset/web, HEAD, security headers, and strict CORS', async () => {
    const { baseUrl, handle } = await startTestServer('', undefined, undefined, {
      allowedOrigins: ['https://trusted.example'],
    });
    assert.equal(handle.server.headersTimeout, 10_000);
    assert.equal(handle.server.requestTimeout, 30_000);
    assert.equal(handle.server.maxConnections, 128);

    const healthRes = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://evil.example', 'X-Forwarded-Proto': 'https' },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), null);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(healthRes.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.match(healthRes.headers.get('permissions-policy') ?? '', /microphone=\(self\)/);
    assert.match(healthRes.headers.get('strict-transport-security') ?? '', /max-age=31536000/);

    const allowedCors = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://trusted.example' },
    });
    assert.equal(allowedCors.headers.get('access-control-allow-origin'), 'https://trusted.example');
    assert.equal(allowedCors.headers.get('vary'), 'Origin');

    const headHealth = await fetch(`${baseUrl}/health`, { method: 'HEAD' });
    assert.equal(headHealth.status, 200);
    assert.equal(await headHealth.text(), '');

    const health = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(health.ok, true);
    assert.equal(health.eventsCount, 0);
    assert.ok(Number(health.datasetItems) >= 470);
    assert.ok(Number(health.datasetStrokes) >= 500);

    const headDataset = await fetch(`${baseUrl}/dataset/web`, { method: 'HEAD' });
    assert.equal(headDataset.status, 200);
    assert.ok(Number(headDataset.headers.get('content-length')) > 100_000);

    const datasetRes = await fetch(`${baseUrl}/dataset/web`);
    assert.equal(datasetRes.status, 200);
    const bundle = (await datasetRes.json()) as { items: unknown[]; strokes: Record<string, unknown> };
    assert.equal(bundle.items.length, health.datasetItems);
    assert.equal(Object.keys(bundle.strokes).length, health.datasetStrokes);
  });

  it('pushes idempotently and pulls incrementally with pagination', async () => {
    const { baseUrl } = await startTestServer();
    const batch1 = [
      sampleEvent('ev-1', 'hiragana-001', 'iphone'),
      sampleEvent('ev-2', 'n5-001', 'ipad'),
    ];
    const push1 = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: batch1 }),
    });
    assert.equal(push1.status, 200);
    assert.deepEqual(await push1.json(), { accepted: 2, duplicates: 0, latestSeq: 2 });

    const push2 = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [batch1[0], { ...sampleEvent('ev-3', 'n5-002', 'ipad'), skippedKnown: true }],
      }),
    });
    assert.equal(push2.status, 200);
    assert.deepEqual(await push2.json(), { accepted: 1, duplicates: 1, latestSeq: 3 });

    const page1 = await fetch(`${baseUrl}/sync/pull?since_seq=0&limit=2`);
    const page1Data = (await page1.json()) as {
      events: StoredReviewEvent[];
      latestSeq: number;
      hasMore: boolean;
    };
    assert.equal(page1Data.latestSeq, 3);
    assert.equal(page1Data.events.length, 2);
    assert.equal(page1Data.hasMore, true);

    const page2 = await fetch(`${baseUrl}/sync/pull?since_seq=2&limit=2`);
    const page2Data = (await page2.json()) as {
      events: StoredReviewEvent[];
      latestSeq: number;
      hasMore: boolean;
    };
    assert.equal(page2Data.latestSeq, 3);
    assert.equal(page2Data.events.length, 1);
    assert.equal(page2Data.events[0]?.eventId, 'ev-3');
    assert.equal(page2Data.events[0]?.skippedKnown, true);
    assert.equal(page2Data.hasMore, false);
  });

  it('validates push bounds, timestamps, pull limits, and 413 body cap', async () => {
    const { baseUrl } = await startTestServer();
    const badMode = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ eventId: 'x', itemId: 'y', mode: 'invalid', rating: 9 }] }),
    });
    assert.equal(badMode.status, 400);

    const tooMany = Array.from({ length: 501 }, (_, i) => sampleEvent(`ev-${i}`, 'hiragana-001'));
    const resTooMany = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: tooMany }),
    });
    assert.equal(resTooMany.status, 400);

    const oversizedField = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [sampleEvent('e'.repeat(129), 'hiragana-001')] }),
    });
    assert.equal(oversizedField.status, 400);

    const badDate = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ ...sampleEvent('ev-d', 'hiragana-001'), reviewedAt: 'not-a-date' }] }),
    });
    assert.equal(badDate.status, 400);

    const hugeDuration = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ ...sampleEvent('ev-dur', 'hiragana-001'), durationMs: 99_999_999 }] }),
    });
    assert.equal(hugeDuration.status, 400);

    const bigBody = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'x'.repeat(1024 * 1024 + 10),
    });
    assert.equal(bigBody.status, 413);

    const badPullSeq = await fetch(`${baseUrl}/sync/pull?since_seq=-5`);
    assert.equal(badPullSeq.status, 400);

    const badPullLimit = await fetch(`${baseUrl}/sync/pull?limit=5000`);
    assert.equal(badPullLimit.status, 400);
  });

  it('enforces Bearer auth, brute-force 429 lockout, and /stt/status gating', async () => {
    const { baseUrl } = await startTestServer('secret-lan-token', undefined, undefined, {
      authFailureLimit: { windowMs: 60_000, maxRequests: 3 },
    });
    const preflight = await fetch(`${baseUrl}/sync/pull`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);

    // /stt/status returns 200 { available: false } without auth (no 401 noise, never trips limiter)
    for (let i = 0; i < 5; i += 1) {
      const statusAnon = await fetch(`${baseUrl}/stt/status`, {
        headers: { 'X-Forwarded-For': '198.51.100.30' },
      });
      assert.equal(statusAnon.status, 200);
      assert.deepEqual(await statusAnon.json(), { available: false });
    }

    // Repeated invalid Bearer tokens on /stt/status trip the auth brute-force limiter (429)
    const badStt1 = await fetch(`${baseUrl}/stt/status`, {
      headers: { Authorization: 'Bearer guess-1', 'X-Forwarded-For': '198.51.100.30' },
    });
    assert.equal(badStt1.status, 200);
    assert.deepEqual(await badStt1.json(), { available: false });

    const badStt2 = await fetch(`${baseUrl}/stt/status`, {
      headers: { Authorization: 'Bearer guess-2', 'X-Forwarded-For': '198.51.100.30' },
    });
    assert.equal(badStt2.status, 200);
    assert.deepEqual(await badStt2.json(), { available: false });

    const badStt3 = await fetch(`${baseUrl}/stt/status`, {
      headers: { Authorization: 'Bearer guess-3', 'X-Forwarded-For': '198.51.100.30' },
    });
    assert.equal(badStt3.status, 429);
    assert.ok(Number(badStt3.headers.get('retry-after')) >= 1);

    // Once locked out, even a valid Bearer token from that IP is rejected with 429
    const lockedStt = await fetch(`${baseUrl}/stt/status`, {
      headers: { Authorization: 'Bearer secret-lan-token', 'X-Forwarded-For': '198.51.100.30' },
    });
    assert.equal(lockedStt.status, 429);

    const statusAuth = await fetch(`${baseUrl}/stt/status`, {
      headers: { Authorization: 'Bearer secret-lan-token', 'X-Forwarded-For': '198.51.100.20' },
    });
    assert.equal(statusAuth.status, 200);
    assert.deepEqual(await statusAuth.json(), { available: true });

    // POST /stt requires auth
    const sttNoAuth = await fetch(`${baseUrl}/stt`, {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.10' },
      body: buildSilentWav(0.5),
    });
    assert.equal(sttNoAuth.status, 401);

    // Auth brute-force limiter locks out after 3 failures from same IP
    const f2 = await fetch(`${baseUrl}/health`, {
      headers: { Authorization: 'Bearer wrong-1', 'X-Forwarded-For': '198.51.100.10' },
    });
    assert.equal(f2.status, 401);
    const f3 = await fetch(`${baseUrl}/health`, {
      headers: { Authorization: 'Bearer wrong-2', 'X-Forwarded-For': '198.51.100.10' },
    });
    assert.equal(f3.status, 429);
    assert.ok(Number(f3.headers.get('retry-after')) >= 1);

    // Valid token from another IP still succeeds
    const okAuth = await fetch(`${baseUrl}/health`, {
      headers: { Authorization: 'Bearer secret-lan-token', 'X-Forwarded-For': '198.51.100.20' },
    });
    assert.equal(okAuth.status, 200);
  });

  it('serves static SPA with CSP, HEAD, 405 on wrong methods, and blocks symlink/dotfile/null-byte', async () => {
    const webDir = mkdtempSync(path.join(tmpdir(), 'japun-web-test-'));
    const secretOutside = path.join(tmpdir(), `japun-outside-${Date.now()}.txt`);
    try {
      writeFileSync(secretOutside, 'TOP_SECRET');
      mkdirSync(path.join(webDir, '_expo'), { recursive: true });
      writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><html><body>Japun</body></html>');
      writeFileSync(path.join(webDir, '_expo', 'app.js'), 'console.log("ok");');
      writeFileSync(path.join(webDir, '.env'), 'LEAK=1');
      writeFileSync(path.join(webDir, 'metadata.json'), '{}');
      writeFileSync(path.join(webDir, 'app.js.map'), '{}');
      symlinkSync(secretOutside, path.join(webDir, 'leak.txt'));

      const { baseUrl } = await startTestServer('secret-lan-token', webDir);

      const rootRes = await fetch(`${baseUrl}/`);
      assert.equal(rootRes.status, 200);
      assert.match(rootRes.headers.get('content-security-policy') ?? '', /script-src 'self'/);
      assert.match(rootRes.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
      assert.match(await rootRes.text(), /Japun/);

      const headRoot = await fetch(`${baseUrl}/`, { method: 'HEAD' });
      assert.equal(headRoot.status, 200);
      assert.equal(await headRoot.text(), '');

      const spaRes = await fetch(`${baseUrl}/write`);
      assert.equal(spaRes.status, 200);

      const jsRes = await fetch(`${baseUrl}/_expo/app.js`);
      assert.equal(jsRes.status, 200);
      assert.equal(jsRes.headers.get('content-security-policy'), null);

      const traversalRes = await fetch(`${baseUrl}/%2e%2e/secret.txt`);
      assert.ok(traversalRes.status === 403 || traversalRes.status === 404);

      const symlinkRes = await fetch(`${baseUrl}/leak.txt`);
      assert.equal(symlinkRes.status, 404);

      const dotfileRes = await fetch(`${baseUrl}/.env`);
      assert.equal(dotfileRes.status, 404);

      const metaRes = await fetch(`${baseUrl}/metadata.json`);
      assert.equal(metaRes.status, 404);

      const mapRes = await fetch(`${baseUrl}/app.js.map`);
      assert.equal(mapRes.status, 404);

      const nullByteRes = await fetch(`${baseUrl}/index.html%00`);
      assert.equal(nullByteRes.status, 400);

      // Wrong methods return 405, unknown API prefixes return 404 (never SPA HTML)
      const wrongMethod = await fetch(`${baseUrl}/stt`, {
        method: 'GET',
        headers: { Authorization: 'Bearer secret-lan-token' },
      });
      assert.equal(wrongMethod.status, 405);
      assert.equal(wrongMethod.headers.get('allow'), 'POST');

      const unknownApi = await fetch(`${baseUrl}/sync/nonexistent`, {
        headers: { Authorization: 'Bearer secret-lan-token' },
      });
      assert.equal(unknownApi.status, 404);
    } finally {
      rmSync(webDir, { recursive: true, force: true });
      rmSync(secretOutside, { force: true });
    }
  });

  it('serves cached padded MP3 audio with HEAD, standard & suffix Range, and rejects invalid Range', async () => {
    const audioDir = mkdtempSync(path.join(tmpdir(), 'japun-audio-test-'));
    try {
      const { baseUrl } = await startTestServer('', undefined, audioDir);
      const badRes = await fetch(`${baseUrl}/audio?text=`);
      assert.equal(badRes.status, 400);

      const fullRes = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`);
      assert.equal(fullRes.status, 200);
      assert.equal(fullRes.headers.get('content-type'), 'audio/mpeg');
      const fullBuf = Buffer.from(await fullRes.arrayBuffer());
      assert.ok(fullBuf.length > 1000);

      const headAudio = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`, {
        method: 'HEAD',
      });
      assert.equal(headAudio.status, 200);
      assert.equal(Number(headAudio.headers.get('content-length')), fullBuf.length);
      assert.equal(await headAudio.text(), '');

      const rangeRes = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`, {
        headers: { Range: 'bytes=0-511' },
      });
      assert.equal(rangeRes.status, 206);
      assert.equal(rangeRes.headers.get('content-range'), `bytes 0-511/${fullBuf.length}`);
      assert.equal((await rangeRes.arrayBuffer()).byteLength, 512);

      const suffixRes = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`, {
        headers: { Range: 'bytes=-100' },
      });
      assert.equal(suffixRes.status, 206);
      assert.equal(
        suffixRes.headers.get('content-range'),
        `bytes ${fullBuf.length - 100}-${fullBuf.length - 1}/${fullBuf.length}`,
      );
      assert.equal((await suffixRes.arrayBuffer()).byteLength, 100);

      const invalidRange = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`, {
        headers: { Range: 'bytes=-' },
      });
      assert.equal(invalidRange.status, 416);
      assert.equal(parseByteRange('bytes=-', 1000), null);
    } finally {
      rmSync(audioDir, { recursive: true, force: true });
    }
  });

  it('uses rightmost X-Forwarded-For, normalizes IPv6 /64, caps buckets, and enforces global cold-miss limit', async () => {
    assert.equal(normalizeClientIp('::ffff:203.0.113.10'), '203.0.113.10');
    assert.equal(normalizeClientIp('2001:db8:1:2::1'), '2001:0db8:0001:0002/64');
    assert.equal(normalizeClientIp('2001:db8:1:2::ffff'), '2001:0db8:0001:0002/64');

    // Bucket cap prevents unbounded memory growth under distinct active IPs
    const bounded = createRateLimiter({ windowMs: 60_000, maxRequests: 1, maxBuckets: 3 });
    for (let i = 0; i < 20; i += 1) {
      assert.equal(bounded(`198.51.100.${i}`).allowed, true);
    }

    const audioDir = mkdtempSync(path.join(tmpdir(), 'japun-audio-rate-'));
    try {
      const { baseUrl } = await startTestServer('', undefined, audioDir, {
        audioRateLimit: { windowMs: 60_000, maxRequests: 2 },
        audioGlobalMissRateLimit: { windowMs: 60_000, maxRequests: 1 },
      });
      const unlisted = `${baseUrl}/audio?text=${encodeURIComponent('not-in-japun-dataset')}`;
      // Changing leftmost spoofed IP does NOT bypass limit when rightmost proxy IP matches
      const r1 = await fetch(unlisted, { headers: { 'X-Forwarded-For': '1.1.1.1, 203.0.113.10' } });
      const r2 = await fetch(unlisted, { headers: { 'X-Forwarded-For': '2.2.2.2, ::ffff:203.0.113.10' } });
      const r3 = await fetch(unlisted, { headers: { 'X-Forwarded-For': '3.3.3.3, 203.0.113.10' } });
      assert.equal(r1.status, 404);
      assert.equal(r2.status, 404);
      assert.equal(r3.status, 429);
      assert.ok(Number(r3.headers.get('retry-after')) >= 1);

      // IPv6 /64 rotation shares one bucket
      const v6a = await fetch(unlisted, { headers: { 'X-Forwarded-For': '2001:db8:abcd:1::1' } });
      const v6b = await fetch(unlisted, { headers: { 'X-Forwarded-For': '2001:db8:abcd:1::2' } });
      const v6c = await fetch(unlisted, { headers: { 'X-Forwarded-For': '2001:db8:abcd:1::3' } });
      assert.equal(v6a.status, 404);
      assert.equal(v6b.status, 404);
      assert.equal(v6c.status, 429);

      // Global cold-miss limit caps new TTS syntheses across distinct IPs while cache hits remain fast
      const miss1 = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`, {
        headers: { 'X-Forwarded-For': '198.51.100.1' },
      });
      assert.equal(miss1.status, 200);
      const cacheHit = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`, {
        headers: { 'X-Forwarded-For': '198.51.100.2' },
      });
      assert.equal(cacheHit.status, 200);
      const miss2 = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('い')}`, {
        headers: { 'X-Forwarded-For': '198.51.100.3' },
      });
      assert.equal(miss2.status, 429);
    } finally {
      rmSync(audioDir, { recursive: true, force: true });
    }
  });

  it('caps concurrent /audio cold-cache synthesis queue with 503 Retry-After', async () => {
    const audioDir = mkdtempSync(path.join(tmpdir(), 'japun-audio-conc-'));
    try {
      const { baseUrl } = await startTestServer('', undefined, audioDir, {
        audioMaxConcurrent: 1,
        audioMaxWaitQueue: 0,
      });
      const [c1, c2] = await Promise.all([
        fetch(`${baseUrl}/audio?text=${encodeURIComponent('う')}`, {
          headers: { 'X-Forwarded-For': '198.51.100.41' },
        }),
        fetch(`${baseUrl}/audio?text=${encodeURIComponent('え')}`, {
          headers: { 'X-Forwarded-For': '198.51.100.42' },
        }),
      ]);
      const statuses = [c1.status, c2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 503]);
      const busy = c1.status === 503 ? c1 : c2;
      assert.equal(busy.headers.get('retry-after'), '5');
    } finally {
      rmSync(audioDir, { recursive: true, force: true });
    }
  });

  it('evicts oldest cached .mp3 files when audioCacheMaxBytes is exceeded', async () => {
    const audioDir = mkdtempSync(path.join(tmpdir(), 'japun-audio-cap-'));
    try {
      const oldest = path.join(audioDir, 'oldest.mp3');
      const middle = path.join(audioDir, 'middle.mp3');
      writeFileSync(oldest, Buffer.alloc(30_000, 1));
      writeFileSync(middle, Buffer.alloc(30_000, 2));
      utimesSync(oldest, new Date(1_000_000), new Date(1_000_000));
      utimesSync(middle, new Date(2_000_000), new Date(2_000_000));

      const { baseUrl } = await startTestServer('', undefined, audioDir, {
        audioCacheMaxBytes: 50_000,
      });
      const res = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`);
      assert.equal(res.status, 200);

      const remaining = readdirSync(audioDir).filter((f) => f.endsWith('.mp3'));
      assert.ok(!remaining.includes('oldest.mp3'), 'Expected oldest.mp3 to be evicted');
      const totalBytes = remaining.reduce((sum, f) => sum + statSync(path.join(audioDir, f)).size, 0);
      assert.ok(totalBytes <= 50_000, `Expected cache <= 50000 bytes, got ${totalBytes}`);
    } finally {
      rmSync(audioDir, { recursive: true, force: true });
    }
  });

  it('hardens /stt against invalid formats, oversized uploads, duration bombs, rate limits, and queue overflow', async () => {
    const { baseUrl, handle } = await startTestServer('', undefined, undefined, {
      sttRateLimit: { windowMs: 60_000, maxRequests: 6 },
      sttMaxQueue: 1,
    });

    // Reject playlist/non-audio magic bytes before ffmpeg without leaking paths
    const playlist = Buffer.from('#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:10.0,\nfile:///etc/passwd\n'.padEnd(64, ' '));
    const badMagic = await fetch(`${baseUrl}/stt`, { method: 'POST', body: playlist });
    assert.equal(badMagic.status, 400);
    const badMagicJson = (await badMagic.json()) as { error: string };
    assert.equal(badMagicJson.error, 'Unsupported audio format');

    // Reject >1 MiB upload with 413
    const tooBig = await fetch(`${baseUrl}/stt`, {
      method: 'POST',
      body: Buffer.alloc(1024 * 1024 + 64),
    });
    assert.equal(tooBig.status, 413);

    // Duration bomb (>15s WAV) rejected cleanly or truncated to <=15s without error/OOM
    const longWav = buildSilentWav(18); // ~576 KB (> MAX_WAV_BYTES -> ffmpeg caps at 15s)
    const longRes = await fetch(`${baseUrl}/stt?mode=kana`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: longWav,
    });
    assert.equal(longRes.status, 200);
    assert.deepEqual(await longRes.json(), { text: '', alternatives: [], noSpeech: true });

    // Hold the first upload open until the server responds to the second.
    const accepted = once(handle.server, 'request');
    const upload = request(baseUrl + '/stt?mode=kana', { method: 'POST' });
    const response = once(upload, 'response');
    const wav = buildSilentWav(1);
    upload.write(wav.subarray(0, 44));
    await accepted;
    try {
      const busy = await fetch(baseUrl + '/stt?mode=kana', { method: 'POST', body: wav });
      assert.equal(busy.status, 503);
      assert.equal(busy.headers.get('retry-after'), '5');
    } finally {
      upload.end(wav.subarray(44));
    }
    const [done] = await response;
    done.resume();
    assert.equal(done.statusCode, 200);

    // Rate limit triggers 429 after 6 requests from same IP
    const r6 = await fetch(`${baseUrl}/stt`, { method: 'POST', body: Buffer.alloc(10) });
    assert.equal(r6.status, 400);
    const r7 = await fetch(`${baseUrl}/stt`, { method: 'POST', body: Buffer.alloc(10) });
    assert.equal(r7.status, 429);
    assert.ok(Number(r7.headers.get('retry-after')) >= 1);
  });

  it('transcribes Japanese speech via /stt and gates silence immediately', async () => {
    const audioDir = mkdtempSync(path.join(tmpdir(), 'japun-stt-test-'));
    try {
      const { baseUrl } = await startTestServer('', undefined, audioDir);
      const statusRes = await fetch(`${baseUrl}/stt/status`);
      assert.equal(statusRes.status, 200);
      assert.deepEqual(await statusRes.json(), { available: true });

      const silentRes = await fetch(`${baseUrl}/stt?mode=kana`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: buildSilentWav(1),
      });
      assert.equal(silentRes.status, 200);
      assert.deepEqual(await silentRes.json(), { text: '', alternatives: [], noSpeech: true });

      const wordAudio = Buffer.from(
        await (await fetch(`${baseUrl}/audio?text=${encodeURIComponent('がっこう')}`)).arrayBuffer(),
      );
      const wordRes = await fetch(`${baseUrl}/stt?mode=word`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/mpeg' },
        body: wordAudio,
      });
      assert.equal(wordRes.status, 200);
      const wordJson = (await wordRes.json()) as { text: string; alternatives: string[]; noSpeech: boolean };
      assert.equal(wordJson.noSpeech, false);
      assert.ok(wordJson.alternatives.some((t) => /学校|がっこう/.test(t)), `Unexpected: ${JSON.stringify(wordJson)}`);

      const kanaAudio = Buffer.from(
        await (await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`)).arrayBuffer(),
      );
      const kanaRes = await fetch(`${baseUrl}/stt?mode=kana`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/mpeg' },
        body: kanaAudio,
      });
      assert.equal(kanaRes.status, 200);
      const kanaJson = (await kanaRes.json()) as { text: string; alternatives: string[]; noSpeech: boolean };
      assert.equal(kanaJson.noSpeech, false);
      assert.ok(kanaJson.alternatives.some((t) => /^あ[。、]?$/.test(t)), `Unexpected: ${JSON.stringify(kanaJson)}`);
    } finally {
      rmSync(audioDir, { recursive: true, force: true });
    }
  });

  it('refuses to start server.ts when SYNC_API_TOKEN is empty without ALLOW_INSECURE_NO_AUTH', async () => {
    await assert.rejects(
      execFileAsync('node', ['src/server.ts'], {
        cwd: path.resolve(TEST_DIR, '..'),
        env: { PATH: process.env.PATH ?? '', SYNC_API_TOKEN: '' },
        timeout: 5_000,
      }),
      (err: { code?: number; stderr?: string }) =>
        err.code === 1 && /Refusing to start: SYNC_API_TOKEN is empty/.test(err.stderr ?? ''),
    );
  });
});
