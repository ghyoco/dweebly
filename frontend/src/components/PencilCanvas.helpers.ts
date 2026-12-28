import {
  buildBrushOutline,
  outlineToSvgPath,
  parseSvgPath,
  type CharacterStrokes,
  type InkPoint,
  type Point2D,
  type PriorStrokePair,
} from '../engine';
import type { ThemePalette } from '../theme/tokens';
import type { AcceptedStroke } from './PencilCanvas.types';

export function normalizeInkPoint(
  x: number,
  y: number,
  size: number,
  pressure: number,
  timestamp: number,
): InkPoint {
  return {
    x: x / size,
    y: y / size,
    pressure: Number.isFinite(pressure) && pressure > 0 ? Math.min(1, pressure) : 0.5,
    timestamp,
  };
}

export function buildPixelBrushSvgPath(points: InkPoint[], size: number): string {
  if (points.length === 0) return '';
  const pixelPoints: InkPoint[] = points.map((p) => ({
    x: p.x * size,
    y: p.y * size,
    pressure: p.pressure,
    timestamp: p.timestamp,
  }));
  const scale = size / 320;
  const outline = buildBrushOutline(pixelPoints, {
    baseWidth: 11 * scale,
    minWidthRatio: 0.22,
    maxWidthRatio: 1.45,
  });
  return outlineToSvgPath(outline);
}

export function extractNormalizedPolylines(
  strokes: CharacterStrokes | readonly string[] | undefined,
): Point2D[][] {
  if (!strokes) return [];
  if (Array.isArray(strokes)) {
    return strokes.map((d) => parseSvgPath(d, 109).points);
  }
  const data = strokes as CharacterStrokes;
  const vb = data.viewBox || 109;
  return data.paths.map((d) => parseSvgPath(d, vb).points);
}

export function polylineToPixelSvgPath(points: Point2D[], size: number): string {
  if (points.length < 2) return '';
  const parts = points.map((p, idx) => {
    const cmd = idx === 0 ? 'M' : 'L';
    return `${cmd}${(p.x * size).toFixed(1)} ${(p.y * size).toFixed(1)}`;
  });
  return parts.join(' ');
}

export function buildPriorStrokePairs(
  acceptedStrokes: readonly AcceptedStroke[],
  expectedPaths: readonly string[],
): PriorStrokePair[] {
  return acceptedStrokes.flatMap((stroke, idx) => {
    const expectedPath = expectedPaths[idx];
    return expectedPath ? [{ drawn: stroke.points, expectedPath }] : [];
  });
}

export function formatRejectionMessage(reason: string, hint?: string): string {
  const trimmedHint = hint?.trim();
  if (trimmedHint) return trimmedHint;
  switch (reason) {
    case 'too_short':
      return 'Stroke too short';
    case 'wrong_direction':
      return 'Wrong direction';
    case 'wrong_position':
      return 'Check starting position';
    default:
      return 'Try again';
  }
}

export function resolveCanvasBorderColor(
  palette: ThemePalette,
  isComplete: boolean,
  feedbackTone?: 'error' | 'ok',
): string {
  if (feedbackTone === 'error') return palette.danger;
  if (isComplete) return palette.success;
  return palette.borderStrong;
}

export function formatStrokeCounter(
  currentStrokeIdx: number,
  totalStrokes: number,
  isComplete: boolean,
): string {
  if (totalStrokes <= 0) return 'No stroke data';
  const displayed = Math.min(currentStrokeIdx + (isComplete ? 0 : 1), totalStrokes);
  return `Stroke ${displayed} / ${totalStrokes}`;
}
