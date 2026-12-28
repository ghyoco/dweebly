import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateStroke, parseSvgPath, resamplePolyline, shouldShowProgressiveHint } from '../index';
import type { CharacterStrokes, Point2D, PriorStrokePair } from '../index';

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

// 王 (king) - KanjiVG paths for testing parallel horizontal bars
const KANJIVG_OU = [
  'M29.5,21.22c2.7,0.6,5.55,0.44,8.25,0.19c10.35-0.95,25.25-2.66,35.63-3.28c2.69-0.16,5.51-0.31,8.12,0.47',
  'M53.4,22c1.12,1.12,1.46,2.5,1.46,4.25c0,12-0.05,46.25-0.05,58.5',
  'M30.25,55c2.75,0.62,5.48,0.4,8.12,0.14c10.76-1.06,24.13-2.51,34.51-3.19c2.67-0.17,5.41-0.27,8,0.45',
  'M13.75,87.49c3.79,0.77,7.51,0.58,11.38,0.3c17.91-1.3,41.22-2.82,60.12-3.27c3.64-0.09,7.31-0.18,10.88,0.72',
];

// 田 (rice field) - KanjiVG stroke 2 (┐ corner)
const KANJIVG_TA_2 =
  'M21.02,29.38c17.61-2.01,49.98-4.76,63.98-5.58c4.17-0.25,6.29,2.14,6.07,4.4c-0.72,7.38-2.43,29.66-4.53,46.08c-0.31,2.45-0.63,4.78-0.96,6.92';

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

function scaleRotateAround(
  points: readonly Point2D[],
  scale: number,
  degrees: number,
  center?: Point2D,
): Point2D[] {
  let cx = center?.x ?? 0;
  let cy = center?.y ?? 0;
  if (!center) {
    for (const p of points) {
      cx += p.x;
      cy += p.y;
    }
    cx /= points.length;
    cy /= points.length;
  }
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return points.map((p) => {
    const dx = (p.x - cx) * scale;
    const dy = (p.y - cy) * scale;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  });
}

function softenBend(points: readonly Point2D[], bendFactor: number): Point2D[] {
  const s = points[0];
  const e = points[points.length - 1];
  const dx = e.x - s.x;
  const dy = e.y - s.y;
  const chord = Math.hypot(dx, dy);
  if (chord <= 1e-6) return [...points];
  const ux = dx / chord;
  const uy = dy / chord;
  const nx = -uy;
  const ny = ux;
  return points.map((p) => {
    const rx = p.x - s.x;
    const ry = p.y - s.y;
    const along = rx * ux + ry * uy;
    const perp = (rx * nx + ry * ny) * bendFactor;
    return { x: s.x + along * ux + perp * nx, y: s.y + along * uy + perp * ny };
  });
}

