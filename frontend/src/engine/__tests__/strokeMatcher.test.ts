import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateStroke, parseSvgPath, shouldShowProgressiveHint } from '../index';
import type { Point2D } from '../index';

const KANJIVG_A_3 =
  'M67.25,41.62c0.88,1.25,1.12,3.12,0.5,5.25c-3.88,13.38-15.62,33.5-31.38,38.12c-8.72,2.56-14.25-2.62-12.12-12.5c2.62-12.18,16.5-24.12,35.62-25.88c17.62-1.62,27.5,8.12,24.88,21.5c-2.12,10.81-11.25,19-24.5,21.5';

const KANJIVG_SA_2 =
  'M45.5,13.88c1.5,1.12,2.44,2.85,3.25,4.88c5.75,14.5,11.5,27.12,17.25,38.5c1.54,3.06,0.25,5.12-2.75,3.25c-3.56-2.22-7.88-4.38-12.5-6.25';

const KANJIVG_NICHI = [
  'M31.5,24.5c0.94,0.94,1.25,2.25,1.25,3.75c0,1.24,0.09,38.68,0.02,53.75c-0.02,3.34-0.02,5.48-0.02,5.75',
  'M33.66,26.46c11.46-1.46,35.34-4.21,39.46-4.58c3.21-0.29,5.13,1.37,5.13,4.37c0,2.88-0.19,37.82-0.23,54c-0.01,2.79-0.02,5.02-0.02,6.44',
  'M34.03,54.23c10.72-0.98,32.72-2.98,42.79-3.3',
  'M34.03,83.48c10.85-0.73,31.72-2.23,42.54-2.55',
];

// 食 (eat) - includes short top dot (stroke 3) and sweeping strokes
const KANJIVG_SHOKU_STROKE1 = 'M52.75,10.5c0.11,0.98-0.18,2.63-0.72,3.93C47.75,24.75,33.25,41.75,14.5,52';
const KANJIVG_SHOKU_DOT = 'M52.75,29.5c0.88,0.88,1.25,2.25,1.25,3.5c0,2.25,0,4.5,0,7.25';

function perturbHandwriting(points: readonly Point2D[], dx: number, dy: number, wobble = 0.025): Point2D[] {
  return points.map((p, i) => ({
    x: p.x + dx + Math.sin(i * 0.7) * wobble,
    y: p.y + dy + Math.cos(i * 0.5) * wobble,
  }));
}

describe('strokeMatcher', () => {
  it('accepts accurate and natural sloppy handwritten strokes across あ, さ, 日, 食', () => {
    for (const d of [KANJIVG_A_3, KANJIVG_SA_2, ...KANJIVG_NICHI, KANJIVG_SHOKU_STROKE1, KANJIVG_SHOKU_DOT]) {
      const parsed = parseSvgPath(d, 109, 32);
      const exact = evaluateStroke(parsed.points, d, 109);
      assert.equal(exact.accepted, true, `exact failed: ${JSON.stringify(exact)}`);
      assert.equal(exact.reason, 'ok');
      assert.ok(exact.score > 0.9, `expected high score, got ${exact.score}`);

      const sloppy = evaluateStroke(perturbHandwriting(parsed.points, 0.04, -0.03, 0.02), d, 109);
      assert.equal(sloppy.accepted, true, `sloppy failed: ${JSON.stringify(sloppy)}`);
    }
  });

  it('normalizes pixel-space drawn points when canvasSize is provided', () => {
    const parsed = parseSvgPath(KANJIVG_NICHI[0], 109, 24);
    const pixels = parsed.points.map((p) => ({ x: p.x * 320, y: p.y * 320 }));
    const res = evaluateStroke(pixels, KANJIVG_NICHI[0], 109, { canvasSize: 320 });
    assert.equal(res.accepted, true);
    assert.equal(res.reason, 'ok');
  });

  it('rejects accidental taps as too_short', () => {
    const tap: Point2D[] = [
      { x: 0.3, y: 0.3 },
      { x: 0.304, y: 0.303 },
    ];
    const res = evaluateStroke(tap, KANJIVG_NICHI[0], 109);
    assert.equal(res.accepted, false);
    assert.equal(res.reason, 'too_short');
    assert.equal(res.score, 0);
  });

  it('rejects reversed strokes on straight, corner, looping, and short dot strokes as wrong_direction', () => {
    for (const d of [KANJIVG_NICHI[0], KANJIVG_NICHI[1], KANJIVG_NICHI[2], KANJIVG_A_3, KANJIVG_SHOKU_DOT]) {
      const reversed = [...parseSvgPath(d, 109, 32).points].reverse();
      const res = evaluateStroke(reversed, d, 109);
      assert.equal(res.accepted, false, `reversed stroke should fail: ${d}`);
      assert.equal(res.reason, 'wrong_direction');
    }
  });

  it('accepts slight scale and slant variance in natural handwriting', () => {
    const parsed = parseSvgPath(KANJIVG_SA_2, 109, 32);
    const cx = 0.5;
    const cy = 0.4;
    const rad = (10 * Math.PI) / 180;
    const transformed = parsed.points.map((p) => {
      const dx = (p.x - cx) * 1.12;
      const dy = (p.y - cy) * 1.12;
      return {
        x: cx + dx * Math.cos(rad) - dy * Math.sin(rad),
        y: cy + dx * Math.sin(rad) + dy * Math.cos(rad),
      };
    });
    const res = evaluateStroke(transformed, KANJIVG_SA_2, 109);
    assert.equal(res.accepted, true, `expected acceptance for 10deg/12% variance: ${JSON.stringify(res)}`);
  });

  it('catches wrong stroke order and wrong quadrant placement', () => {
    // Drawing middle horizontal when left vertical is expected
    const horiz = parseSvgPath(KANJIVG_NICHI[2], 109, 24).points;
    const wrongOrder = evaluateStroke(horiz, KANJIVG_NICHI[0], 109);
    assert.equal(wrongOrder.accepted, false);
    assert.equal(wrongOrder.reason, 'wrong_direction');

    // Drawing bottom horizontal when middle horizontal is expected (same direction, shifted down)
    const bottom = parseSvgPath(KANJIVG_NICHI[3], 109, 24).points;
    const wrongPos = evaluateStroke(bottom, KANJIVG_NICHI[2], 109);
    assert.equal(wrongPos.accepted, false);
    assert.equal(wrongPos.reason, 'wrong_position');
  });

  it('catches wrong shape when endpoints match but curve does not (diagonal vs L-hook)', () => {
    const corner = parseSvgPath(KANJIVG_NICHI[1], 109, 32);
    const straightDiagonal: Point2D[] = Array.from({ length: 24 }, (_, i) => {
      const t = i / 23;
      return {
        x: corner.start.x + (corner.end.x - corner.start.x) * t,
        y: corner.start.y + (corner.end.y - corner.start.y) * t,
      };
    });
    const res = evaluateStroke(straightDiagonal, KANJIVG_NICHI[1], 109);
    assert.equal(res.accepted, false);
    assert.equal(res.reason, 'wrong_shape');
  });

  it('triggers progressive hint after 2 consecutive misses', () => {
    assert.equal(shouldShowProgressiveHint(0), false);
    assert.equal(shouldShowProgressiveHint(1), false);
    assert.equal(shouldShowProgressiveHint(2), true);
    assert.equal(shouldShowProgressiveHint(5), true);
  });
});
