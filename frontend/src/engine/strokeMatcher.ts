import type { Point2D } from './types';
import { distance2D, parseSvgPath, polylineLength, resamplePolyline } from './svgPath';

export type StrokeMatchReason =
  | 'ok'
  | 'too_short'
  | 'wrong_direction'
  | 'wrong_position'
  | 'wrong_shape';

export interface StrokeMatchResult {
  accepted: boolean;
  score: number;
  reason: StrokeMatchReason;
  hint: string;
}

export interface MatchOptions {
  canvasSize?: number;
  minLength?: number;
  minLengthRatio?: number;
  maxLengthRatio?: number;
  sampleCount?: number;
  minDirectionCosine?: number;
  minSegmentDirectionCosine?: number;
  maxAnchorDistance?: number;
  maxEndpointDistance?: number;
  maxCentroidDistance?: number;
  maxChamferDistance?: number;
  maxFrechetDistance?: number;
  minBendRatio?: number;
}

interface ResolvedMatchOptions {
  canvasSize: number;
  minLength: number;
  minLengthRatio: number;
  maxLengthRatio: number;
  sampleCount: number;
  minDirectionCosine: number;
  minSegmentDirectionCosine: number;
  maxAnchorDistance: number;
  maxEndpointDistance: number;
  maxCentroidDistance: number;
  maxChamferDistance: number;
  maxFrechetDistance: number;
  minBendRatio: number;
}

interface ChordBend {
  chord: number;
  maxPos: number;
  maxNeg: number;
  peak: number;
}

interface StrokeMetrics {
  dirOk: boolean;
  tangentCos: number;
  startDist: number;
  endDist: number;
  centerDist: number;
  chamfer: number;
  frechet: number;
  drawnLength: number;
  expectedLength: number;
  bendOk: boolean;
}

const DEFAULT_OPTIONS: ResolvedMatchOptions = {
  canvasSize: 1,
  minLength: 0.02,
  minLengthRatio: 0.6,
  maxLengthRatio: 1.75,
  sampleCount: 32,
  minDirectionCosine: 0.45,
  minSegmentDirectionCosine: 0.2,
  maxAnchorDistance: 0.16,
  maxEndpointDistance: 0.22,
  maxCentroidDistance: 0.15,
  maxChamferDistance: 0.11,
  maxFrechetDistance: 0.19,
  minBendRatio: 0.4,
};

const SHORT_STROKE_LEN = 0.16;
const SHORT_STROKE_MIN_RATIO = 0.42;
const LENGTH_JITTER_MARGIN = 0.32;
const MIN_BEND_CHORD = 0.15;
const MIN_BEND_DEPTH = 0.1;
const MIN_BEND_ASPECT = 0.2;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function resolveOptions(options?: MatchOptions): ResolvedMatchOptions {
  const merged = { ...DEFAULT_OPTIONS, ...options };
  if (!Number.isFinite(merged.canvasSize) || merged.canvasSize <= 0) {
    throw new Error(`Invalid canvasSize: ${merged.canvasSize}`);
  }
  return merged;
}

function unitVector(from: Point2D, to: Point2D): Point2D {
  const len = distance2D(from, to);
  return len > 1e-9 ? { x: (to.x - from.x) / len, y: (to.y - from.y) / len } : { x: 0, y: 0 };
}

function meanValue(values: readonly number[]): number {
  let sum = 0;
  for (const v of values) sum += v;
  return values.length > 0 ? sum / values.length : 0;
}

// Macro-step tangents resist high-frequency jitter while splitting into halves catches partial/unbent corners.
function tangentAlignment(a: readonly Point2D[], b: readonly Point2D[]): { mean: number; minHalf: number } {
  const step = Math.max(1, Math.floor((a.length - 1) / 6));
  const cosines: number[] = [];
  for (let i = 0; i + step < a.length; i += 1) {
    const va = unitVector(a[i], a[i + step]);
    const vb = unitVector(b[i], b[i + step]);
    if ((va.x !== 0 || va.y !== 0) && (vb.x !== 0 || vb.y !== 0)) {
      cosines.push(va.x * vb.x + va.y * vb.y);
    }
  }
  if (cosines.length === 0) return { mean: 0, minHalf: 0 };
  const mid = Math.max(1, Math.floor(cosines.length / 2));
  const minHalf = Math.min(meanValue(cosines.slice(0, mid)), meanValue(cosines.slice(mid)));
  return { mean: meanValue(cosines), minHalf };
}

