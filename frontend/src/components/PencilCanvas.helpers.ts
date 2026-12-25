import {
  buildBrushOutline,
  outlineToSvgPath,
  parseSvgPath,
  type CharacterStrokes,
  type InkPoint,
  type Point2D,
} from '../engine';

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
  strokes: CharacterStrokes | undefined,
): Point2D[][] {
  if (!strokes) return [];
  const vb = strokes.viewBox || 109;
  return strokes.paths.map((d) => parseSvgPath(d, vb).points);
}

export function polylineToPixelSvgPath(points: Point2D[], size: number): string {
  if (points.length < 2) return '';
  const parts = points.map((p, idx) => {
    const cmd = idx === 0 ? 'M' : 'L';
    return `${cmd}${(p.x * size).toFixed(1)} ${(p.y * size).toFixed(1)}`;
  });
  return parts.join(' ');
}

export function formatRejectionMessage(reason: string, hint?: string): string {
  if (hint && hint.trim().length > 0) return hint;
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
