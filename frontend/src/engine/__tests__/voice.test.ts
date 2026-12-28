import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeRms, encodePcmWav16k, normalizeLevel } from '../../audio/wavEncode';
import { createVadTracker, extractWebTranscripts } from '../../audio/recognition';

describe('Voice audio encoding & recognition helpers', () => {
  it('encodes 48kHz mono Float32 chunks into a valid 16kHz 16-bit mono PCM WAV', () => {
    const tone = new Float32Array(4800); // 100ms at 48kHz
    for (let i = 0; i < tone.length; i++) tone[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
    const wav = encodePcmWav16k([tone], 48000);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
    assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
    assert.equal(String.fromCharCode(...wav.slice(12, 16)), 'fmt ');
    assert.equal(view.getUint16(20, true), 1); // PCM
    assert.equal(view.getUint16(22, true), 1); // mono
    assert.equal(view.getUint32(24, true), 16000); // 16kHz
    assert.equal(view.getUint16(34, true), 16); // 16-bit
    assert.equal(view.getUint32(40, true), 1600 * 2); // 100ms @ 16kHz = 1600 samples
    assert.equal(wav.byteLength, 44 + 3200);
    assert.ok(computeRms(tone) > 0.3);
    assert.ok(normalizeLevel(computeRms(tone)) > 0.8);
    assert.equal(normalizeLevel(0), 0);
  });

  it('ignores empty initial Web Speech results and deduplicates alternatives', () => {
    const empty = extractWebTranscripts([{ isFinal: false, length: 1, 0: { transcript: '   ' } }]);
    assert.deepEqual(empty, { transcripts: [], isFinal: false });

    const multi = extractWebTranscripts([
      {
        isFinal: true,
        length: 3,
        0: { transcript: ' 気 ' },
        1: { transcript: '木' },
        2: { transcript: '気' },
      },
    ]);
    assert.deepEqual(multi, { transcripts: ['気', '木'], isFinal: true });
  });

  it('tracks speech onset, auto-stops after trailing silence, and flags silent microphones', () => {
    const silent = createVadTracker(0);
    assert.equal(silent.update(0.0005, 1000), 'continue');
    assert.equal(silent.update(0.0005, 8100), 'done');
    assert.equal(silent.isSilent(), true);

    const speech = createVadTracker(0);
    assert.equal(speech.update(0.002, 100), 'continue');
    assert.equal(speech.update(0.04, 200), 'continue');
    assert.equal(speech.update(0.05, 250), 'continue'); // speech onset at 250ms
    assert.equal(speech.update(0.04, 600), 'continue');
    assert.equal(speech.update(0.004, 1000), 'continue'); // only 400ms trailing silence
    assert.equal(speech.update(0.004, 1500), 'done'); // 900ms trailing silence -> finalize
    assert.equal(speech.isSilent(), false);
  });
});