function chordBendProfile(points: readonly Point2D[]): ChordBend {
  const start = points[0];
  const end = points[points.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const chord = Math.hypot(dx, dy);
  if (chord <= 1e-6) return { chord: 0, maxPos: 0, maxNeg: 0, peak: 0 };
  const nx = -dy / chord;
  const ny = dx / chord;
  let maxPos = 0;
  let maxNeg = 0;
  for (const p of points) {
    const proj = (p.x - start.x) * nx + (p.y - start.y) * ny;
    if (proj > maxPos) maxPos = proj;
    if (proj < maxNeg) maxNeg = proj;
  }
  const peak = Math.abs(maxPos) >= Math.abs(maxNeg) ? maxPos : maxNeg;
  return { chord, maxPos, maxNeg, peak };
}

// Requires strokes with a distinct bend (e.g., く, へ, ┐) to retain same-side sagitta rather than a straight shortcut.
function preservesBend(drawn: readonly Point2D[], expected: readonly Point2D[], minBendRatio: number): boolean {
  const expBend = chordBendProfile(expected);
  const absPeak = Math.abs(expBend.peak);
  if (expBend.chord < MIN_BEND_CHORD || absPeak < MIN_BEND_DEPTH || absPeak / expBend.chord < MIN_BEND_ASPECT) {
    return true;
  }
  const drwBend = chordBendProfile(drawn);
  const sameSideDepth = expBend.peak > 0 ? drwBend.maxPos : -drwBend.maxNeg;
  return sameSideDepth >= absPeak * minBendRatio;
}

function centroid(points: readonly Point2D[]): Point2D {
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / points.length, y: sy / points.length };
}

function directedChamfer(from: readonly Point2D[], to: readonly Point2D[]): number {
  let total = 0;
  for (const p of from) {
    let best = Infinity;
    for (const q of to) {
      const d = distance2D(p, q);
      if (d < best) best = d;
    }
    total += best;
  }
  return total / from.length;
}

function symmetricChamfer(a: readonly Point2D[], b: readonly Point2D[]): number {
  return 0.5 * (directedChamfer(a, b) + directedChamfer(b, a));
}

// Iterative DP discrete Frechet distance over N-point resampled curves (O(N^2)).
function discreteFrechet(a: readonly Point2D[], b: readonly Point2D[]): number {
  const n = a.length;
  const m = b.length;
  let prev = new Array<number>(m).fill(Infinity);
  let curr = new Array<number>(m).fill(Infinity);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < m; j += 1) {
      const d = distance2D(a[i], b[j]);
      if (i === 0 && j === 0) curr[j] = d;
      else if (i === 0) curr[j] = Math.max(curr[j - 1], d);
      else if (j === 0) curr[j] = Math.max(prev[j], d);
      else curr[j] = Math.max(Math.min(prev[j], prev[j - 1], curr[j - 1]), d);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[m - 1];
}

function computeScore(
  tangentCos: number,
  avgAnchor: number,
  chamfer: number,
  frechet: number,
  opts: ResolvedMatchOptions,
): number {
  const dirScore = clamp01((tangentCos + 1) / 2);
  const posScore = clamp01(1 - avgAnchor / opts.maxAnchorDistance);
  const shapeErr = 0.5 * (chamfer / opts.maxChamferDistance + frechet / opts.maxFrechetDistance);
  const shapeScore = clamp01(1 - shapeErr);
  return Number(clamp01(0.25 * dirScore + 0.35 * posScore + 0.4 * shapeScore).toFixed(3));
}

