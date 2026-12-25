import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import {
  evaluateStroke,
  samplePathAtProgress,
  shouldShowProgressiveHint,
  slicePathByProgress,
  type InkPoint,
  type Point2D,
} from '../engine';
import {
  buildPixelBrushSvgPath,
  extractNormalizedPolylines,
  formatRejectionMessage,
  normalizeInkPoint,
} from './PencilCanvas.helpers';
import type { AcceptedStroke, PencilCanvasProps } from './PencilCanvas.types';
import { FONTS } from '../theme/tokens';

function drawGenkoGrid(
  ctx: CanvasRenderingContext2D,
  size: number,
  gridColor: string,
  borderColor: string,
): void {
  const half = size / 2;
  ctx.save();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

  ctx.strokeStyle = gridColor;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(half, 10);
  ctx.lineTo(half, size - 10);
  ctx.moveTo(10, half);
  ctx.lineTo(size - 10, half);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.globalAlpha = 0.45;
  ctx.strokeRect(size * 0.12, size * 0.12, size * 0.76, size * 0.76);
  ctx.restore();
}

function drawPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Point2D[],
  size: number,
  color: string,
  width: number,
): void {
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x * size, p.y * size);
    else ctx.lineTo(p.x * size, p.y * size);
  });
  ctx.stroke();
  ctx.restore();
}

