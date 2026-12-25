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
  sampleCount?: number;
  minDirectionCosine?: number;
  maxAnchorDistance?: number;
  maxEndpointDistance?: number;
  maxCentroidDistance?: number;
  maxChamferDistance?: number;
  maxFrechetDistance?: number;
}

interface ResolvedMatchOptions {
  canvasSize: number;
  minLength: number;
  sampleCount: number;
  minDirectionCosine: number;
  maxAnchorDistance: number;
  maxEndpointDistance: number;
  maxCentroidDistance: number;
  maxChamferDistance: number;
  maxFrechetDistance: number;
}

const DEFAULT_OPTIONS: ResolvedMatchOptions = {
  canvasSize: 1,
  minLength: 0.035,
  sampleCount: 32,
  minDirectionCosine: 0.2,
  maxAnchorDistance: 0.3,
  maxEndpointDistance: 0.4,
  maxCentroidDistance: 0.26,
  maxChamferDistance: 0.19,
  maxFrechetDistance: 0.32,
};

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

// Macro-step tangents resist high-frequency hand/stylus jitter while preserving loop/corner direction.
function meanTangentCosine(a: readonly Point2D[], b: readonly Point2D[]): number {
  const step = Math.max(1, Math.floor((a.length - 1) / 6));
  let sum = 0;
  let valid = 0;
  for (let i = 0; i + step < a.length; i += 1) {
    const va = unitVector(a[i], a[i + step]);
    const vb = unitVector(b[i], b[i + step]);
    if ((va.x !== 0 || va.y !== 0) && (vb.x !== 0 || vb.y !== 0)) {
      sum += va.x * vb.x + va.y * vb.y;
      valid += 1;
    }
  }
  return valid > 0 ? sum / valid : 0;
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
  const tangentCos = meanTangentCosine(drawn, expected);
  const expChord = distance2D(expected[0], expected[expected.length - 1]);
  const drwChord = distance2D(drawn[0], drawn[drawn.length - 1]);
  const hasStrongChord = expChord >= 0.1 && expChord / Math.max(expectedLength, 1e-6) >= 0.35;
  if (tangentCos < opts.minDirectionCosine) {
    return { ok: false, tangentCos };
  }
  if (hasStrongChord && drwChord >= 0.05 && chordCos < opts.minDirectionCosine) {
    return { ok: false, tangentCos };
  }
  return { ok: true, tangentCos };
}

function classifyStroke(
  dir: { ok: boolean; tangentCos: number },
  startDist: number,
  endDist: number,
  centerDist: number,
  chamfer: number,
  frechet: number,
  opts: ResolvedMatchOptions,
): StrokeMatchResult {
  const avgAnchor = 0.5 * (startDist + endDist);
  const score = computeScore(dir.tangentCos, avgAnchor, chamfer, frechet, opts);
  if (!dir.ok) {
    return { accepted: false, score, reason: 'wrong_direction', hint: 'Check stroke direction or order.' };
  }
  if (
    avgAnchor > opts.maxAnchorDistance ||
    Math.max(startDist, endDist) > opts.maxEndpointDistance ||
    centerDist > opts.maxCentroidDistance
  ) {
    return { accepted: false, score, reason: 'wrong_position', hint: 'Start closer to the guide position.' };
  }
  if (chamfer > opts.maxChamferDistance || frechet > opts.maxFrechetDistance) {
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
  const effectiveMinLen = Math.max(0.015, Math.min(opts.minLength, expected.length * 0.35));

  if (normalized.length < 2 || polylineLength(normalized) < effectiveMinLen) {
    return { accepted: false, score: 0, reason: 'too_short', hint: 'Stroke too short — draw the full stroke.' };
  }
  const resampled = resamplePolyline(normalized, opts.sampleCount);
  const dir = checkDirection(resampled, expected.points, expected.length, opts);
  const startDist = distance2D(resampled[0], expected.start);
  const endDist = distance2D(resampled[resampled.length - 1], expected.end);
  const centerDist = distance2D(centroid(resampled), centroid(expected.points));
  const chamfer = symmetricChamfer(resampled, expected.points);
  const frechet = discreteFrechet(resampled, expected.points);
  return classifyStroke(dir, startDist, endDist, centerDist, chamfer, frechet, opts);
}

export function shouldShowProgressiveHint(consecutiveMisses: number): boolean {
  return consecutiveMisses >= 2;
}
