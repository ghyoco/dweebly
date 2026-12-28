import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateStroke, parseSvgPath, resamplePolyline, shouldShowProgressiveHint } from '../index';
import type { CharacterStrokes, Point2D } from '../index';

interface DatasetFile {
  strokes: Record<string, CharacterStrokes>;
}

const DATASET: DatasetFile = JSON.parse(
  readFileSync(new URL('../../../assets/data/japun-web.json', import.meta.url), 'utf8'),
);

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

const KANJIVG_HYAKU = DATASET.strokes['百'].paths;
const KANJIVG_KU = DATASET.strokes['く'].paths[0];
const KANJIVG_HE = DATASET.strokes['へ'].paths[0];
const KANJIVG_TSU = DATASET.strokes['つ'].paths[0];
const KANJIVG_SHI = DATASET.strokes['し'].paths[0];

function perturbHandwriting(points: readonly Point2D[], dx: number, dy: number, wobble = 0.025): Point2D[] {
  return points.map((p, i) => ({
    x: p.x + dx + Math.sin(i * 0.7) * wobble,
    y: p.y + dy + Math.cos(i * 0.5) * wobble,
  }));
}

function straightLine(a: Point2D, b: Point2D, count = 24): Point2D[] {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

function scaleRotateAroundCentroid(points: readonly Point2D[], scale: number, degrees: number): Point2D[] {
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  const cx = sx / points.length;
  const cy = sy / points.length;
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return points.map((p) => {
    const dx = (p.x - cx) * scale;
    const dy = (p.y - cy) * scale;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  });
}

function signedPeakDeviation(points: readonly Point2D[]): { chord: number; peak: number; peakIdx: number } {
  const s = points[0];
  const e = points[points.length - 1];
  const dx = e.x - s.x;
  const dy = e.y - s.y;
  const chord = Math.hypot(dx, dy);
  if (chord <= 1e-6) return { chord: 0, peak: 0, peakIdx: 0 };
  const nx = -dy / chord;
  const ny = dx / chord;
  let peak = 0;
  let peakIdx = 0;
  for (let i = 0; i < points.length; i += 1) {
    const proj = (points[i].x - s.x) * nx + (points[i].y - s.y) * ny;
    if (Math.abs(proj) > Math.abs(peak)) {
      peak = proj;
      peakIdx = i;
    }
  }
  return { chord, peak, peakIdx };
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

  it('rejects misplaced horizontal strokes for 百 stroke 4 and 日/百/食 inner bars', () => {
    const hyakuMid = parseSvgPath(KANJIVG_HYAKU[4], 109, 24).points;
    const hyakuBottom = parseSvgPath(KANJIVG_HYAKU[5], 109, 24).points;
    assert.equal(evaluateStroke(hyakuMid, KANJIVG_HYAKU[3], 109).accepted, false);
    assert.equal(
      evaluateStroke(straightLine({ x: 0.15, y: 0.6 }, { x: 0.85, y: 0.6 }), KANJIVG_HYAKU[3], 109).accepted,
      false,
    );
    assert.equal(evaluateStroke(hyakuBottom, KANJIVG_HYAKU[4], 109).reason, 'wrong_position');
    assert.equal(evaluateStroke(hyakuMid, KANJIVG_HYAKU[5], 109).reason, 'wrong_position');

    const nichi = DATASET.strokes['日'].paths;
    const nichiMid = parseSvgPath(nichi[2], 109, 24).points;
    const nichiBottom = parseSvgPath(nichi[3], 109, 24).points;
    assert.equal(evaluateStroke(nichiMid, nichi[1], 109).accepted, false);
    assert.equal(evaluateStroke(nichiBottom, nichi[2], 109).reason, 'wrong_position');
    assert.equal(evaluateStroke(nichiMid, nichi[3], 109).reason, 'wrong_position');
    assert.equal(
      evaluateStroke(straightLine({ x: 0.32, y: 0.25 }, { x: 0.72, y: 0.23 }), nichi[2], 109).reason,
      'wrong_position',
    );

    const shoku = DATASET.strokes['食'].paths;
    assert.equal(evaluateStroke(parseSvgPath(shoku[4], 109, 24).points, shoku[3], 109).accepted, false);
    assert.equal(evaluateStroke(parseSvgPath(shoku[5], 109, 24).points, shoku[4], 109).accepted, false);
  });

  it('rejects horizontal-only and stubbed partial strokes on ┐ corners while accepting rounded human corners', () => {
    const cornerCases: Array<{ label: string; path: string; cornerEnd: Point2D }> = [
      { label: '百#4', path: KANJIVG_HYAKU[3], cornerEnd: { x: 0.71, y: 0.37 } },
      { label: '日#2', path: DATASET.strokes['日'].paths[1], cornerEnd: { x: 0.73, y: 0.21 } },
      { label: '口#2', path: DATASET.strokes['口'].paths[1], cornerEnd: { x: 0.78, y: 0.28 } },
      { label: '国#2', path: DATASET.strokes['国'].paths[1], cornerEnd: { x: 0.83, y: 0.13 } },
      { label: '食#4', path: DATASET.strokes['食'].paths[3], cornerEnd: { x: 0.62, y: 0.35 } },
    ];
    for (const { label, path, cornerEnd } of cornerCases) {
      const parsed = parseSvgPath(path, 109, 32);
      const horizOnly = straightLine(parsed.start, cornerEnd);
      const res = evaluateStroke(horizOnly, path, 109);
      assert.equal(res.accepted, false, `${label} horizontal-only should fail`);
    }

    const stubCorner = resamplePolyline(
      [
        { x: 0.31, y: 0.41 },
        { x: 0.71, y: 0.37 },
        { x: 0.71, y: 0.5 },
      ],
      32,
    );
    assert.equal(evaluateStroke(stubCorner, KANJIVG_HYAKU[3], 109).accepted, false);

    const vertOnly = straightLine({ x: 0.71, y: 0.37 }, { x: 0.7, y: 0.86 });
    assert.equal(evaluateStroke(vertOnly, KANJIVG_HYAKU[3], 109).accepted, false);

    const humanCorner = resamplePolyline(
      [
        { x: 0.34, y: 0.44 },
        { x: 0.55, y: 0.41 },
        { x: 0.67, y: 0.41 },
        { x: 0.72, y: 0.46 },
        { x: 0.72, y: 0.68 },
        { x: 0.71, y: 0.85 },
      ],
      32,
    );
    assert.equal(evaluateStroke(humanCorner, KANJIVG_HYAKU[3], 109).accepted, true);
  });

  it('rejects straight lines and wrong bends for く, へ, つ, し, and ┐ corners while accepting softer human curves', () => {
    for (const [label, path] of [
      ['く', KANJIVG_KU],
      ['へ', KANJIVG_HE],
      ['つ', KANJIVG_TSU],
      ['し', KANJIVG_SHI],
      ['百#4', KANJIVG_HYAKU[3]],
    ] as const) {
      const parsed = parseSvgPath(path, 109, 32);
      const chordRes = evaluateStroke(straightLine(parsed.start, parsed.end), path, 109);
      assert.equal(chordRes.accepted, false, `${label} chord shortcut should fail`);
    }

    // Vertical lines through く (including x=0.45 which minimizes Frechet distance)
    for (const x of [0.55, 0.45]) {
      const res = evaluateStroke(straightLine({ x, y: 0.14 }, { x, y: 0.86 }), KANJIVG_KU, 109);
      assert.equal(res.accepted, false, `vertical line at x=${x} should fail for く`);
      assert.equal(res.reason, 'wrong_shape');
    }

    // Barely curved line and backwards '>' for く
    const barelyBent = resamplePolyline(
      [
        { x: 0.55, y: 0.14 },
        { x: 0.52, y: 0.5 },
        { x: 0.56, y: 0.86 },
      ],
      32,
    );
    assert.equal(evaluateStroke(barelyBent, KANJIVG_KU, 109).reason, 'wrong_shape');

    const backwardsKu = resamplePolyline(
      [
        { x: 0.55, y: 0.14 },
        { x: 0.76, y: 0.5 },
        { x: 0.56, y: 0.86 },
      ],
      32,
    );
    assert.equal(evaluateStroke(backwardsKu, KANJIVG_KU, 109).accepted, false);

    // Realistic softer human く and へ still pass
    const shallowKu = resamplePolyline(
      [
        { x: 0.57, y: 0.16 },
        { x: 0.45, y: 0.5 },
        { x: 0.58, y: 0.85 },
      ],
      32,
    );
    assert.equal(evaluateStroke(shallowKu, KANJIVG_KU, 109).accepted, true);

    const shallowHe = resamplePolyline(
      [
        { x: 0.15, y: 0.46 },
        { x: 0.38, y: 0.38 },
        { x: 0.84, y: 0.7 },
      ],
      32,
    );
    assert.equal(evaluateStroke(shallowHe, KANJIVG_HE, 109).accepted, true);
  });

  it('handles short dots, dakuten, calligraphic hooks, and overdrawn scribbles appropriately', () => {
    const shokuDot = DATASET.strokes['食'].paths[2];
    assert.equal(evaluateStroke(straightLine({ x: 0.51, y: 0.29 }, { x: 0.52, y: 0.34 }), shokuDot, 109).accepted, true);
    assert.equal(evaluateStroke(straightLine({ x: 0.51, y: 0.26 }, { x: 0.52, y: 0.39 }), shokuDot, 109).accepted, true);

    const dakuten = DATASET.strokes['が'].paths[3];
    assert.equal(evaluateStroke(straightLine({ x: 0.77, y: 0.25 }, { x: 0.82, y: 0.31 }), dakuten, 109).accepted, true);

    // Omitting a small calligraphic flick on 小 stroke 1 still passes
    const sho1 = DATASET.strokes['小'].paths[0];
    const sho1Start = parseSvgPath(sho1, 109, 32).start;
    assert.equal(evaluateStroke(straightLine(sho1Start, { x: 0.5, y: 0.8 }), sho1, 109).accepted, true);

    // Back-and-forth scribbles and excessive zigzag overdraws both fail
    const midBar = KANJIVG_HYAKU[4];
    const scribble = resamplePolyline(
      [
        { x: 0.31, y: 0.61 },
        { x: 0.69, y: 0.58 },
        { x: 0.31, y: 0.61 },
        { x: 0.69, y: 0.58 },
      ],
      32,
    );
    assert.equal(evaluateStroke(scribble, midBar, 109).accepted, false);

    const forwardZigzag: Point2D[] = Array.from({ length: 48 }, (_, i) => {
      const t = i / 47;
      return { x: 0.31 + 0.38 * t, y: 0.6 + (i % 2 === 0 ? -0.06 : 0.06) };
    });
    assert.equal(evaluateStroke(forwardZigzag, midBar, 109).reason, 'wrong_shape');
  });

  it('maintains dataset-wide accuracy across all bundled KanjiVG strokes', () => {
    const entries = Object.values(DATASET.strokes);
    assert.ok(entries.length > 500, 'expected bundled stroke dataset');

    let totalStrokes = 0;
    let bentChecked = 0;
    let cornersChecked = 0;

    for (const entry of entries) {
      const vb = entry.viewBox ?? 109;
      for (let i = 0; i < entry.paths.length; i += 1) {
        totalStrokes += 1;
        const d = entry.paths[i];
        const parsed = parseSvgPath(d, vb, 32);
        const tag = `${entry.char}#${i + 1}`;

        const exact = evaluateStroke(parsed.points, d, vb);
        assert.equal(exact.accepted, true, `exact failed on ${tag}: ${JSON.stringify(exact)}`);
        assert.ok(exact.score > 0.9, `expected high score on ${tag}, got ${exact.score}`);

        const sloppy = evaluateStroke(perturbHandwriting(parsed.points, 0.04, -0.03, 0.02), d, vb);
        assert.equal(sloppy.accepted, true, `sloppy failed on ${tag}: ${JSON.stringify(sloppy)}`);

        const scaled = evaluateStroke(scaleRotateAroundCentroid(parsed.points, 1.12, 10), d, vb);
        assert.equal(scaled.accepted, true, `scale+rot failed on ${tag}: ${JSON.stringify(scaled)}`);

        const reversed = evaluateStroke([...parsed.points].reverse(), d, vb);
        assert.equal(reversed.accepted, false, `reversed should fail on ${tag}`);

        const bend = signedPeakDeviation(parsed.points);
        if (bend.chord >= 0.15 && Math.abs(bend.peak) >= 0.1 && Math.abs(bend.peak) / bend.chord >= 0.2) {
          bentChecked += 1;
          const chordLine = straightLine(parsed.start, parsed.end);
          assert.equal(evaluateStroke(chordLine, d, vb).accepted, false, `chord should fail on bent ${tag}`);

          const dx = parsed.end.x - parsed.start.x;
          const dy = parsed.end.y - parsed.start.y;
          const nx = -dy / bend.chord;
          const ny = dx / bend.chord;
          const shiftedLine = chordLine.map((pt) => ({
            x: pt.x + nx * bend.peak * 0.5,
            y: pt.y + ny * bend.peak * 0.5,
          }));
          assert.equal(
            evaluateStroke(shiftedLine, d, vb).accepted,
            false,
            `shifted straight line should fail on bent ${tag}`,
          );

          const peakT = bend.peakIdx / 31;
          if (Math.abs(bend.peak) >= 0.11 && Math.abs(bend.peak) / bend.chord >= 0.32 && peakT >= 0.25 && peakT <= 0.75) {
            cornersChecked += 1;
            const firstArmOnly = parsed.points.slice(0, bend.peakIdx + 1);
            assert.equal(
              evaluateStroke(firstArmOnly, d, vb).accepted,
              false,
              `first-arm-only should fail on corner ${tag}`,
            );
          }
        }
      }
    }

    assert.ok(totalStrokes > 4000, `expected >4000 strokes, got ${totalStrokes}`);
    assert.ok(bentChecked > 500, `expected >500 bent strokes checked, got ${bentChecked}`);
    assert.ok(cornersChecked > 500, `expected >500 corners checked, got ${cornersChecked}`);
  });

  it('triggers progressive hint after 2 consecutive misses', () => {
    assert.equal(shouldShowProgressiveHint(0), false);
    assert.equal(shouldShowProgressiveHint(1), false);
    assert.equal(shouldShowProgressiveHint(2), true);
    assert.equal(shouldShowProgressiveHint(5), true);
  });
});
