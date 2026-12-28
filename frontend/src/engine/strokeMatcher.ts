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

export interface PriorStrokePair {
  drawn: readonly Point2D[];
  expectedPath: string;
}

export interface MatchOptions {
  canvasSize?: number;
  minLength?: number;
  minLengthRatio?: number;
  sampleCount?: number;
  minDirectionCosine?: number;
  minSegmentDirectionCosine?: number;
  maxAnchorDistance?: number;
  maxEndpointDistance?: number;
  maxCentroidDistance?: number;
  maxChamferDistance?: number;
  maxFrechetDistance?: number;
  minBendRatio?: number;
  priorStrokes?: readonly PriorStrokePair[];
}

interface ResolvedMatchOptions {
  canvasSize: number;
  minLength: number;
  minLengthRatio: number;
  sampleCount: number;
  minDirectionCosine: number;
  minSegmentDirectionCosine: number;
  maxAnchorDistance: number;
  maxEndpointDistance: number;
  maxCentroidDistance: number;
  maxChamferDistance: number;
  maxFrechetDistance: number;
  minBendRatio: number;
  priorStrokes: readonly PriorStrokePair[];
}

interface ChordBend {
  chord: number;
  maxPos: number;
  maxNeg: number;
  peak: number;
}

interface ParsedPriorStroke {
  drawnStart: Point2D;
  refStart: Point2D;
  drawnCentroid: Point2D;
  refCentroid: Point2D;
}

interface UserFrame {
  meanRef: Point2D;
  tx: number;
  ty: number;
  scale: number;
}

interface StrokeMetrics {
  dirOk: boolean;
  tangentCos: number;
  reversalsOk: boolean;
  relOk: boolean;
  hasPriors: boolean;
  startDist: number;
  endDist: number;
  centerDist: number;
  chamfer: number;
  centeredChamfer: number;
  frechet: number;
  bendOk: boolean;
}

const DEFAULT_OPTIONS: ResolvedMatchOptions = {
  canvasSize: 1,
  minLength: 0.02,
  minLengthRatio: 0.5,
  sampleCount: 32,
  minDirectionCosine: 0.3,
  minSegmentDirectionCosine: 0.15,
  maxAnchorDistance: 0.24,
  maxEndpointDistance: 0.32,
  maxCentroidDistance: 0.2,
  maxChamferDistance: 0.165,
  maxFrechetDistance: 0.3,
  minBendRatio: 0.28,
  priorStrokes: [],
};

const SHORT_STROKE_LEN = 0.16;
const SHORT_STROKE_MIN_RATIO = 0.38;
const MIN_BEND_CHORD = 0.15;
const MIN_BEND_DEPTH = 0.1;
const MIN_BEND_ASPECT = 0.2;
const REVERSAL_MIN_STEP = 0.045;
const REVERSAL_COS_THRESHOLD = -0.5;
const MAX_EXTRA_REVERSALS = 6;
const MAX_FRAME_SHIFT = 0.16;
const FRAME_PRIOR_DAMPING = 0.4;
const MIN_SCALE_VARIANCE = 0.025;
const MIN_FRAME_SCALE = 0.82;
const MAX_FRAME_SCALE = 1.18;
const JOINT_START_REF_MAX = 0.08;
const MAX_JOINT_START_ERROR = 0.165;
const MIN_SEPARATION_REF_DIST = 0.15;
const MIN_SEPARATION_PROJ_FLOOR = 0.02;
const MIN_SEPARATION_PROJ_RATIO = 0.3;
const SEPARATION_JITTER_MARGIN = 0.135;
const REL_ERR_BASE = 0.24;
const REL_ERR_SLOPE = 0.26;
const PURE_SHIFT_CENTER_MIN = 0.15;
const PURE_SHIFT_SHAPE_MAX = 0.1;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function resolveOptions(options?: MatchOptions): ResolvedMatchOptions {
  const merged = { ...DEFAULT_OPTIONS, ...options, priorStrokes: options?.priorStrokes ?? [] };
  if (!Number.isFinite(merged.canvasSize) || merged.canvasSize <= 0) {
    throw new Error(`Invalid canvasSize: ${merged.canvasSize}`);
  }
  return merged;
}

