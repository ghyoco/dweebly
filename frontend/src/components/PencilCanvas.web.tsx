import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, Check } from 'lucide-react-native';
import {
  evaluateStroke,
  samplePathAtProgress,
  shouldShowProgressiveHint,
  slicePathByProgress,
  type InkPoint,
  type Point2D,
} from '../engine';
import { useStrokeGuide } from '../hooks/useStrokeGuide';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { cardShadowStyle, FONTS, type ThemePalette } from '../theme/tokens';
import {
  buildPixelBrushSvgPath,
  buildPriorStrokePairs,
  extractNormalizedPolylines,
  formatRejectionMessage,
  formatStrokeCounter,
  normalizeInkPoint,
  resolveCanvasBorderColor,
} from './PencilCanvas.helpers';
import type { AcceptedStroke, CanvasFeedback, PencilCanvasProps } from './PencilCanvas.types';

const WEB_STATUS_PROPS =
  Platform.OS === 'web' ? ({ role: 'status' } as Record<string, unknown>) : undefined;

const DECORATIVE_PROPS = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants' as const,
  ...(Platform.OS === 'web' ? ({ 'aria-hidden': true } as Record<string, unknown>) : undefined),
};

function drawGenkoGrid(
  ctx: CanvasRenderingContext2D,
  size: number,
  gridLineColor: string,
  gridInnerBorderColor: string,
): void {
  const half = size / 2;
  ctx.save();
  ctx.strokeStyle = gridLineColor;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(half, 10);
  ctx.lineTo(half, size - 10);
  ctx.moveTo(10, half);
  ctx.lineTo(size - 10, half);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = gridInnerBorderColor;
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

function drawDot(
  ctx: CanvasRenderingContext2D,
  pt: Point2D,
  size: number,
  radius: number,
  color: string,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(pt.x * size, pt.y * size, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBrushPath(ctx: CanvasRenderingContext2D, svgPath: string, color: string): void {
  if (!svgPath || typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.fill(new Path2D(svgPath));
  ctx.restore();
}

function drawGhostGuide(
  ctx: CanvasRenderingContext2D,
  activeRef: Point2D[],
  size: number,
  palette: ThemePalette,
  showAutoGhost: boolean,
  ghostProgress: number | null,
): void {
  if (showAutoGhost) {
    drawPolyline(ctx, activeRef, size, palette.ghostStroke, Math.max(6, size * 0.032));
  }
  if (ghostProgress !== null) {
    const tip = samplePathAtProgress(activeRef, ghostProgress);
    const partial = slicePathByProgress(activeRef, ghostProgress);
    drawPolyline(ctx, partial, size, palette.ghostCurrent, Math.max(6, size * 0.032));
    drawDot(ctx, tip, size, 6, palette.primary);
  } else if (showAutoGhost && activeRef[0]) {
    drawDot(ctx, activeRef[0], size, 5, palette.primary);
  }
}

function releaseCaptureSafely(canvas: HTMLCanvasElement | null, pointerId: number): void {
  if (!canvas) return;
  try {
    if (canvas.hasPointerCapture?.(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
  } catch (err) {
    if (__DEV__) console.warn('[PencilCanvas.web] releasePointerCapture skipped:', err);
  }
}

function CanvasFooter({
  currentStrokeIdx,
  totalStrokes,
  isComplete,
  demonstrating,
  feedback,
  palette,
}: {
  currentStrokeIdx: number;
  totalStrokes: number;
  isComplete: boolean;
  demonstrating: boolean;
  feedback: CanvasFeedback | null;
  palette: ThemePalette;
}): React.JSX.Element {
  const isError = feedback?.tone === 'error';
  const pillColor = isError ? palette.danger : palette.success;
  const pillBg = isError ? palette.dangerSoft : palette.successSoft;

  return (
    <View style={styles.footerRow}>
      <Text style={[styles.counter, { color: palette.inkMuted }]}>
        {demonstrating ? `Demo · Stroke ${currentStrokeIdx + 1} / ${totalStrokes}`
          : formatStrokeCounter(currentStrokeIdx, totalStrokes, isComplete)}
      </Text>
      <View style={styles.feedbackSlot} accessibilityLiveRegion="polite" {...WEB_STATUS_PROPS}>
        {feedback ? (
          <View style={[styles.pill, { backgroundColor: pillBg, borderColor: pillColor }]}>
            <View style={styles.pillIcon} {...DECORATIVE_PROPS}>
              {isError ? (
                <AlertCircle size={13} color={pillColor} strokeWidth={1.75} />
              ) : (
                <Check size={13} color={pillColor} strokeWidth={2} />
              )}
            </View>
            <Text style={[styles.pillText, { color: pillColor }]}>{feedback.text}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function PencilCanvasInner({
  char,
  accessibilityLabel,
  strokes,
  palette,
  pencilOnly,
  size,
  showReferenceOverlay,
  autoDemo,
  ghostTrigger,
  disabled = false,
  onStrokeAccepted,
  onStrokeRejected,
  onCharacterComplete,
}: PencilCanvasProps): React.JSX.Element {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<InkPoint[]>([]);
  const activePointerIdRef = useRef<number | null>(null);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shakeAnim] = useState(() => new Animated.Value(0));

  const [acceptedStrokes, setAcceptedStrokes] = useState<AcceptedStroke[]>([]);
  const [consecutiveMisses, setConsecutiveMisses] = useState(0);
  const [feedback, setFeedback] = useState<CanvasFeedback | null>(null);
  const [rejectFlashPath, setRejectFlashPath] = useState<string | null>(null);
  const [livePath, setLivePath] = useState<string>('');

  const referencePolylines = useMemo(() => extractNormalizedPolylines(strokes), [strokes]);
  const totalStrokes = strokes?.paths.length ?? 0;
  const currentStrokeIdx = acceptedStrokes.length;
  const isComplete = totalStrokes > 0 && currentStrokeIdx >= totalStrokes;

  const { frame, stop, play: startGhostAnimation } = useStrokeGuide(
    currentStrokeIdx, totalStrokes, autoDemo, ghostTrigger, reducedMotion,
  );
  const guideIndex = frame?.index ?? currentStrokeIdx;
  const ghostProgress = frame?.progress ?? null;
  const demonstrating = frame?.demo ?? false;

  useEffect(() => () => {
    if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
  }, []);

  const triggerShake = useCallback(() => {
    if (reducedMotion) return;
    const useNativeDriver = Platform.OS !== 'web';
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 7, duration: 45, useNativeDriver }),
      Animated.timing(shakeAnim, { toValue: -7, duration: 55, useNativeDriver }),
      Animated.timing(shakeAnim, { toValue: 4, duration: 45, useNativeDriver }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 45, useNativeDriver }),
    ]).start();
  }, [reducedMotion, shakeAnim]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = palette.canvasPaper;
    ctx.fillRect(0, 0, size, size);
    drawGenkoGrid(ctx, size, palette.gridLine, palette.gridInnerBorder);

    if (showReferenceOverlay || demonstrating) {
      referencePolylines.forEach((poly, idx) => {
        const ink = demonstrating && idx < guideIndex ? palette.canvasInk : palette.ghostStroke;
        drawPolyline(ctx, poly, size, ink, Math.max(5, size * 0.028));
      });
    }

    const showAutoGhost = !isComplete && shouldShowProgressiveHint(consecutiveMisses);
    const activeRef = referencePolylines[guideIndex];
    if (activeRef && (showAutoGhost || ghostProgress !== null)) {
      drawGhostGuide(ctx, activeRef, size, palette, showAutoGhost, ghostProgress);
    }

    for (const stroke of acceptedStrokes) {
      drawBrushPath(ctx, stroke.svgPath, palette.canvasInk);
    }
    if (rejectFlashPath) drawBrushPath(ctx, rejectFlashPath, palette.danger);
    if (livePath) drawBrushPath(ctx, livePath, palette.canvasInk);
  }, [
    acceptedStrokes,
    consecutiveMisses,
    demonstrating,
    guideIndex,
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
      return normalizeInkPoint(
        ev.clientX - rect.left,
        ev.clientY - rect.top,
        size,
        ev.pressure,
        ev.timeStamp,
      );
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
      const priorStrokes = buildPriorStrokePairs(acceptedStrokes, strokes?.paths ?? []);
      const res = evaluateStroke(points, expectedPath, strokes?.viewBox ?? 109, { priorStrokes });
      const svgPath = buildPixelBrushSvgPath(points, size);
      setLivePath('');

      if (res.accepted) {
        const nextCount = currentStrokeIdx + 1;
        setAcceptedStrokes((prev) => [...prev, { points, svgPath }]);
        setConsecutiveMisses(0);
        setFeedback({ text: `Stroke ${nextCount}/${totalStrokes}`, tone: 'ok' });
        onStrokeAccepted?.(nextCount, totalStrokes);
        if (nextCount >= totalStrokes) onCharacterComplete?.();
        return;
      }

      const nextMisses = consecutiveMisses + 1;
      const msg = formatRejectionMessage(res.reason, res.hint);
      setConsecutiveMisses(nextMisses);
      setFeedback({ text: msg, tone: 'error' });
      setRejectFlashPath(svgPath);
      triggerShake();
      if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
      rejectTimerRef.current = setTimeout(() => setRejectFlashPath(null), 340);
      if (!reducedMotion && shouldShowProgressiveHint(nextMisses)) startGhostAnimation();
      onStrokeRejected?.(msg, nextMisses);
    },
    [
      acceptedStrokes,
      consecutiveMisses,
      currentStrokeIdx,
      onCharacterComplete,
      onStrokeAccepted,
      onStrokeRejected,
      reducedMotion,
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
      stop();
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
    [disabled, isComplete, pencilOnly, size, stop, toCanvasPoint],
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
      releaseCaptureSafely(canvas, e.pointerId);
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
    releaseCaptureSafely(canvasRef.current, e.pointerId);
    activePointerIdRef.current = null;
    activeStrokeRef.current = [];
    setLivePath('');
  }, []);

  const frameBorderColor = resolveCanvasBorderColor(palette, isComplete, feedback?.tone);

  return (
    <View style={[styles.wrapper, { width: size + 3 }]}>
      <Animated.View
        style={[
          styles.frame,
          cardShadowStyle(palette),
          {
            width: size + 3,
            height: size + 3,
            borderWidth: 1.5,
            borderColor: frameBorderColor,
            borderTopColor: frameBorderColor,
            backgroundColor: palette.canvasPaper,
            transform: [{ translateX: shakeAnim }],
          },
        ]}
      >
        {React.createElement('canvas', {
          ref: canvasRef,
          'aria-label': accessibilityLabel ?? `Writing canvas for ${char}`,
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

      <CanvasFooter
        demonstrating={demonstrating}
        currentStrokeIdx={guideIndex}
        totalStrokes={totalStrokes}
        isComplete={isComplete}
        feedback={feedback}
        palette={palette}
      />
    </View>
  );
}

export function PencilCanvas(props: PencilCanvasProps): React.JSX.Element {
  return <PencilCanvasInner key={props.char} {...props} />;
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    maxWidth: '100%',
    gap: 10,
  },
  frame: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  footerRow: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
    rowGap: 6,
    minHeight: 28,
    paddingHorizontal: 4,
  },
  counter: {
    flexShrink: 0,
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  feedbackSlot: {
    flexShrink: 1,
    maxWidth: '100%',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  pillIcon: {
    flexShrink: 0,
  },
  pillText: {
    flexShrink: 1,
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
});