function smoothPolyline(points: readonly Point2D[], passes = 6): Point2D[] {
  let cur = points.map((p) => ({ ...p }));
  for (let k = 0; k < passes; k += 1) {
    const next = cur.map((p) => ({ ...p }));
    for (let i = 1; i < cur.length - 1; i += 1) {
      next[i] = {
        x: 0.25 * cur[i - 1].x + 0.5 * cur[i].x + 0.25 * cur[i + 1].x,
        y: 0.25 * cur[i - 1].y + 0.5 * cur[i].y + 0.25 * cur[i + 1].y,
      };
    }
    cur = next;
  }
  return cur;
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

function shiftPoints(points: readonly Point2D[], dx: number, dy: number): Point2D[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

function extendTailPortion(points: readonly Point2D[], startFrac: number, tailScale: number): Point2D[] {
  const pivotIdx = Math.floor((points.length - 1) * startFrac);
  const pivot = points[pivotIdx];
  return points.map((p, i) =>
    i <= pivotIdx
      ? { x: p.x, y: p.y }
      : { x: pivot.x + (p.x - pivot.x) * tailScale, y: pivot.y + (p.y - pivot.y) * tailScale },
  );
}

function makePriorPairs(char: string, count: number, dx = 0, dy = 0): PriorStrokePair[] {
  const entry = DATASET.strokes[char];
  const vb = entry.viewBox ?? 109;
  return entry.paths.slice(0, count).map((path) => ({
    drawn: shiftPoints(parseSvgPath(path, vb, 32).points, dx, dy),
    expectedPath: path,
  }));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function transformCharacter(
  paths: readonly string[],
  vb: number,
  cfg: { dx?: number; dy?: number; scale?: number; deg?: number; jitter?: number; wobble?: number; sparse?: number; seed?: number },
): Point2D[][] {
  const { dx = 0, dy = 0, scale = 1, deg = 0, jitter = 0, wobble = 0, sparse = 0, seed = 1 } = cfg;
  const rand = mulberry32(seed);
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return paths.map((d) => {
    const parsed = parseSvgPath(d, vb, 32);
    const jx = (rand() * 2 - 1) * jitter;
    const jy = (rand() * 2 - 1) * jitter;
    const pts = parsed.points.map((p, i) => {
      const rx = (p.x - 0.5) * scale;
      const ry = (p.y - 0.5) * scale;
      return {
        x: 0.5 + rx * cos - ry * sin + dx + jx + Math.sin(i * 0.7) * wobble,
        y: 0.5 + rx * sin + ry * cos + dy + jy + Math.cos(i * 0.5) * wobble,
      };
    });
    return sparse > 0 ? resamplePolyline(pts, sparse) : pts;
  });
}

describe('strokeMatcher', () => {
  it('accepts accurate and comfortable unguided handwriting across あ, さ, 日, 食', () => {
    for (const d of [KANJIVG_A_3, KANJIVG_SA_2, ...KANJIVG_NICHI, KANJIVG_SHOKU_STROKE1, KANJIVG_SHOKU_DOT]) {
      const parsed = parseSvgPath(d, 109, 32);
      const exact = evaluateStroke(parsed.points, d, 109);
      assert.equal(exact.accepted, true, `exact failed: ${JSON.stringify(exact)}`);
      assert.equal(exact.reason, 'ok');
      assert.ok(exact.score > 0.9, `expected high score, got ${exact.score}`);

      // Unguided off-center handwriting with hand wobble and sparse finger input
      const shifted = evaluateStroke(perturbHandwriting(parsed.points, 0.09, -0.07, 0.025), d, 109);
      assert.equal(shifted.accepted, true, `unguided shifted failed: ${JSON.stringify(shifted)}`);

      const sparse = evaluateStroke(resamplePolyline(perturbHandwriting(parsed.points, -0.08, 0.07, 0.02), 8), d, 109);
      assert.equal(sparse.accepted, true, `sparse finger input failed: ${JSON.stringify(sparse)}`);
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

  it('accepts natural human variance: ±15° slant, 0.80x-1.20x scale, 1.45x length, and softer kana curves', () => {
    const sa = parseSvgPath(KANJIVG_SA_2, 109, 32);
    assert.equal(evaluateStroke(scaleRotateAround(sa.points, 0.8, 15), KANJIVG_SA_2, 109).accepted, true);
    assert.equal(evaluateStroke(scaleRotateAround(sa.points, 1.2, -15), KANJIVG_SA_2, 109).accepted, true);
    assert.equal(evaluateStroke(scaleRotateAround(sa.points, 1.45, 0), KANJIVG_SA_2, 109).accepted, true);
    assert.equal(evaluateStroke(scaleRotateAround(sa.points, 0.65, 0), KANJIVG_SA_2, 109).accepted, true);

    // Softer curved kana (50% of KanjiVG bend depth + 8° slant) should feel comfortable
    for (const ch of ['く', 'へ', 'つ', 'し', 'の', 'あ', 'む', 'を']) {
      for (const path of DATASET.strokes[ch].paths) {
        const parsed = parseSvgPath(path, 109, 32);
        const bend = signedPeakDeviation(parsed.points);
        if (bend.chord < 0.15 || Math.abs(bend.peak) < 0.1) continue;
        const soft = scaleRotateAround(softenBend(parsed.points, 0.5), 1, 8);
        const res = evaluateStroke(soft, path, 109);
        assert.equal(res.accepted, true, `softer 50% bend should pass for ${ch}: ${JSON.stringify(res)}`);
      }
    }

    // Rounded human ┐ corners with mild shift pass across common box kanji
    const cornerPaths: [string, string][] = [
      ['百#4', DATASET.strokes['百'].paths[3]],
      ['日#2', DATASET.strokes['日'].paths[1]],
      ['口#2', DATASET.strokes['口'].paths[1]],
      ['田#2', KANJIVG_TA_2],
      ['国#2', DATASET.strokes['国'].paths[1]],
      ['目#2', DATASET.strokes['目'].paths[1]],
      ['白#3', DATASET.strokes['白'].paths[2]],
      ['自#3', DATASET.strokes['自'].paths[2]],
      ['四#2', DATASET.strokes['四'].paths[1]],
      ['中#2', DATASET.strokes['中'].paths[1]],
      ['円#2', DATASET.strokes['円'].paths[1]],
    ];
    for (const [label, path] of cornerPaths) {
      const parsed = parseSvgPath(path, 109, 32);
      const rounded = perturbHandwriting(smoothPolyline(parsed.points, 6), 0.05, 0.04, 0.015);
      const res = evaluateStroke(rounded, path, 109);
      assert.equal(res.accepted, true, `rounded corner should pass for ${label}: ${JSON.stringify(res)}`);
    }
  });

  it('catches wrong stroke order and wrong quadrant placement', () => {
    const horiz = parseSvgPath(KANJIVG_NICHI[2], 109, 24).points;
    const wrongOrder = evaluateStroke(horiz, KANJIVG_NICHI[0], 109);
    assert.equal(wrongOrder.accepted, false);
    assert.equal(wrongOrder.reason, 'wrong_direction');

    const bottom = parseSvgPath(KANJIVG_NICHI[3], 109, 24).points;
    const wrongPos = evaluateStroke(bottom, KANJIVG_NICHI[2], 109);
    assert.equal(wrongPos.accepted, false);
    assert.equal(wrongPos.reason, 'wrong_position');
  });

  it('catches wrong shape when endpoints match but curve does not (diagonal vs L-hook)', () => {
    const corner = parseSvgPath(KANJIVG_NICHI[1], 109, 32);
    const straightDiagonal = straightLine(corner.start, corner.end);
    const res = evaluateStroke(straightDiagonal, KANJIVG_NICHI[1], 109);
    assert.equal(res.accepted, false);
    assert.equal(res.reason, 'wrong_shape');
  });

  it('rejects Bug 1: misplaced horizontal strokes on 百, 日, 三, 王, 目, 白, 自, and 食#4', () => {
    const hyakuMid = parseSvgPath(KANJIVG_HYAKU[4], 109, 24).points;
    const hyakuBottom = parseSvgPath(KANJIVG_HYAKU[5], 109, 24).points;
    assert.equal(evaluateStroke(hyakuMid, KANJIVG_HYAKU[0], 109).accepted, false);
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

    const san = DATASET.strokes['三'].paths;
    assert.equal(evaluateStroke(parseSvgPath(san[1], 109, 24).points, san[0], 109).reason, 'wrong_position');
    assert.equal(evaluateStroke(parseSvgPath(san[2], 109, 24).points, san[1], 109).reason, 'wrong_position');
    assert.equal(evaluateStroke(parseSvgPath(san[0], 109, 24).points, san[1], 109).reason, 'wrong_position');

    assert.equal(evaluateStroke(parseSvgPath(KANJIVG_OU[2], 109, 24).points, KANJIVG_OU[0], 109).reason, 'wrong_position');
    assert.equal(evaluateStroke(parseSvgPath(KANJIVG_OU[3], 109, 24).points, KANJIVG_OU[2], 109).reason, 'wrong_position');

    const me = DATASET.strokes['目'].paths;
    assert.equal(evaluateStroke(parseSvgPath(me[2], 109, 24).points, me[1], 109).accepted, false);
    assert.equal(evaluateStroke(parseSvgPath(me[3], 109, 24).points, me[2], 109).reason, 'wrong_position');
    assert.equal(evaluateStroke(parseSvgPath(me[4], 109, 24).points, me[3], 109).reason, 'wrong_position');

    const haku = DATASET.strokes['白'].paths;
    assert.equal(evaluateStroke(parseSvgPath(haku[4], 109, 24).points, haku[3], 109).reason, 'wrong_position');

    const ji = DATASET.strokes['自'].paths;
    assert.equal(evaluateStroke(parseSvgPath(ji[4], 109, 24).points, ji[3], 109).accepted, false);
    assert.equal(evaluateStroke(parseSvgPath(ji[5], 109, 24).points, ji[4], 109).reason, 'wrong_position');

    const shoku = DATASET.strokes['食'].paths;
    assert.equal(evaluateStroke(parseSvgPath(shoku[4], 109, 24).points, shoku[3], 109).accepted, false);
  });

  it('rejects Bug 2: horizontal-only, vertical-only, and stubbed partial strokes on ┐ corners', () => {
    const cornerCases: [string, string][] = [
      ['百#4', DATASET.strokes['百'].paths[3]],
      ['日#2', DATASET.strokes['日'].paths[1]],
      ['口#2', DATASET.strokes['口'].paths[1]],
      ['田#2', KANJIVG_TA_2],
      ['国#2', DATASET.strokes['国'].paths[1]],
      ['目#2', DATASET.strokes['目'].paths[1]],
      ['白#3', DATASET.strokes['白'].paths[2]],
      ['自#3', DATASET.strokes['自'].paths[2]],
      ['四#2', DATASET.strokes['四'].paths[1]],
      ['中#2', DATASET.strokes['中'].paths[1]],
      ['食#4', DATASET.strokes['食'].paths[3]],
    ];
    for (const [label, path] of cornerCases) {
      const parsed = parseSvgPath(path, 109, 32);
      const bend = signedPeakDeviation(parsed.points);
      const cornerPt = parsed.points[bend.peakIdx];

      const horizOnly = straightLine(parsed.start, cornerPt);
      assert.equal(evaluateStroke(horizOnly, path, 109).accepted, false, `${label} horizontal-only should fail`);

      const vertOnly = straightLine(cornerPt, parsed.end);
      assert.equal(evaluateStroke(vertOnly, path, 109).accepted, false, `${label} vertical-only should fail`);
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

  it('rejects Bug 3: straight lines and wrong bends for く, へ, つ, し, and ┐ corners while accepting softer curves', () => {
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

    // Vertical and diagonal straight lines through く
    for (const [a, b] of [
      [{ x: 0.55, y: 0.14 }, { x: 0.55, y: 0.86 }],
      [{ x: 0.45, y: 0.14 }, { x: 0.45, y: 0.86 }],
      [{ x: 0.62, y: 0.14 }, { x: 0.48, y: 0.86 }],
    ] as const) {
      const res = evaluateStroke(straightLine(a, b), KANJIVG_KU, 109);
      assert.equal(res.accepted, false, `straight line should fail for く`);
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

  it('handles short dots, angled ticks, calligraphic hooks, and overdrawn scribbles appropriately', () => {
    const shokuDot = DATASET.strokes['食'].paths[2];
    const parsedDot = parseSvgPath(shokuDot, 109, 32);
    assert.equal(evaluateStroke(scaleRotateAround(parsedDot.points, 0.45, 0), shokuDot, 109).accepted, true);
    assert.equal(evaluateStroke(scaleRotateAround(parsedDot.points, 0.75, 40), shokuDot, 109).accepted, true);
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

  it('maintains dataset-wide comfort and bug rejection across all 5,037 bundled KanjiVG strokes', () => {
    const entries = Object.values(DATASET.strokes);
    assert.ok(entries.length > 500, 'expected bundled stroke dataset');

    let totalStrokes = 0;
    let bentChecked = 0;
    let bentSoftPass = 0;
    let cornersChecked = 0;
    let wobbleSparsePass = 0;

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

        // Unguided off-center shift (+0.10, -0.09) must pass across the entire dataset
        const shifted = evaluateStroke(perturbHandwriting(parsed.points, 0.1, -0.09, 0), d, vb);
        assert.equal(shifted.accepted, true, `unguided shift failed on ${tag}: ${JSON.stringify(shifted)}`);

        // Natural scale & slant variance (0.80x / 1.20x + ±15°)
        assert.equal(evaluateStroke(scaleRotateAround(parsed.points, 0.8, 15), d, vb).accepted, true, `0.8x/+15deg failed on ${tag}`);
        assert.equal(evaluateStroke(scaleRotateAround(parsed.points, 1.2, -15), d, vb).accepted, true, `1.2x/-15deg failed on ${tag}`);

        if (evaluateStroke(resamplePolyline(perturbHandwriting(parsed.points, 0, 0, 0.03), 8), d, vb).accepted) {
          wobbleSparsePass += 1;
        }

        const reversed = evaluateStroke([...parsed.points].reverse(), d, vb);
        assert.equal(reversed.accepted, false, `reversed should fail on ${tag}`);

        const bend = signedPeakDeviation(parsed.points);
        if (bend.chord >= 0.15 && Math.abs(bend.peak) >= 0.1 && Math.abs(bend.peak) / bend.chord >= 0.2) {
          bentChecked += 1;
          if (evaluateStroke(softenBend(parsed.points, 0.45), d, vb).accepted) {
            bentSoftPass += 1;
          }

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
    assert.ok(wobbleSparsePass / totalStrokes >= 0.995, `wobble+sparse pass rate too low: ${wobbleSparsePass}/${totalStrokes}`);
    assert.ok(bentSoftPass / bentChecked >= 0.99, `softer 45% bend pass rate too low: ${bentSoftPass}/${bentChecked}`);
  });

  it('accepts expressive longer hiragana sweeps and dakuten without a max-length ceiling', () => {
    const tailCases: [string, number, number, number][] = [
      ['あ', 2, 0.8, 1.8],
      ['の', 0, 0.85, 1.8],
      ['し', 0, 0.7, 1.8],
      ['つ', 0, 0.78, 1.8],
      ['ふ', 1, 0.7, 2.0],
      ['む', 1, 0.8, 1.8],
      ['れ', 1, 0.8, 1.8],
      ['を', 2, 0.75, 1.8],
      ['く', 0, 0.7, 2.0],
    ];
    for (const [ch, idx, startFrac, tailScale] of tailCases) {
      const entry = DATASET.strokes[ch];
      const vb = entry.viewBox ?? 109;
      const path = entry.paths[idx];
      const drawn = extendTailPortion(parseSvgPath(path, vb, 32).points, startFrac, tailScale);
      const priors = makePriorPairs(ch, idx);
      const res = evaluateStroke(drawn, path, vb, { priorStrokes: priors });
      assert.equal(res.accepted, true, `expressive tail should pass on ${ch}#${idx + 1}: ${JSON.stringify(res)}`);
    }

    // 2.0x longer dakuten ticks should pass without hitting any max-length rule
    for (const [ch, idx] of [
      ['が', 3],
      ['が', 4],
      ['ば', 3],
      ['だ', 4],
    ] as const) {
      const path = DATASET.strokes[ch].paths[idx];
      const longer = scaleRotateAround(parseSvgPath(path, 109, 32).points, 2.0, 0);
      const res = evaluateStroke(longer, path, 109, { priorStrokes: makePriorPairs(ch, idx) });
      assert.equal(res.accepted, true, `2x dakuten tick should pass on ${ch}#${idx + 1}: ${JSON.stringify(res)}`);
    }
  });

  it('rejects Bug 4: hiragana and kanji inter-stroke relative position mistakes with priorStrokes', () => {
    const expectRelReject = (label: string, drawn: readonly Point2D[], expectedPath: string, priors: readonly PriorStrokePair[]) => {
      const res = evaluateStroke(drawn, expectedPath, 109, { priorStrokes: priors });
      assert.equal(res.accepted, false, `${label} should fail`);
      assert.equal(res.reason, 'wrong_position', `${label} should be wrong_position, got ${JSON.stringify(res)}`);
      assert.equal(res.hint, 'Check position relative to earlier strokes.');
    };

    // い#2 on top of or left of い#1 (unshifted and coherently shifted)
    const iPaths = DATASET.strokes['い'].paths;
    const i2 = parseSvgPath(iPaths[1], 109, 32).points;
    expectRelReject('い#2 on top of い#1', shiftPoints(i2, -0.53, 0.07), iPaths[1], makePriorPairs('い', 1));
    expectRelReject('い#2 left of い#1', shiftPoints(i2, -0.7, 0), iPaths[1], makePriorPairs('い', 1));
    expectRelReject(
      'い#2 on top of shifted い#1',
      shiftPoints(i2, -0.53 + 0.1, 0.07 - 0.08),
      iPaths[1],
      makePriorPairs('い', 1, 0.1, -0.08),
    );

    // こ#2 on top of, above, or too far below こ#1
    const koPaths = DATASET.strokes['こ'].paths;
    const ko2 = parseSvgPath(koPaths[1], 109, 32).points;
    expectRelReject('こ#2 on top of こ#1', shiftPoints(ko2, 0.05, -0.49), koPaths[1], makePriorPairs('こ', 1));
    expectRelReject('こ#2 above こ#1', shiftPoints(ko2, 0, -0.65), koPaths[1], makePriorPairs('こ', 1));
    expectRelReject('こ#2 too far below こ#1', shiftPoints(ko2, 0, 0.25), koPaths[1], makePriorPairs('こ', 1));

    // に, た, は right-side strokes drawn on left or overlapping
    const niPaths = DATASET.strokes['に'].paths;
    expectRelReject('に#2 overlapping に#1', shiftPoints(parseSvgPath(niPaths[1], 109, 32).points, -0.46, 0.25), niPaths[1], makePriorPairs('に', 1));
    expectRelReject('に#3 left of に#1', shiftPoints(parseSvgPath(niPaths[2], 109, 32).points, -0.55, 0), niPaths[2], makePriorPairs('に', 2));

    const taPaths = DATASET.strokes['た'].paths;
    expectRelReject('た#3 overlapping た#2', shiftPoints(parseSvgPath(taPaths[2], 109, 32).points, -0.37, 0), taPaths[2], makePriorPairs('た', 2));
    expectRelReject('た#4 on top of た#3', shiftPoints(parseSvgPath(taPaths[3], 109, 32).points, 0, -0.33), taPaths[3], makePriorPairs('た', 3));

    const haPaths = DATASET.strokes['は'].paths;
    expectRelReject('は#2 overlapping は#1', shiftPoints(parseSvgPath(haPaths[1], 109, 32).points, -0.42, 0.18), haPaths[1], makePriorPairs('は', 1));
    expectRelReject('は#3 left of は#1', shiftPoints(parseSvgPath(haPaths[2], 109, 32).points, -0.55, 0), haPaths[2], makePriorPairs('は', 2));

    // が dakuten & ぱ handakuten drawn far away or on the left side
    const gaPaths = DATASET.strokes['が'].paths;
    expectRelReject('が#4 dakuten on left', shiftPoints(parseSvgPath(gaPaths[3], 109, 32).points, -0.6, 0), gaPaths[3], makePriorPairs('が', 3));
    expectRelReject('が#4 dakuten far away', shiftPoints(parseSvgPath(gaPaths[3], 109, 32).points, 0.25, -0.15), gaPaths[3], makePriorPairs('が', 3));
    const paPaths = DATASET.strokes['ぱ'].paths;
    expectRelReject('ぱ#4 handakuten on left', shiftPoints(parseSvgPath(paPaths[3], 109, 32).points, -0.65, 0), paPaths[3], makePriorPairs('ぱ', 3));
    expectRelReject('ぱ#4 handakuten far away', shiftPoints(parseSvgPath(paPaths[3], 109, 32).points, 0.22, 0.22), paPaths[3], makePriorPairs('ぱ', 3));

    // 三#2 doubled on 三#1, 三#3 doubled on 三#2
    const sanPaths = DATASET.strokes['三'].paths;
    expectRelReject('三#2 doubled on 三#1', parseSvgPath(sanPaths[0], 109, 32).points, sanPaths[1], makePriorPairs('三', 1));
    expectRelReject('三#3 doubled on 三#2', parseSvgPath(sanPaths[1], 109, 32).points, sanPaths[2], makePriorPairs('三', 2));

    // 百#4 starting halfway down 百#3 (both unshifted and shifted), 百#5 on 百#4 top bar, 百#6 doubled on 百#5
    const hyaku3 = parseSvgPath(KANJIVG_HYAKU[2], 109, 32);
    const hyaku4 = parseSvgPath(KANJIVG_HYAKU[3], 109, 32);
    const halfwayStart = { x: hyaku3.start.x, y: (hyaku3.start.y + hyaku3.end.y) / 2 };
    const cornerPt = { x: hyaku4.end.x, y: halfwayStart.y };
    const badHyaku4 = [...straightLine(halfwayStart, cornerPt, 16), ...straightLine(cornerPt, hyaku4.end, 16).slice(1)];
    expectRelReject('百#4 starting halfway down 百#3', badHyaku4, KANJIVG_HYAKU[3], makePriorPairs('百', 3));
    expectRelReject(
      '百#4 starting halfway down shifted 百#3',
      shiftPoints(badHyaku4, 0.1, -0.08),
      KANJIVG_HYAKU[3],
      makePriorPairs('百', 3, 0.1, -0.08),
    );
    const topBarOf4 = straightLine(hyaku4.start, { x: hyaku4.end.x, y: hyaku4.start.y });
    expectRelReject('百#5 doubled on 百#4 top bar', topBarOf4, KANJIVG_HYAKU[4], makePriorPairs('百', 4));
    expectRelReject('百#6 doubled on 百#5', parseSvgPath(KANJIVG_HYAKU[4], 109, 32).points, KANJIVG_HYAKU[5], makePriorPairs('百', 5));
  });

  it('aligns coherent multi-stroke writing across all 75 hiragana and 637 bundled characters with priorStrokes', () => {
    // Also verify pixel-space normalization applies cleanly to priorStrokes when canvasSize > 1
    const iPaths = DATASET.strokes['い'].paths;
    const scalePx = (pts: readonly Point2D[]) => pts.map((p) => ({ x: (p.x + 0.11) * 320, y: (p.y - 0.09) * 320 }));
    const pxPrior: PriorStrokePair[] = [{ drawn: scalePx(parseSvgPath(iPaths[0], 109, 24).points), expectedPath: iPaths[0] }];
    const pxRes = evaluateStroke(scalePx(parseSvgPath(iPaths[1], 109, 24).points), iPaths[1], 109, {
      canvasSize: 320,
      priorStrokes: pxPrior,
    });
    assert.equal(pxRes.accepted, true, `pixel-space priorStrokes failed: ${JSON.stringify(pxRes)}`);

    const entries = Object.values(DATASET.strokes);
    const hiragana = entries.filter((e) => /^[\u3040-\u309F]$/.test(e.char));
    assert.equal(hiragana.length, 75);

    const runMultiStroke = (subset: readonly CharacterStrokes[], cfg: Parameters<typeof transformCharacter>[2]) => {
      let pass = 0;
      let total = 0;
      for (let ei = 0; ei < subset.length; ei += 1) {
        const entry = subset[ei];
        const vb = entry.viewBox ?? 109;
        const strokes = transformCharacter(entry.paths, vb, { ...cfg, seed: ei * 97 + 13 });
        const priors: PriorStrokePair[] = [];
        for (let i = 0; i < entry.paths.length; i += 1) {
          total += 1;
          const res = evaluateStroke(strokes[i], entry.paths[i], vb, { priorStrokes: priors });
          if (res.accepted) pass += 1;
          priors.push({ drawn: strokes[i], expectedPath: entry.paths[i] });
        }
      }
      return { pass, total, rate: pass / total };
    };

    // Hiragana: 100% across shift, scale, slant, and jitter+wobble+sparse
    assert.equal(runMultiStroke(hiragana, { dx: 0.1, dy: -0.1 }).rate, 1);
    assert.equal(runMultiStroke(hiragana, { dx: 0.14, dy: 0 }).rate, 1);
    assert.equal(runMultiStroke(hiragana, { dx: 0.1, dy: -0.08, jitter: 0.035 }).rate, 1);
    assert.equal(runMultiStroke(hiragana, { scale: 0.8, deg: 15 }).rate, 1);
    assert.equal(runMultiStroke(hiragana, { scale: 1.2, deg: -15 }).rate, 1);
    assert.equal(runMultiStroke(hiragana, { jitter: 0.04, wobble: 0.02, sparse: 8 }).rate, 1);

    // Full dataset (637 chars, 5,037 strokes): >= 99.8% across combined multi-stroke transforms
    assert.equal(runMultiStroke(entries, { dx: 0.1, dy: -0.1 }).rate, 1);
    assert.ok(runMultiStroke(entries, { dx: 0.1, dy: -0.08, jitter: 0.035 }).rate >= 0.998);
    assert.ok(runMultiStroke(entries, { scale: 1.2, deg: -15 }).rate >= 0.998);
    assert.equal(runMultiStroke(entries, { jitter: 0.04, wobble: 0.02, sparse: 8 }).rate, 1);
  });

  it('triggers progressive hint after 2 consecutive misses', () => {
    assert.equal(shouldShowProgressiveHint(0), false);
    assert.equal(shouldShowProgressiveHint(1), false);
    assert.equal(shouldShowProgressiveHint(2), true);
    assert.equal(shouldShowProgressiveHint(5), true);
  });
});
