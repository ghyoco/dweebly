import type { Point2D } from './types';

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface ParsedStroke {
  points: Point2D[];
  rawPoints: Point2D[];
  length: number;
  start: Point2D;
  end: Point2D;
  direction: Point2D;
  bounds: BoundingBox;
}

interface ParseCursor {
  points: Point2D[];
  cur: Point2D;
  subpathStart: Point2D;
  lastCubicCtrl: Point2D | null;
  lastQuadCtrl: Point2D | null;
}

const TOKEN_RE = /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const CUBIC_STEPS = 16;
const QUAD_STEPS = 12;

function isCommand(token: string): boolean {
  return /^[a-zA-Z]$/.test(token);
}

function readNum(tokens: readonly string[], idx: { i: number }): number {
  const raw = tokens[idx.i];
  if (raw === undefined || isCommand(raw)) {
    throw new Error(`Unexpected SVG path token at index ${idx.i}: "${raw ?? 'EOF'}"`);
  }
  idx.i += 1;
  const val = Number(raw);
  if (!Number.isFinite(val)) {
    throw new Error(`Invalid numeric token in SVG path: "${raw}"`);
  }
  return val;
}

function sampleCubic(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D): Point2D[] {
  const out: Point2D[] = [];
  for (let s = 1; s <= CUBIC_STEPS; s += 1) {
    const t = s / CUBIC_STEPS;
    const u = 1 - t;
    const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
    const y = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
    out.push({ x, y });
  }
  return out;
}

function sampleQuad(p0: Point2D, p1: Point2D, p2: Point2D): Point2D[] {
  const out: Point2D[] = [];
  for (let s = 1; s <= QUAD_STEPS; s += 1) {
    const t = s / QUAD_STEPS;
    const u = 1 - t;
    const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
    const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
    out.push({ x, y });
  }
  return out;
}

function reflectPoint(ctrl: Point2D | null, pivot: Point2D): Point2D {
  if (!ctrl) return { x: pivot.x, y: pivot.y };
  return { x: 2 * pivot.x - ctrl.x, y: 2 * pivot.y - ctrl.y };
}

function applyCubic(cmd: string, tokens: readonly string[], idx: { i: number }, st: ParseCursor): void {
  const rel = cmd === 'c' || cmd === 's';
  const bx = rel ? st.cur.x : 0;
  const by = rel ? st.cur.y : 0;
  const c1 =
    cmd === 's' || cmd === 'S'
      ? reflectPoint(st.lastCubicCtrl, st.cur)
      : { x: bx + readNum(tokens, idx), y: by + readNum(tokens, idx) };
  const c2 = { x: bx + readNum(tokens, idx), y: by + readNum(tokens, idx) };
  const end = { x: bx + readNum(tokens, idx), y: by + readNum(tokens, idx) };
  st.points.push(...sampleCubic(st.cur, c1, c2, end));
  st.cur = end;
  st.lastCubicCtrl = c2;
  st.lastQuadCtrl = null;
}

function applyQuad(cmd: string, tokens: readonly string[], idx: { i: number }, st: ParseCursor): void {
  const rel = cmd === 'q' || cmd === 't';
  const bx = rel ? st.cur.x : 0;
  const by = rel ? st.cur.y : 0;
  const c1 =
    cmd === 't' || cmd === 'T'
      ? reflectPoint(st.lastQuadCtrl, st.cur)
      : { x: bx + readNum(tokens, idx), y: by + readNum(tokens, idx) };
  const end = { x: bx + readNum(tokens, idx), y: by + readNum(tokens, idx) };
  st.points.push(...sampleQuad(st.cur, c1, end));
  st.cur = end;
  st.lastQuadCtrl = c1;
  st.lastCubicCtrl = null;
}

function applyLinear(cmd: string, tokens: readonly string[], idx: { i: number }, st: ParseCursor): void {
  const rel = cmd === cmd.toLowerCase();
  const bx = rel ? st.cur.x : 0;
  const by = rel ? st.cur.y : 0;
  let next: Point2D;
  if (cmd === 'H' || cmd === 'h') {
    next = { x: bx + readNum(tokens, idx), y: st.cur.y };
  } else if (cmd === 'V' || cmd === 'v') {
    next = { x: st.cur.x, y: by + readNum(tokens, idx) };
  } else {
    next = { x: bx + readNum(tokens, idx), y: by + readNum(tokens, idx) };
  }
  st.points.push(next);
  st.cur = next;
  if (cmd === 'M' || cmd === 'm') st.subpathStart = next;
  st.lastCubicCtrl = null;
  st.lastQuadCtrl = null;
}

function stepCommand(cmd: string, tokens: readonly string[], idx: { i: number }, st: ParseCursor): string {
  const upper = cmd.toUpperCase();
  if (upper === 'Z') {
    st.points.push({ x: st.subpathStart.x, y: st.subpathStart.y });
    st.cur = { x: st.subpathStart.x, y: st.subpathStart.y };
    st.lastCubicCtrl = null;
    st.lastQuadCtrl = null;
    return cmd;
  }
  if (upper === 'C' || upper === 'S') {
    applyCubic(cmd, tokens, idx, st);
  } else if (upper === 'Q' || upper === 'T') {
    applyQuad(cmd, tokens, idx, st);
  } else if (upper === 'M' || upper === 'L' || upper === 'H' || upper === 'V') {
    applyLinear(cmd, tokens, idx, st);
  } else {
    throw new Error(`Unsupported SVG path command: "${cmd}"`);
  }
  // SVG spec: implicit coordinate pairs after M/m are treated as L/l.
  return cmd === 'M' ? 'L' : cmd === 'm' ? 'l' : cmd;
}

