import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildBrushOutline, outlineToSvgPath, parseSvgPath, computeBounds } from '../index';
import type { InkPoint } from '../index';

function makeLine(count: number, pressure: number, stepX: number, stepMs: number): InkPoint[] {
  return Array.from({ length: count }, (_, i) => ({
    x: 20 + i * stepX,
    y: 50,
    pressure,
    timestamp: 1000 + i * stepMs,
  }));
}

describe('brushInk', () => {
  it('handles empty and single-point dot strokes cleanly', () => {
    assert.deepEqual(buildBrushOutline([]), []);
    assert.equal(outlineToSvgPath([]), '');

    const dot = buildBrushOutline([{ x: 40, y: 40, pressure: 0.8, timestamp: 100 }], { baseWidth: 14 });
    assert.ok(dot.length >= 8);
    const svg = outlineToSvgPath(dot);
    assert.ok(svg.startsWith('M') && svg.endsWith('Z'));
  });

  it('produces wider outline for heavier pressure and narrower outline for faster sweep', () => {
    const heavy = buildBrushOutline(makeLine(20, 0.95, 4, 16), { baseWidth: 16 });
    const light = buildBrushOutline(makeLine(20, 0.1, 4, 16), { baseWidth: 16 });
    assert.ok(computeBounds(heavy).height > computeBounds(light).height * 1.6);

    const slow = buildBrushOutline(makeLine(20, 0.5, 2, 25), { baseWidth: 16, velocityScale: 1.0 });
    const fast = buildBrushOutline(makeLine(20, 0.5, 25, 10), { baseWidth: 16, velocityScale: 1.0 });
    assert.ok(computeBounds(slow).height > computeBounds(fast).height * 1.15);
  });

  it('tapers the exit tip narrower than the stroke body and emits valid SVG path', () => {
    const pts = makeLine(30, 0.7, 5, 16);
    const outline = buildBrushOutline(pts, { baseWidth: 16 });
    // Compare y-spread near the middle vs near the final point
    const midXs = outline.filter((p) => p.x > 80 && p.x < 105);
    const endXs = outline.filter((p) => p.x > 160);
    assert.ok(computeBounds(midXs).height > computeBounds(endXs).height * 1.5);

    const svg = outlineToSvgPath(outline, 2);
    assert.ok(svg.startsWith('M') && svg.endsWith('Z'));
    assert.ok(!svg.includes('NaN') && !svg.includes('Infinity'));
    // Must parse cleanly as an SVG path
    const reparsed = parseSvgPath(svg, 200, 16);
    assert.equal(reparsed.points.length, 16);
  });

  it('scales cleanly in normalized [0,1] coordinate space', () => {
    const normPts: InkPoint[] = Array.from({ length: 12 }, (_, i) => ({
      x: 0.2 + i * 0.05,
      y: 0.5,
      pressure: 0.6,
      timestamp: i * 16,
    }));
    const outline = buildBrushOutline(normPts, { baseWidth: 0.04, velocityScale: 0.01 });
    const bounds = computeBounds(outline);
    assert.ok(bounds.height > 0.005 && bounds.height < 0.08, `unexpected normalized height: ${bounds.height}`);
  });
});