function checkDirection(
  drawn: readonly Point2D[],
  expected: readonly Point2D[],
  expectedLength: number,
  opts: ResolvedMatchOptions,
): { ok: boolean; tangentCos: number } {
  const vExp = unitVector(expected[0], expected[expected.length - 1]);
  const vDrw = unitVector(drawn[0], drawn[drawn.length - 1]);
  const chordCos = vExp.x * vDrw.x + vExp.y * vDrw.y;
  if (expectedLength < 0.18) {
    return { ok: chordCos >= opts.minDirectionCosine, tangentCos: chordCos };
  }
  const { mean, minHalf } = tangentAlignment(drawn, expected);
  const expChord = distance2D(expected[0], expected[expected.length - 1]);
  const drwChord = distance2D(drawn[0], drawn[drawn.length - 1]);
  const hasStrongChord = expChord >= 0.1 && expChord / Math.max(expectedLength, 1e-6) >= 0.25;
  if (mean < opts.minDirectionCosine) {
    return { ok: false, tangentCos: mean };
  }
  if (expectedLength >= 0.3 && minHalf < opts.minSegmentDirectionCosine) {
    return { ok: false, tangentCos: mean };
  }
  if (hasStrongChord && drwChord >= 0.05 && chordCos < opts.minDirectionCosine) {
    return { ok: false, tangentCos: mean };
  }
  return { ok: true, tangentCos: mean };
}

function classifyStroke(metrics: StrokeMetrics, opts: ResolvedMatchOptions): StrokeMatchResult {
  const avgAnchor = 0.5 * (metrics.startDist + metrics.endDist);
  const score = computeScore(metrics.tangentCos, avgAnchor, metrics.chamfer, metrics.frechet, opts);
  if (!metrics.dirOk) {
    return { accepted: false, score, reason: 'wrong_direction', hint: 'Check stroke direction or order.' };
  }
  if (avgAnchor > opts.maxAnchorDistance || Math.max(metrics.startDist, metrics.endDist) > opts.maxEndpointDistance) {
    return { accepted: false, score, reason: 'wrong_position', hint: 'Start closer to the guide position.' };
  }
  if (!metrics.bendOk) {
    return { accepted: false, score, reason: 'wrong_shape', hint: 'Follow the curve of the stroke more closely.' };
  }
  if (metrics.centerDist > opts.maxCentroidDistance) {
    return { accepted: false, score, reason: 'wrong_position', hint: 'Start closer to the guide position.' };
  }
  const maxAllowedLength = Math.max(
    metrics.expectedLength * opts.maxLengthRatio,
    metrics.expectedLength + LENGTH_JITTER_MARGIN,
  );
  if (
    metrics.drawnLength > maxAllowedLength ||
    metrics.chamfer > opts.maxChamferDistance ||
    metrics.frechet > opts.maxFrechetDistance
  ) {
    return { accepted: false, score, reason: 'wrong_shape', hint: 'Follow the curve of the stroke more closely.' };
  }
  return { accepted: true, score, reason: 'ok', hint: '' };
}

export function evaluateStroke(
  drawn: readonly Point2D[],
  expectedPath: string,
  viewBox = 109,
  options?: MatchOptions,
): StrokeMatchResult {
  const opts = resolveOptions(options);
  const expected = parseSvgPath(expectedPath, viewBox, opts.sampleCount);
  const normalized = drawn.map((p) => ({ x: p.x / opts.canvasSize, y: p.y / opts.canvasSize }));
  const minRatio = expected.length < SHORT_STROKE_LEN ? Math.min(opts.minLengthRatio, SHORT_STROKE_MIN_RATIO) : opts.minLengthRatio;
  const effectiveMinLen = Math.max(opts.minLength, expected.length * minRatio);
  const drawnLength = polylineLength(normalized);

  if (normalized.length < 2 || drawnLength < effectiveMinLen) {
    return { accepted: false, score: 0, reason: 'too_short', hint: 'Stroke too short — draw the full stroke.' };
  }
  const resampled = resamplePolyline(normalized, opts.sampleCount);
  const dir = checkDirection(resampled, expected.points, expected.length, opts);
  return classifyStroke(
    {
      dirOk: dir.ok,
      tangentCos: dir.tangentCos,
      startDist: distance2D(resampled[0], expected.start),
      endDist: distance2D(resampled[resampled.length - 1], expected.end),
      centerDist: distance2D(centroid(resampled), centroid(expected.points)),
      chamfer: symmetricChamfer(resampled, expected.points),
      frechet: discreteFrechet(resampled, expected.points),
      drawnLength,
      expectedLength: expected.length,
      bendOk: preservesBend(resampled, expected.points, opts.minBendRatio),
    },
    opts,
  );
}

export function shouldShowProgressiveHint(consecutiveMisses: number): boolean {
  return consecutiveMisses >= 2;
}