function drawBrushPath(
  ctx: CanvasRenderingContext2D,
  svgPath: string,
  color: string,
): void {
  if (!svgPath || typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.fill(new Path2D(svgPath));
  ctx.restore();
}

function PencilCanvasInner({
  strokes,
  palette,
  pencilOnly,
  size,
  showReferenceOverlay,
  ghostTrigger,
  disabled = false,
  onStrokeAccepted,
  onStrokeRejected,
  onCharacterComplete,
}: PencilCanvasProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<InkPoint[]>([]);
  const activePointerIdRef = useRef<number | null>(null);
  const [shakeAnim] = useState(() => new Animated.Value(0));

  const [acceptedStrokes, setAcceptedStrokes] = useState<AcceptedStroke[]>([]);
  const [consecutiveMisses, setConsecutiveMisses] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'error' | 'ok' } | null>(null);
  const [rejectFlashPath, setRejectFlashPath] = useState<string | null>(null);
  const [ghostProgress, setGhostProgress] = useState<number | null>(null);
  const [livePath, setLivePath] = useState<string>('');

  const referencePolylines = useMemo(() => extractNormalizedPolylines(strokes), [strokes]);
  const totalStrokes = strokes?.paths.length ?? 0;
  const currentStrokeIdx = acceptedStrokes.length;
  const isComplete = totalStrokes > 0 && currentStrokeIdx >= totalStrokes;

  const startGhostAnimation = useCallback(() => {
    if (isComplete || !referencePolylines[currentStrokeIdx]) return;
    let rafId = 0;
    const start = performance.now();
    const duration = 950;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setGhostProgress(t);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setTimeout(() => setGhostProgress(null), 420);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [currentStrokeIdx, isComplete, referencePolylines]);

  useEffect(() => {
    if (ghostTrigger === 0) return;
    return startGhostAnimation();
  }, [ghostTrigger, startGhostAnimation]);

  const triggerShake = useCallback(() => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 7, duration: 45, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -7, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 4, duration: 45, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 45, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, size, size);
    drawGenkoGrid(ctx, size, palette.gridLine, palette.border);

    if (showReferenceOverlay) {
      referencePolylines.forEach((poly) => {
        drawPolyline(ctx, poly, size, palette.ghostStroke, Math.max(5, size * 0.028));
      });
    }

    const showAutoGhost = !isComplete && shouldShowProgressiveHint(consecutiveMisses);
    const activeRef = referencePolylines[currentStrokeIdx];
    if (activeRef && (showAutoGhost || ghostProgress !== null)) {
      if (showAutoGhost) {
        drawPolyline(ctx, activeRef, size, palette.ghostStroke, Math.max(6, size * 0.032));
      }
      if (ghostProgress !== null) {
        const tip = samplePathAtProgress(activeRef, ghostProgress);
        const partial = slicePathByProgress(activeRef, ghostProgress);
        drawPolyline(ctx, partial, size, palette.ghostCurrent, Math.max(6, size * 0.032));
        ctx.save();
        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.arc(tip.x * size, tip.y * size, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (showAutoGhost && activeRef[0]) {
        ctx.save();
        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.arc(activeRef[0].x * size, activeRef[0].y * size, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    for (const stroke of acceptedStrokes) {
      drawBrushPath(ctx, stroke.svgPath, palette.ink);
    }
    if (rejectFlashPath) {
      drawBrushPath(ctx, rejectFlashPath, palette.accent);
    }
    if (livePath) {
      drawBrushPath(ctx, livePath, palette.ink);
    }
  }, [
    acceptedStrokes,
    consecutiveMisses,
    currentStrokeIdx,
    ghostProgress,
    isComplete,
    livePath,
    palette,
    referencePolylines,
    rejectFlashPath,
    showReferenceOverlay,
    size,
  ]);

  const toCanvasPoint = useCallback(
    (ev: PointerEvent, canvas: HTMLCanvasElement): InkPoint => {
      const rect = canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      return normalizeInkPoint(x, y, size, ev.pressure, ev.timeStamp);
    },
    [size],
  );

  const finalizeStroke = useCallback(
    (points: InkPoint[]) => {
      const expectedPath = strokes?.paths[currentStrokeIdx];
      if (!expectedPath || points.length < 2) {
        setLivePath('');
        return;
      }
      const res = evaluateStroke(points, expectedPath, strokes?.viewBox ?? 109);
      const svgPath = buildPixelBrushSvgPath(points, size);
      setLivePath('');

      if (res.accepted) {
        const nextCount = currentStrokeIdx + 1;
        setAcceptedStrokes((prev) => [...prev, { points, svgPath }]);
        setConsecutiveMisses(0);
        setFeedback({ text: `Stroke ${nextCount}/${totalStrokes}`, tone: 'ok' });
        onStrokeAccepted?.(nextCount, totalStrokes);
        if (nextCount >= totalStrokes) {
          onCharacterComplete?.();
        }
      } else {
        const nextMisses = consecutiveMisses + 1;
        const msg = formatRejectionMessage(res.reason, res.hint);
        setConsecutiveMisses(nextMisses);
        setFeedback({ text: msg, tone: 'error' });
        setRejectFlashPath(svgPath);
        triggerShake();
        setTimeout(() => setRejectFlashPath(null), 340);
        if (shouldShowProgressiveHint(nextMisses)) {
          startGhostAnimation();
        }
        onStrokeRejected?.(msg, nextMisses);
      }
    },
    [
      consecutiveMisses,
      currentStrokeIdx,
      onCharacterComplete,
      onStrokeAccepted,
      onStrokeRejected,
      size,
      startGhostAnimation,
      strokes,
      totalStrokes,
      triggerShake,
    ],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (disabled || isComplete) return;
      if (pencilOnly && e.pointerType !== 'pen') return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        if (__DEV__) console.warn('[PencilCanvas.web] setPointerCapture skipped:', err);
      }
      activePointerIdRef.current = e.pointerId;
      const pt = toCanvasPoint(e.nativeEvent, canvas);
      activeStrokeRef.current = [pt];
      setLivePath(buildPixelBrushSvgPath([pt], size));
    },
    [disabled, isComplete, pencilOnly, size, toCanvasPoint],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      e.preventDefault();
      const raw = e.nativeEvent;
      const coalesced =
        typeof raw.getCoalescedEvents === 'function' ? raw.getCoalescedEvents() : [];
      const batch = coalesced.length > 0 ? coalesced : [raw];
      const next = batch.map((ev) => toCanvasPoint(ev, canvas));
      activeStrokeRef.current = [...activeStrokeRef.current, ...next];
      setLivePath(buildPixelBrushSvgPath(activeStrokeRef.current, size));
    },
    [size, toCanvasPoint],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      const canvas = canvasRef.current;
      if (canvas) {
        try {
          if (canvas.hasPointerCapture?.(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
          }
        } catch (err) {
          if (__DEV__) console.warn('[PencilCanvas.web] releasePointerCapture skipped:', err);
        }
      }
      activePointerIdRef.current = null;
      const pts = canvas
        ? [...activeStrokeRef.current, toCanvasPoint(e.nativeEvent, canvas)]
        : activeStrokeRef.current;
      activeStrokeRef.current = [];
      finalizeStroke(pts);
    },
    [finalizeStroke, toCanvasPoint],
  );

  const handlePointerCancel = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture?.(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch (err) {
        if (__DEV__) console.warn('[PencilCanvas.web] releasePointerCapture skipped:', err);
      }
    }
    activePointerIdRef.current = null;
    activeStrokeRef.current = [];
    setLivePath('');
  }, []);

  return (
    <View style={styles.wrapper}>
      <Animated.View
        style={[
          styles.frame,
          {
            width: size + 3,
            height: size + 3,
            borderColor: feedback?.tone === 'error' ? palette.accent : palette.borderStrong,
            backgroundColor: palette.surface,
            transform: [{ translateX: shakeAnim }],
          },
        ]}
      >
        {React.createElement('canvas', {
          ref: canvasRef,
          onPointerDown: handlePointerDown,
          onPointerMove: handlePointerMove,
          onPointerUp: handlePointerUp,
          onPointerCancel: handlePointerCancel,
          style: {
            width: size,
            height: size,
            display: 'block',
            touchAction: 'none',
            cursor: disabled || isComplete ? 'default' : 'crosshair',
            userSelect: 'none',
          },
        })}
      </Animated.View>

      <View style={styles.footerRow}>
        <Text style={[styles.counter, { color: palette.inkMuted }]}>
          {totalStrokes > 0
            ? `Stroke ${Math.min(currentStrokeIdx + (isComplete ? 0 : 1), totalStrokes)} / ${totalStrokes}`
            : 'No stroke data'}
        </Text>
        {feedback ? (
          <View
            style={[
              styles.pill,
              {
                backgroundColor:
                  feedback.tone === 'error' ? palette.accentSoft : palette.sageSoft,
              },
            ]}
          >
            <Text
              style={[
                styles.pillText,
                { color: feedback.tone === 'error' ? palette.accent : palette.sage },
              ]}
            >
              {feedback.text}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function PencilCanvas(props: PencilCanvasProps): React.JSX.Element {
  return <PencilCanvasInner key={props.char} {...props} />;
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: 10,
  },
  frame: {
    borderRadius: 4,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  footerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
    paddingHorizontal: 4,
  },
  counter: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
  },
  pillText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
});
