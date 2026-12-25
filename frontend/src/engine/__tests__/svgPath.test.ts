import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSvgPath,
  resamplePolyline,
  polylineLength,
  computeBounds,
  samplePathAtProgress,
  slicePathByProgress,
} from '../index';

// Authentic KanjiVG 109x109 stroke paths
const KANJIVG_A = [
  'M27.75,30.12c1.25,0.88,3.25,1.25,5.38,0.88c7.42-1.29,18.23-3.17,24.88-4.75c2.25-0.54,4.25-1,6.25-0.62',
  'M46.62,15.5c0.88,1.5,1.04,3.14,0.62,5.38c-2.62,14-6.38,34.75-4.38,54.88c0.38,3.79,1.25,8.25,2.5,11.62',
  'M67.25,41.62c0.88,1.25,1.12,3.12,0.5,5.25c-3.88,13.38-15.62,33.5-31.38,38.12c-8.72,2.56-14.25-2.62-12.12-12.5c2.62-12.18,16.5-24.12,35.62-25.88c17.62-1.62,27.5,8.12,24.88,21.5c-2.12,10.81-11.25,19-24.5,21.5',
];

const KANJIVG_SA = [
  'M27,38.9c2.42,1.33,5.42,1.39,8.37,0.92c11.62-1.83,24.94-4.74,34.81-7.45c2.77-0.76,5.15-1.57,7.57-1.25',
  'M45.5,13.88c1.5,1.12,2.44,2.85,3.25,4.88c5.75,14.5,11.5,27.12,17.25,38.5c1.54,3.06,0.25,5.12-2.75,3.25c-3.56-2.22-7.88-4.38-12.5-6.25',
  'M35.25,67.25c-4.75,9.5-1,19.75,12.5,23.25c8.38,2.17,18.25,1.5,25-0.25',
];

const KANJIVG_NICHI = [
  'M31.5,24.5c0.94,0.94,1.25,2.25,1.25,3.75c0,1.24,0.09,38.68,0.02,53.75c-0.02,3.34-0.02,5.48-0.02,5.75',
  'M33.66,26.46c11.46-1.46,35.34-4.21,39.46-4.58c3.21-0.29,5.13,1.37,5.13,4.37c0,2.88-0.19,37.82-0.23,54c-0.01,2.79-0.02,5.02-0.02,6.44',
  'M34.03,54.23c10.72-0.98,32.72-2.98,42.79-3.3',
  'M34.03,83.48c10.85-0.73,31.72-2.23,42.54-2.55',
];

describe('svgPath', () => {
  it('parses all basic commands (M/m, L/l, H/h, V/v, Q/q, T/t, S/s, Z/z)', () => {
    const parsed = parseSvgPath('M10,10 L30,10 h20 v20 l-10,10 Q30,50 20,40 T10,30 Z', 100, 32);
    assert.equal(parsed.points.length, 32);
    assert.ok(Math.abs(parsed.start.x - 0.1) < 1e-6);
    assert.ok(Math.abs(parsed.start.y - 0.1) < 1e-6);
    // Z returns back to subpath start (0.1, 0.1)
    assert.ok(Math.abs(parsed.end.x - 0.1) < 1e-6);
    assert.ok(Math.abs(parsed.end.y - 0.1) < 1e-6);
    assert.ok(parsed.length > 0.8);
  });

  it('handles compact SVG numbers with glued negatives and consecutive decimals', () => {
    const parsed = parseSvgPath('M10.5.5c.5.5-.5,1.5-1.5-1.5s2.5.5,3.5-1.5', 100, 16);
    assert.equal(parsed.points.length, 16);
    assert.ok(Math.abs(parsed.start.x - 0.105) < 1e-6);
    assert.ok(Math.abs(parsed.start.y - 0.005) < 1e-6);
    assert.ok(parsed.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  });

  it('parses real KanjiVG paths for あ, さ, 日 into [0,1] normalized equidistant points', () => {
    for (const d of [...KANJIVG_A, ...KANJIVG_SA, ...KANJIVG_NICHI]) {
      const s = parseSvgPath(d, 109, 32);
      assert.equal(s.points.length, 32);
      assert.ok(s.length > 0.15);
      for (const p of s.points) {
        assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, `point out of [0,1]: ${JSON.stringify(p)}`);
      }
      // Verify near-equidistant arc-length spacing
      const segs: number[] = [];
      for (let i = 1; i < s.points.length; i += 1) {
        segs.push(Math.hypot(s.points[i].x - s.points[i - 1].x, s.points[i].y - s.points[i - 1].y));
      }
      const mean = segs.reduce((a, b) => a + b, 0) / segs.length;
      const maxDev = Math.max(...segs.map((v) => Math.abs(v - mean)));
      assert.ok(maxDev < mean * 0.2, `spacing deviation too high: ${maxDev} vs mean ${mean}`);
    }
  });

  it('computes direction vector, bounds, samplePathAtProgress, and slicePathByProgress', () => {
    const s = parseSvgPath('M10,50 H90', 100, 17);
    assert.ok(Math.abs(s.direction.x - 1) < 1e-6);
    assert.ok(Math.abs(s.direction.y) < 1e-6);
    assert.ok(Math.abs(s.length - 0.8) < 1e-6);

    const b = computeBounds(s.points);
    assert.ok(Math.abs(b.minX - 0.1) < 1e-6 && Math.abs(b.maxX - 0.9) < 1e-6);

    const mid = samplePathAtProgress(s.points, 0.5);
    assert.ok(Math.abs(mid.x - 0.5) < 1e-6 && Math.abs(mid.y - 0.5) < 1e-6);
    const clampedStart = samplePathAtProgress(s.points, -0.5);
    assert.ok(Math.abs(clampedStart.x - 0.1) < 1e-6);

    const half = slicePathByProgress(s.points, 0.5);
    assert.ok(Math.abs(polylineLength(half) - 0.4) < 1e-6);
  });

  it('throws explicit errors on invalid path or viewBox', () => {
    assert.throws(() => parseSvgPath('', 109), /empty/i);
    assert.throws(() => parseSvgPath('M0,0 L10,10', 0), /viewBox/i);
    assert.throws(() => resamplePolyline([{ x: 0, y: 0 }], 1), /count/);
  });
});