function normalizePoints(points: readonly Point2D[], canvasSize: number): Point2D[] {
  return points.map((p) => ({ x: p.x / canvasSize, y: p.y / canvasSize }));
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

function centroid(points: readonly Point2D[]): Point2D {
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / points.length, y: sy / points.length };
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

// Counts sharp reversals on segments >= REVERSAL_MIN_STEP to reject zigzags/scribbles without capping length.
function countSharpReversals(points: readonly Point2D[]): number {
  let prevAnchor = points[0];
  let prevDir: Point2D | null = null;
  let reversals = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (distance2D(prevAnchor, points[i]) < REVERSAL_MIN_STEP) continue;
    const dir = unitVector(prevAnchor, points[i]);
    if (prevDir && prevDir.x * dir.x + prevDir.y * dir.y < REVERSAL_COS_THRESHOLD) {
      reversals += 1;
    }
    prevDir = dir;
    prevAnchor = points[i];
  }
  return reversals;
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

function parsePriorStrokes(
  priorStrokes: readonly PriorStrokePair[],
  viewBox: number,
  opts: ResolvedMatchOptions,
): ParsedPriorStroke[] {
  const parsed: ParsedPriorStroke[] = [];
  for (const pair of priorStrokes) {
    if (pair.drawn.length < 2) continue;
    const drawnNorm = resamplePolyline(normalizePoints(pair.drawn, opts.canvasSize), opts.sampleCount);
    const ref = parseSvgPath(pair.expectedPath, viewBox, opts.sampleCount);
    parsed.push({
      drawnStart: drawnNorm[0],
      refStart: ref.start,
      drawnCentroid: centroid(drawnNorm),
      refCentroid: centroid(ref.points),
    });
  }
  return parsed;
}

function estimateScale(priors: readonly ParsedPriorStroke[], meanRef: Point2D, meanDrw: Point2D): number {
  if (priors.length < 2) return 1;
  let num = 0;
  let den = 0;
  for (const p of priors) {
    const vrX = p.refCentroid.x - meanRef.x;
    const vrY = p.refCentroid.y - meanRef.y;
    const vdX = p.drawnCentroid.x - meanDrw.x;
    const vdY = p.drawnCentroid.y - meanDrw.y;
    num += vrX * vdX + vrY * vdY;
    den += vrX * vrX + vrY * vrY;
  }
  return den >= MIN_SCALE_VARIANCE ? clamp(num / den, MIN_FRAME_SCALE, MAX_FRAME_SCALE) : 1;
}

// Damped clamped translation + conservative centroid-spread scale aligns the trace into the user's writing frame.
function estimateUserFrame(priors: readonly ParsedPriorStroke[]): UserFrame {
  if (priors.length === 0) {
    return { meanRef: { x: 0, y: 0 }, tx: 0, ty: 0, scale: 1 };
  }
  let rx = 0;
  let ry = 0;
  let dx = 0;
  let dy = 0;
  for (const p of priors) {
    rx += p.refCentroid.x;
    ry += p.refCentroid.y;
    dx += p.drawnCentroid.x;
    dy += p.drawnCentroid.y;
  }
  const n = priors.length;
  const meanRef = { x: rx / n, y: ry / n };
  const meanDrw = { x: dx / n, y: dy / n };
  const weight = n / (n + FRAME_PRIOR_DAMPING);
  const tx = clamp((meanDrw.x - meanRef.x) * weight, -MAX_FRAME_SHIFT, MAX_FRAME_SHIFT);
  const ty = clamp((meanDrw.y - meanRef.y) * weight, -MAX_FRAME_SHIFT, MAX_FRAME_SHIFT);
  return { meanRef, tx, ty, scale: estimateScale(priors, meanRef, meanDrw) };
}

function alignExpectedPoints(points: readonly Point2D[], frame: UserFrame): Point2D[] {
  if (frame.tx === 0 && frame.ty === 0 && frame.scale === 1) return [...points];
  return points.map((p) => ({
    x: frame.meanRef.x + frame.tx + (p.x - frame.meanRef.x) * frame.scale,
    y: frame.meanRef.y + frame.ty + (p.y - frame.meanRef.y) * frame.scale,
  }));
}

function checkRelativePair(
  drwStart: Point2D,
  refStart: Point2D,
  drwCenter: Point2D,
  refCenter: Point2D,
  prior: ParsedPriorStroke,
): boolean {
  if (distance2D(refStart, prior.refStart) <= JOINT_START_REF_MAX) {
    const jointErr = Math.hypot(
      drwStart.x - prior.drawnStart.x - (refStart.x - prior.refStart.x),
      drwStart.y - prior.drawnStart.y - (refStart.y - prior.refStart.y),
    );
    if (jointErr > MAX_JOINT_START_ERROR) return false;
  }
  const refDx = refCenter.x - prior.refCentroid.x;
  const refDy = refCenter.y - prior.refCentroid.y;
  const refDist = Math.hypot(refDx, refDy);
  if (refDist < MIN_SEPARATION_REF_DIST) return true;
  const drwDx = drwCenter.x - prior.drawnCentroid.x;
  const drwDy = drwCenter.y - prior.drawnCentroid.y;
  const proj = (drwDx * refDx + drwDy * refDy) / refDist;
  const minProj = Math.max(
    MIN_SEPARATION_PROJ_FLOOR,
    Math.min(refDist * MIN_SEPARATION_PROJ_RATIO, refDist - SEPARATION_JITTER_MARGIN),
  );
  if (proj < minProj) return false;
  return Math.hypot(drwDx - refDx, drwDy - refDy) <= REL_ERR_BASE + REL_ERR_SLOPE * refDist;
}

function checkRelativePlacement(
  drawn: readonly Point2D[],
  expected: readonly Point2D[],
  priors: readonly ParsedPriorStroke[],
): boolean {
  if (priors.length === 0) return true;
  const drwCenter = centroid(drawn);
  const refCenter = centroid(expected);
  for (const prior of priors) {
    if (!checkRelativePair(drawn[0], expected[0], drwCenter, refCenter, prior)) {
      return false;
    }
  }
  return true;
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
  if (mean < opts.minDirectionCosine) return { ok: false, tangentCos: mean };
  if (expectedLength >= 0.3 && minHalf < opts.minSegmentDirectionCosine) return { ok: false, tangentCos: mean };
  if (hasStrongChord && drwChord >= 0.05 && chordCos < opts.minDirectionCosine) return { ok: false, tangentCos: mean };
  return { ok: true, tangentCos: mean };
}

function reject(score: number, reason: Exclude<StrokeMatchReason, 'ok'>, hint: string): StrokeMatchResult {
  return { accepted: false, score, reason, hint };
}

function classifyStroke(metrics: StrokeMetrics, opts: ResolvedMatchOptions): StrokeMatchResult {
  const avgAnchor = 0.5 * (metrics.startDist + metrics.endDist);
  const score = computeScore(metrics.tangentCos, avgAnchor, metrics.chamfer, metrics.frechet, opts);
  const posHint = metrics.hasPriors
    ? 'Check position relative to earlier strokes.'
    : 'Start closer to the guide position.';
  if (!metrics.dirOk) return reject(score, 'wrong_direction', 'Check stroke direction or order.');
  if (!metrics.reversalsOk) return reject(score, 'wrong_shape', 'Follow the curve of the stroke more closely.');
  if (!metrics.relOk) return reject(score, 'wrong_position', 'Check position relative to earlier strokes.');
  if (avgAnchor > opts.maxAnchorDistance || Math.max(metrics.startDist, metrics.endDist) > opts.maxEndpointDistance) {
    return reject(score, 'wrong_position', posHint);
  }
  if (!metrics.bendOk) return reject(score, 'wrong_shape', 'Follow the curve of the stroke more closely.');
  if (metrics.centerDist > opts.maxCentroidDistance) return reject(score, 'wrong_position', posHint);
  if (metrics.chamfer > opts.maxChamferDistance || metrics.frechet > opts.maxFrechetDistance) {
    if (metrics.centerDist > PURE_SHIFT_CENTER_MIN && metrics.centeredChamfer <= PURE_SHIFT_SHAPE_MAX) {
      return reject(score, 'wrong_position', posHint);
    }
    return reject(score, 'wrong_shape', 'Follow the curve of the stroke more closely.');
  }
  return { accepted: true, score, reason: 'ok', hint: '' };
}

function recenterPoints(points: readonly Point2D[], fromCenter: Point2D, toCenter: Point2D): Point2D[] {
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

function buildMetrics(
  normalized: readonly Point2D[],
  resampled: readonly Point2D[],
  expectedPoints: readonly Point2D[],
  expectedRaw: readonly Point2D[],
  expectedLength: number,
  priors: readonly ParsedPriorStroke[],
  opts: ResolvedMatchOptions,
): StrokeMetrics {
  const aligned = alignExpectedPoints(expectedPoints, estimateUserFrame(priors));
  const drwCenter = centroid(resampled);
  const alnCenter = centroid(aligned);
  const { ok: dirOk, tangentCos } = checkDirection(resampled, expectedPoints, expectedLength, opts);
  return {
    dirOk,
    tangentCos,
    reversalsOk: countSharpReversals(normalized) <= countSharpReversals(expectedRaw) + MAX_EXTRA_REVERSALS,
    relOk: checkRelativePlacement(resampled, expectedPoints, priors),
    hasPriors: priors.length > 0,
    startDist: distance2D(resampled[0], aligned[0]),
    endDist: distance2D(resampled[resampled.length - 1], aligned[aligned.length - 1]),
    centerDist: distance2D(drwCenter, alnCenter),
    chamfer: symmetricChamfer(resampled, aligned),
    centeredChamfer: symmetricChamfer(recenterPoints(resampled, drwCenter, alnCenter), aligned),
    frechet: discreteFrechet(resampled, aligned),
    bendOk: preservesBend(resampled, aligned, opts.minBendRatio),
  };
}

export function evaluateStroke(
  drawn: readonly Point2D[],
  expectedPath: string,
  viewBox = 109,
  options?: MatchOptions,
): StrokeMatchResult {
  const opts = resolveOptions(options);
  const expected = parseSvgPath(expectedPath, viewBox, opts.sampleCount);
  const normalized = normalizePoints(drawn, opts.canvasSize);
  const minRatio =
    expected.length < SHORT_STROKE_LEN ? Math.min(opts.minLengthRatio, SHORT_STROKE_MIN_RATIO) : opts.minLengthRatio;
  if (normalized.length < 2 || polylineLength(normalized) < Math.max(opts.minLength, expected.length * minRatio)) {
    return { accepted: false, score: 0, reason: 'too_short', hint: 'Stroke too short — draw the full stroke.' };
  }
  const resampled = resamplePolyline(normalized, opts.sampleCount);
  const priors = parsePriorStrokes(opts.priorStrokes, viewBox, opts);
  const metrics = buildMetrics(
    normalized,
    resampled,
    expected.points,
    expected.rawPoints,
    expected.length,
    priors,
    opts,
  );
  return classifyStroke(metrics, opts);
}

export function shouldShowProgressiveHint(consecutiveMisses: number): boolean {
  return consecutiveMisses >= 2;
}
