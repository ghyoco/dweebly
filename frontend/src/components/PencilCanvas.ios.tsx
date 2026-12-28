import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, Check } from 'lucide-react-native';
import {
  Canvas,
  Circle,
  DashPathEffect,
  Line,
  Path,
  Rect,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import { ApplePencilView, type PencilPoint } from '../../modules/apple-pencil-view';
import {
  evaluateStroke,
  samplePathAtProgress,
  shouldShowProgressiveHint,
  slicePathByProgress,
  type InkPoint,
  type Point2D,
} from '../engine';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { cardShadowStyle, FONTS, type ThemePalette } from '../theme/tokens';
import {
  buildPixelBrushSvgPath,
  extractNormalizedPolylines,
  formatRejectionMessage,
  formatStrokeCounter,
  normalizeInkPoint,
  polylineToPixelSvgPath,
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

function makeSkiaPath(svg: string) {
  if (!svg) return null;
  return Skia.Path.MakeFromSVGString(svg);
}

function SkiaStrokeGuideLayer({
  size,
  palette,
  showReferenceOverlay,
  referenceSvgPaths,
  showAutoGhost,
  currentStrokeIdx,
  activeRef,
  ghostProgress,
}: {
  size: number;
  palette: ThemePalette;
  showReferenceOverlay: boolean;
  referenceSvgPaths: string[];
  showAutoGhost: boolean;
  currentStrokeIdx: number;
  activeRef: Point2D[] | undefined;
  ghostProgress: number | null;
}): React.JSX.Element {
  const ghostTip =
    activeRef && ghostProgress !== null ? samplePathAtProgress(activeRef, ghostProgress) : null;
  const ghostPartialSvg =
    activeRef && ghostProgress !== null
      ? polylineToPixelSvgPath(slicePathByProgress(activeRef, ghostProgress), size)
      : '';
  const autoGhostPath =
    showAutoGhost && referenceSvgPaths[currentStrokeIdx]
      ? makeSkiaPath(referenceSvgPaths[currentStrokeIdx]!)
      : null;
  const partialPath = makeSkiaPath(ghostPartialSvg);

  return (
    <>
      {showReferenceOverlay
        ? referenceSvgPaths.map((svg, idx) => {
            const p = makeSkiaPath(svg);
            return p ? (
              <Path
                key={`ref-${idx}`}
                path={p}
                style="stroke"
                strokeWidth={Math.max(5, size * 0.028)}
                strokeCap="round"
                strokeJoin="round"
                color={palette.ghostStroke}
              />
            ) : null;
          })
        : null}

      {autoGhostPath ? (
        <Path
          path={autoGhostPath}
          style="stroke"
          strokeWidth={Math.max(6, size * 0.032)}
          strokeCap="round"
          strokeJoin="round"
          color={palette.ghostStroke}
        />
      ) : null}

      {partialPath ? (
        <Path
          path={partialPath}
          style="stroke"
          strokeWidth={Math.max(6, size * 0.032)}
          strokeCap="round"
          strokeJoin="round"
          color={palette.ghostCurrent}
        />
      ) : null}

      {ghostTip ? (
        <Circle cx={ghostTip.x * size} cy={ghostTip.y * size} r={6} color={palette.primary} />
      ) : showAutoGhost && activeRef?.[0] ? (
        <Circle
          cx={activeRef[0].x * size}
          cy={activeRef[0].y * size}
          r={5}
          color={palette.primary}
        />
      ) : null}
    </>
  );
}

function SkiaInkLayer({
  acceptedStrokes,
  rejectFlashPath,
  livePath,
  palette,
}: {
  acceptedStrokes: AcceptedStroke[];
  rejectFlashPath: string | null;
  livePath: string;
  palette: ThemePalette;
}): React.JSX.Element {
  const rejectPath = rejectFlashPath ? makeSkiaPath(rejectFlashPath) : null;
  const activePath = makeSkiaPath(livePath);

  return (
    <>
      {acceptedStrokes.map((st, idx) => {
        const p = makeSkiaPath(st.svgPath);
        return p ? <Path key={`acc-${idx}`} path={p} color={palette.canvasInk} /> : null;
      })}
      {rejectPath ? <Path path={rejectPath} color={palette.danger} /> : null}
      {activePath ? <Path path={activePath} color={palette.canvasInk} /> : null}
    </>
  );
}

function CanvasFooter({
  currentStrokeIdx,
  totalStrokes,
  isComplete,
  feedback,
  palette,
}: {
  currentStrokeIdx: number;
  totalStrokes: number;
  isComplete: boolean;
  feedback: CanvasFeedback | null;
  palette: ThemePalette;
}): React.JSX.Element {
  const isError = feedback?.tone === 'error';
  const pillColor = isError ? palette.danger : palette.success;
  const pillBg = isError ? palette.dangerSoft : palette.successSoft;

  return (
    <View style={styles.footerRow}>
      <Text style={[styles.counter, { color: palette.inkMuted }]}>
        {formatStrokeCounter(currentStrokeIdx, totalStrokes, isComplete)}
      </Text>
      <View accessibilityLiveRegion="polite" {...WEB_STATUS_PROPS}>
        {feedback ? (
          <View style={[styles.pill, { backgroundColor: pillBg, borderColor: pillColor }]}>
            <View {...DECORATIVE_PROPS}>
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
  const reducedMotion = useReducedMotion();
  const activeStrokeRef = useRef<InkPoint[]>([]);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ghostTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ghostRafRef = useRef<number>(0);
  const [shakeAnim] = useState(() => new Animated.Value(0));

  const [acceptedStrokes, setAcceptedStrokes] = useState<AcceptedStroke[]>([]);
  const [consecutiveMisses, setConsecutiveMisses] = useState(0);
  const [feedback, setFeedback] = useState<CanvasFeedback | null>(null);
  const [rejectFlashPath, setRejectFlashPath] = useState<string | null>(null);
  const [ghostProgress, setGhostProgress] = useState<number | null>(null);
  const [livePath, setLivePath] = useState<string>('');

  const referencePolylines = useMemo(() => extractNormalizedPolylines(strokes), [strokes]);
  const referenceSvgPaths = useMemo(
    () => referencePolylines.map((poly) => polylineToPixelSvgPath(poly, size)),
    [referencePolylines, size],
  );
  const totalStrokes = strokes?.paths.length ?? 0;
  const currentStrokeIdx = acceptedStrokes.length;
  const isComplete = totalStrokes > 0 && currentStrokeIdx >= totalStrokes;

  useEffect(() => {
    return () => {
      if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
      if (ghostTimerRef.current) clearTimeout(ghostTimerRef.current);
      if (ghostRafRef.current) cancelAnimationFrame(ghostRafRef.current);
    };
  }, []);

  const startGhostAnimation = useCallback(() => {
    if (isComplete || !referencePolylines[currentStrokeIdx]) return;
    if (ghostTimerRef.current) clearTimeout(ghostTimerRef.current);
    if (ghostRafRef.current) cancelAnimationFrame(ghostRafRef.current);
    const start = Date.now();
    const duration = 950;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      setGhostProgress(t);
      if (t < 1) {
        ghostRafRef.current = requestAnimationFrame(step);
      } else {
        ghostRafRef.current = 0;
        ghostTimerRef.current = setTimeout(() => setGhostProgress(null), 420);
      }
    };
    ghostRafRef.current = requestAnimationFrame(step);
    return () => {
      if (ghostRafRef.current) {
        cancelAnimationFrame(ghostRafRef.current);
        ghostRafRef.current = 0;
      }
    };
  }, [currentStrokeIdx, isComplete, referencePolylines]);

  useEffect(() => {
    if (ghostTrigger === 0) return;
    return startGhostAnimation();
  }, [ghostTrigger, startGhostAnimation]);

  const triggerShake = useCallback(() => {
    if (reducedMotion) return;
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 7, duration: 45, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -7, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 4, duration: 45, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 45, useNativeDriver: true }),
    ]).start();
  }, [reducedMotion, shakeAnim]);

  const handleStrokeStart = useCallback(
    (pt: PencilPoint) => {
      if (disabled || isComplete) return;
      const norm = normalizeInkPoint(pt.x, pt.y, size, pt.pressure, pt.timestamp);
      activeStrokeRef.current = [norm];
      setLivePath(buildPixelBrushSvgPath([norm], size));
    },
    [disabled, isComplete, size],
  );

  const handleStrokeMove = useCallback(
    (points: PencilPoint[]) => {
      if (disabled || isComplete || activeStrokeRef.current.length === 0) return;
      const mapped = points.map((pt) =>
        normalizeInkPoint(pt.x, pt.y, size, pt.pressure, pt.timestamp),
      );
      activeStrokeRef.current = [...activeStrokeRef.current, ...mapped];
      setLivePath(buildPixelBrushSvgPath(activeStrokeRef.current, size));
    },
    [disabled, isComplete, size],
  );

  const handleStrokeEnd = useCallback(
    (pt: PencilPoint) => {
      if (disabled || isComplete) return;
      const finalPt = normalizeInkPoint(pt.x, pt.y, size, pt.pressure, pt.timestamp);
      const pts = [...activeStrokeRef.current, finalPt];
      activeStrokeRef.current = [];
      setLivePath('');

      const expectedPath = strokes?.paths[currentStrokeIdx];
      if (!expectedPath || pts.length < 2) return;

      const res = evaluateStroke(pts, expectedPath, strokes?.viewBox ?? 109);
      const svgPath = buildPixelBrushSvgPath(pts, size);

      if (res.accepted) {
        const nextCount = currentStrokeIdx + 1;
        setAcceptedStrokes((prev) => [...prev, { points: pts, svgPath }]);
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
      consecutiveMisses,
      currentStrokeIdx,
      disabled,
      isComplete,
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

  const handleStrokeCancel = useCallback(() => {
    activeStrokeRef.current = [];
    setLivePath('');
  }, []);

  const showAutoGhost = !isComplete && shouldShowProgressiveHint(consecutiveMisses);
  const frameBorderColor = resolveCanvasBorderColor(palette, isComplete, feedback?.tone);
  const half = size / 2;

  return (
    <View style={styles.wrapper}>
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
        <Canvas style={{ width: size, height: size }}>
          <Rect x={0} y={0} width={size} height={size} color={palette.canvasPaper} />
          <Line
            p1={vec(half, 10)}
            p2={vec(half, size - 10)}
            color={palette.gridLine}
            strokeWidth={1}
          >
            <DashPathEffect intervals={[6, 6]} />
          </Line>
          <Line
            p1={vec(10, half)}
            p2={vec(size - 10, half)}
            color={palette.gridLine}
            strokeWidth={1}
          >
            <DashPathEffect intervals={[6, 6]} />
          </Line>
          <Rect
            x={size * 0.12}
            y={size * 0.12}
            width={size * 0.76}
            height={size * 0.76}
            style="stroke"
            strokeWidth={1}
            color={palette.gridInnerBorder}
          />
          <SkiaStrokeGuideLayer
            size={size}
            palette={palette}
            showReferenceOverlay={showReferenceOverlay}
            referenceSvgPaths={referenceSvgPaths}
            showAutoGhost={showAutoGhost}
            currentStrokeIdx={currentStrokeIdx}
            activeRef={referencePolylines[currentStrokeIdx]}
            ghostProgress={ghostProgress}
          />
          <SkiaInkLayer
            acceptedStrokes={acceptedStrokes}
            rejectFlashPath={rejectFlashPath}
            livePath={livePath}
            palette={palette}
          />
        </Canvas>

        <ApplePencilView
          pencilOnly={pencilOnly}
          style={StyleSheet.absoluteFill}
          onStrokeStart={handleStrokeStart}
          onStrokeMove={handleStrokeMove}
          onStrokeEnd={handleStrokeEnd}
          onStrokeCancel={handleStrokeCancel}
        />
      </Animated.View>

      <CanvasFooter
        currentStrokeIdx={currentStrokeIdx}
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
    gap: 10,
  },
  frame: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  footerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 28,
    paddingHorizontal: 4,
  },
  counter: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
});