function parseRawPoints(d: string): Point2D[] {
  const tokens = d.match(TOKEN_RE) ?? [];
  if (tokens.length === 0) throw new Error('SVG path string is empty.');
  const origin = { x: 0, y: 0 };
  const st: ParseCursor = { points: [], cur: origin, subpathStart: origin, lastCubicCtrl: null, lastQuadCtrl: null };
  const idx = { i: 0 };
  let activeCmd = '';
  while (idx.i < tokens.length) {
    if (isCommand(tokens[idx.i])) {
      activeCmd = tokens[idx.i];
      idx.i += 1;
      if (activeCmd === 'Z' || activeCmd === 'z') {
        stepCommand(activeCmd, tokens, idx, st);
        continue;
      }
    }
    if (!activeCmd) throw new Error(`SVG path must begin with a command, got "${tokens[idx.i]}"`);
    activeCmd = stepCommand(activeCmd, tokens, idx, st);
  }
  return st.points;
}

export function distance2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function cumulativeLengths(points: readonly Point2D[]): number[] {
  const cum = new Array<number>(points.length).fill(0);
  for (let i = 1; i < points.length; i += 1) {
    cum[i] = cum[i - 1] + distance2D(points[i - 1], points[i]);
  }
  return cum;
}

export function polylineLength(points: readonly Point2D[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distance2D(points[i - 1], points[i]);
  }
  return total;
}

function interpolateAtDistance(points: readonly Point2D[], cum: readonly number[], dist: number): Point2D {
  const last = points.length - 1;
  if (dist <= 0) return { x: points[0].x, y: points[0].y };
  if (dist >= cum[last]) return { x: points[last].x, y: points[last].y };
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= dist) lo = mid;
    else hi = mid;
  }
  const segLen = cum[hi] - cum[lo];
  const ratio = segLen > 1e-9 ? (dist - cum[lo]) / segLen : 0;
  return {
    x: points[lo].x + (points[hi].x - points[lo].x) * ratio,
    y: points[lo].y + (points[hi].y - points[lo].y) * ratio,
  };
}

export function resamplePolyline(points: readonly Point2D[], count = 32): Point2D[] {
  if (count < 2) {
    throw new Error(`resamplePolyline count must be >= 2, got ${count}`);
  }
  if (points.length === 0) return [];
  if (points.length === 1) {
    return Array.from({ length: count }, () => ({ x: points[0].x, y: points[0].y }));
  }
  const cum = cumulativeLengths(points);
  const total = cum[cum.length - 1];
  if (total <= 1e-9) {
    return Array.from({ length: count }, () => ({ x: points[0].x, y: points[0].y }));
  }
  const resampled: Point2D[] = [];
  for (let i = 0; i < count; i += 1) {
    resampled.push(interpolateAtDistance(points, cum, (total * i) / (count - 1)));
  }
  return resampled;
}

export function samplePathAtProgress(points: readonly Point2D[], t: number): Point2D {
  if (points.length === 0) {
    throw new Error('Cannot sample an empty polyline.');
  }
  if (points.length === 1) return { x: points[0].x, y: points[0].y };
  const clamped = Math.max(0, Math.min(1, t));
  const cum = cumulativeLengths(points);
  return interpolateAtDistance(points, cum, cum[cum.length - 1] * clamped);
}

export function slicePathByProgress(points: readonly Point2D[], t: number): Point2D[] {
  if (points.length === 0) return [];
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0) return [{ x: points[0].x, y: points[0].y }];
  if (clamped >= 1 || points.length === 1) return points.map((p) => ({ x: p.x, y: p.y }));
  const cum = cumulativeLengths(points);
  const target = cum[cum.length - 1] * clamped;
  const out: Point2D[] = [];
  for (let i = 0; i < points.length; i += 1) {
    if (cum[i] < target) out.push({ x: points[i].x, y: points[i].y });
    else break;
  }
  out.push(interpolateAtDistance(points, cum, target));
  return out;
}

export function computeBounds(points: readonly Point2D[]): BoundingBox {
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function parseSvgPath(d: string, viewBox = 109, sampleCount = 32): ParsedStroke {
  if (!Number.isFinite(viewBox) || viewBox <= 0) {
    throw new Error(`Invalid viewBox: ${viewBox}`);
  }
  const raw = parseRawPoints(d).map((p) => ({ x: p.x / viewBox, y: p.y / viewBox }));
  const points = resamplePolyline(raw, sampleCount);
  const start = points[0];
  const end = points[points.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const chord = Math.hypot(dx, dy);
  const direction = chord > 1e-9 ? { x: dx / chord, y: dy / chord } : { x: 0, y: 0 };
  return {
    points,
    rawPoints: raw,
    length: polylineLength(raw),
    start,
    end,
    direction,
    bounds: computeBounds(points),
  };
}
