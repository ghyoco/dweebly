import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createSyncServer, type SyncServerHandle } from '../src/app.ts';
import type { ReviewEvent, StoredReviewEvent } from '../src/types.ts';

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
): Promise<TestContext> {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'japun-sync-test-'));
  const handle = createSyncServer({
    syncDbPath: path.join(tempDir, 'sync.sqlite'),
    datasetWebPath: path.join(DATA_DIR, 'japun-web.json'),
    datasetSqlitePath: path.join(DATA_DIR, 'japun.sqlite'),
    syncApiToken,
    webDistDir,
    audioCacheDir,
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

describe('Ubuntu sync server', () => {
  it('serves /health, CORS headers, and /dataset/web', async () => {
    const { baseUrl } = await startTestServer();
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), '*');
    const health = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(health.ok, true);
    assert.equal(health.eventsCount, 0);
    assert.ok(Number(health.datasetItems) >= 470);
    assert.ok(Number(health.datasetStrokes) >= 500);

    const datasetRes = await fetch(`${baseUrl}/dataset/web`);
    assert.equal(datasetRes.status, 200);
    const bundle = (await datasetRes.json()) as { items: unknown[]; strokes: Record<string, unknown> };
    assert.equal(bundle.items.length, health.datasetItems);
    assert.equal(Object.keys(bundle.strokes).length, health.datasetStrokes);
  });

  it('pushes idempotently and pulls incrementally by since_seq', async () => {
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

    const pullAll = await fetch(`${baseUrl}/sync/pull?since_seq=0`);
    const allData = (await pullAll.json()) as { events: StoredReviewEvent[]; latestSeq: number };
    assert.equal(allData.latestSeq, 3);
    assert.equal(allData.events.length, 3);
    assert.equal(allData.events[2]?.skippedKnown, true);

    const pullInc = await fetch(`${baseUrl}/sync/pull?since_seq=2`);
    const incData = (await pullInc.json()) as { events: StoredReviewEvent[]; latestSeq: number };
    assert.equal(incData.latestSeq, 3);
    assert.equal(incData.events.length, 1);
    assert.equal(incData.events[0]?.eventId, 'ev-3');
    assert.equal(incData.events[0]?.seq, 3);
  });

  it('validates payloads and query params explicitly', async () => {
    const { baseUrl } = await startTestServer();
    const badPush = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ eventId: 'x', itemId: 'y', mode: 'invalid', rating: 9 }] }),
    });
    assert.equal(badPush.status, 400);

    const badPull = await fetch(`${baseUrl}/sync/pull?since_seq=-5`);
    assert.equal(badPull.status, 400);
  });

  it('enforces Bearer token auth when SYNC_API_TOKEN is set', async () => {
    const { baseUrl } = await startTestServer('secret-lan-token');
    const preflight = await fetch(`${baseUrl}/sync/pull`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);

    const noAuth = await fetch(`${baseUrl}/health`);
    assert.equal(noAuth.status, 401);

    const wrongAuth = await fetch(`${baseUrl}/health`, {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    assert.equal(wrongAuth.status, 401);

    const okAuth = await fetch(`${baseUrl}/health`, {
      headers: { Authorization: 'Bearer secret-lan-token' },
    });
    assert.equal(okAuth.status, 200);
  });

  it('serves static SPA routes without auth while protecting API routes and blocking traversal', async () => {
    const webDir = mkdtempSync(path.join(tmpdir(), 'japun-web-test-'));
    try {
      mkdirSync(path.join(webDir, '_expo'), { recursive: true });
      writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><html><body>Japun</body></html>');
      writeFileSync(path.join(webDir, '_expo', 'app.js'), 'console.log("ok");');
      const { baseUrl } = await startTestServer('secret-lan-token', webDir);

      const rootRes = await fetch(`${baseUrl}/`);
      assert.equal(rootRes.status, 200);
      assert.match(rootRes.headers.get('content-type') ?? '', /^text\/html/);
      assert.match(await rootRes.text(), /Japun/);

      const spaRes = await fetch(`${baseUrl}/write`);
      assert.equal(spaRes.status, 200);
      assert.match(spaRes.headers.get('content-type') ?? '', /^text\/html/);

      const jsRes = await fetch(`${baseUrl}/_expo/app.js`);
      assert.equal(jsRes.status, 200);
      assert.match(jsRes.headers.get('content-type') ?? '', /^application\/javascript/);

      const traversalRes = await fetch(`${baseUrl}/%2e%2e/secret.txt`);
      assert.ok(traversalRes.status === 403 || traversalRes.status === 404);

      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 401);

      const pullRes = await fetch(`${baseUrl}/sync/pull?since_seq=0`);
      assert.equal(pullRes.status, 401);
    } finally {
      rmSync(webDir, { recursive: true, force: true });
    }
  });

  it('serves cached padded MP3 neural TTS audio with byte-range support', async () => {
    const audioDir = mkdtempSync(path.join(tmpdir(), 'japun-audio-test-'));
    try {
      const { baseUrl } = await startTestServer('', undefined, audioDir);
      const badRes = await fetch(`${baseUrl}/audio?text=`);
      assert.equal(badRes.status, 400);

      const fullRes = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`);
      assert.equal(fullRes.status, 200);
      assert.equal(fullRes.headers.get('content-type'), 'audio/mpeg');
      assert.equal(fullRes.headers.get('accept-ranges'), 'bytes');
      const fullBuf = Buffer.from(await fullRes.arrayBuffer());
      assert.ok(fullBuf.length > 1000, `Expected MP3 > 1000 bytes, got ${fullBuf.length}`);

      const rangeRes = await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`, {
        headers: { Range: 'bytes=0-511' },
      });
      assert.equal(rangeRes.status, 206);
      assert.equal(rangeRes.headers.get('content-range'), `bytes 0-511/${fullBuf.length}`);
      const partBuf = Buffer.from(await rangeRes.arrayBuffer());
      assert.equal(partBuf.length, 512);
    } finally {
      rmSync(audioDir, { recursive: true, force: true });
    }
  });

  it('transcribes Japanese speech via /stt and gates silence immediately', async () => {
    const audioDir = mkdtempSync(path.join(tmpdir(), 'japun-stt-test-'));
    try {
      const { baseUrl } = await startTestServer('', undefined, audioDir);
      const statusRes = await fetch(`${baseUrl}/stt/status`);
      assert.equal(statusRes.status, 200);
      const status = (await statusRes.json()) as { available: boolean };
      assert.equal(status.available, true);

      const emptyRes = await fetch(`${baseUrl}/stt`, { method: 'POST', body: Buffer.alloc(10) });
      assert.equal(emptyRes.status, 400);

      // Build a 1-second silent 16kHz mono PCM WAV and verify instant silence gating
      const silenceSamples = 16000;
      const silenceWav = Buffer.alloc(44 + silenceSamples * 2);
      silenceWav.write('RIFF', 0);
      silenceWav.writeUInt32LE(36 + silenceSamples * 2, 4);
      silenceWav.write('WAVEfmt ', 8);
      silenceWav.writeUInt32LE(16, 16);
      silenceWav.writeUInt16LE(1, 20);
      silenceWav.writeUInt16LE(1, 22);
      silenceWav.writeUInt32LE(16000, 24);
      silenceWav.writeUInt32LE(32000, 28);
      silenceWav.writeUInt16LE(2, 32);
      silenceWav.writeUInt16LE(16, 34);
      silenceWav.write('data', 36);
      silenceWav.writeUInt32LE(silenceSamples * 2, 40);

      const silentRes = await fetch(`${baseUrl}/stt?mode=kana`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: silenceWav,
      });
      assert.equal(silentRes.status, 200);
      assert.deepEqual(await silentRes.json(), { text: '', alternatives: [], noSpeech: true });

      // Round-trip real Japanese TTS audio (word + single kana) through /stt
      const wordAudio = Buffer.from(await (await fetch(`${baseUrl}/audio?text=${encodeURIComponent('がっこう')}`)).arrayBuffer());
      const wordRes = await fetch(`${baseUrl}/stt?mode=word`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/mpeg' },
        body: wordAudio,
      });
      assert.equal(wordRes.status, 200);
      const wordJson = (await wordRes.json()) as { text: string; alternatives: string[]; noSpeech: boolean };
      assert.equal(wordJson.noSpeech, false);
      assert.ok(wordJson.alternatives.some((t) => /学校|がっこう/.test(t)), `Unexpected: ${JSON.stringify(wordJson)}`);

      const kanaAudio = Buffer.from(await (await fetch(`${baseUrl}/audio?text=${encodeURIComponent('あ')}`)).arrayBuffer());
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
});
