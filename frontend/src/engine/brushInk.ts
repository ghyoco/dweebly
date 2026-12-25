import type { InkPoint, Point2D } from './types';
import { cumulativeLengths, distance2D } from './svgPath';

export interface BrushOptions {
  baseWidth?: number;
  minWidthRatio?: number;
  maxWidthRatio?: number;
  pressureWeight?: number;
  velocityScale?: number;
  smoothing?: number;
  startTaperRatio?: number;
  endTaperRatio?: number;
  capSteps?: number;
}

interface ResolvedBrushOptions {
  baseWidth: number;
  minWidthRatio: number;
  maxWidthRatio: number;
  pressureWeight: number;
  velocityScale: number;
  smoothing: number;
  startTaperRatio: number;
  endTaperRatio: number;
  capSteps: number;
}

const DEFAULT_BRUSH: ResolvedBrushOptions = {
  baseWidth: 12,
  minWidthRatio: 0.18,
  maxWidthRatio: 1.45,
  pressureWeight: 0.65,
  velocityScale: 1.5,
  smoothing: 0.45,
  startTaperRatio: 0.08,
  endTaperRatio: 0.18,
  capSteps: 6,
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function deduplicatePoints(points: readonly InkPoint[]): InkPoint[] {
  if (points.length <= 1) return [...points];
  const out: InkPoint[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    if (distance2D(out[out.length - 1], points[i]) > 1e-4) {
      out.push(points[i]);
    }
  }
  return out;
}

function buildDotPolygon(center: Point2D, radius: number, segments = 12): Point2D[] {
  const poly: Point2D[] = [];
  for (let i = 0; i < segments; i += 1) {
    const angle = (2 * Math.PI * i) / segments;
    poly.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return poly;
}

function computeHalfWidths(points: readonly InkPoint[], opts: ResolvedBrushOptions): number[] {
  const cum = cumulativeLengths(points);
  const total = Math.max(cum[cum.length - 1], 1e-6);
  const widths: number[] = [];
  let prevWidth = 0;
  const minHalf = Math.max(opts.baseWidth * 0.02, 1e-5);
  for (let i = 0; i < points.length; i += 1) {
    const p = clamp01(Number.isFinite(points[i].pressure) ? points[i].pressure : 0.5);
    const dt = i > 0 ? Math.max(points[i].timestamp - points[i - 1].timestamp, 1) : 16;
    const dist = i > 0 ? distance2D(points[i - 1], points[i]) : 0;
    const velFactor = 1 - clamp01(dist / dt / Math.max(opts.velocityScale, 1e-6));
    const intensity = opts.pressureWeight * p + (1 - opts.pressureWeight) * velFactor;
    const ratio = opts.minWidthRatio + (opts.maxWidthRatio - opts.minWidthRatio) * intensity;
    const raw = 0.5 * opts.baseWidth * ratio;
    const smoothed = i === 0 ? raw : prevWidth + (raw - prevWidth) * opts.smoothing;
    prevWidth = smoothed;

    const progress = cum[i] / total;
    const entry = opts.startTaperRatio > 0 ? clamp01(progress / opts.startTaperRatio) : 1;
    const exit = opts.endTaperRatio > 0 ? clamp01((1 - progress) / opts.endTaperRatio) : 1;
    const taper = (0.55 + 0.45 * entry) * (0.15 + 0.85 * exit);
    widths.push(Math.max(smoothed * taper, minHalf));
  }
  return widths;
}

function computeNormals(points: readonly Point2D[]): Point2D[] {
  const n = points.length;
  const raw: Point2D[] = [];
  for (let i = 0; i < n; i += 1) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-9) {
      raw.push({ x: -dy / len, y: dx / len });
    } else {
      raw.push(i > 0 ? raw[i - 1] : { x: 0, y: 1 });
    }
  }
  return raw.map((cur, i) => {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(n - 1, i + 1)];
    const sx = prev.x + 2 * cur.x + next.x;
    const sy = prev.y + 2 * cur.y + next.y;
    const len = Math.hypot(sx, sy);
    return len > 1e-9 ? { x: sx / len, y: sy / len } : cur;
  });
}

function buildCapArc(center: Point2D, startNormal: Point2D, radius: number, steps: number): Point2D[] {
  const startAngle = Math.atan2(startNormal.y, startNormal.x);
  const arc: Point2D[] = [];
  for (let s = 1; s < steps; s += 1) {
    const angle = startAngle - (Math.PI * s) / steps;
    arc.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return arc;
}

export function buildBrushOutline(points: readonly InkPoint[], options?: BrushOptions): Point2D[] {
  if (points.length === 0) return [];
  const opts: ResolvedBrushOptions = { ...DEFAULT_BRUSH, ...options };
  const clean = deduplicatePoints(points);
  if (clean.length === 1) {
    const p = clamp01(Number.isFinite(clean[0].pressure) ? clean[0].pressure : 0.5);
    const radius = 0.5 * opts.baseWidth * (opts.minWidthRatio + (opts.maxWidthRatio - opts.minWidthRatio) * p);
    return buildDotPolygon(clean[0], Math.max(radius, opts.baseWidth * 0.02, 1e-5));
  }
  const widths = computeHalfWidths(clean, opts);
  const normals = computeNormals(clean);
  const left: Point2D[] = [];
  const right: Point2D[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    left.push({ x: clean[i].x + normals[i].x * widths[i], y: clean[i].y + normals[i].y * widths[i] });
    right.push({ x: clean[i].x - normals[i].x * widths[i], y: clean[i].y - normals[i].y * widths[i] });
  }
  const last = clean.length - 1;
  const endCap = buildCapArc(clean[last], normals[last], widths[last], opts.capSteps);
  const startCap = buildCapArc(
    clean[0],
    { x: -normals[0].x, y: -normals[0].y },
    widths[0],
    opts.capSteps,
  );
  return [...left, ...endCap, ...right.reverse(), ...startCap];
}

function fmt(value: number, precision: number): string {
  const fixed = value.toFixed(precision);
  return fixed === '-0.00' || fixed === '-0' ? (0).toFixed(precision) : fixed;
}

export function outlineToSvgPath(outline: readonly Point2D[], precision = 2): string {
  if (outline.length < 3) return '';
  const parts: string[] = [`M${fmt(outline[0].x, precision)} ${fmt(outline[0].y, precision)}`];
  for (let i = 1; i < outline.length; i += 1) {
    parts.push(`L${fmt(outline[i].x, precision)} ${fmt(outline[i].y, precision)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}
