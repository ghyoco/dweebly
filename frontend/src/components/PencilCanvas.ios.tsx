import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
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
import { FONTS } from '../theme/tokens';
import {
  evaluateStroke,
  samplePathAtProgress,
  shouldShowProgressiveHint,
  slicePathByProgress,
  type InkPoint,
} from '../engine';
import {
  buildPixelBrushSvgPath,
  extractNormalizedPolylines,
  formatRejectionMessage,
  normalizeInkPoint,
  polylineToPixelSvgPath,
} from './PencilCanvas.helpers';
import type { AcceptedStroke, PencilCanvasProps } from './PencilCanvas.types';

function makeSkiaPath(svg: string) {
  if (!svg) return null;
  return Skia.Path.MakeFromSVGString(svg);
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
  const activeStrokeRef = useRef<InkPoint[]>([]);
  const [shakeAnim] = useState(() => new Animated.Value(0));

  const [acceptedStrokes, setAcceptedStrokes] = useState<AcceptedStroke[]>([]);
  const [consecutiveMisses, setConsecutiveMisses] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'error' | 'ok' } | null>(null);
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

  const startGhostAnimation = useCallback(() => {
    if (isComplete || !referencePolylines[currentStrokeIdx]) return;
    let rafId = 0;
    const start = Date.now();
    const duration = 950;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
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
      disabled,
      isComplete,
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

  const handleStrokeCancel = useCallback(() => {
    activeStrokeRef.current = [];
    setLivePath('');
  }, []);

  const showAutoGhost = !isComplete && shouldShowProgressiveHint(consecutiveMisses);
  const activeRef = referencePolylines[currentStrokeIdx];
  const ghostTip =
    activeRef && ghostProgress !== null ? samplePathAtProgress(activeRef, ghostProgress) : null;
  const ghostPartialSvg =
    activeRef && ghostProgress !== null
      ? polylineToPixelSvgPath(slicePathByProgress(activeRef, ghostProgress), size)
      : '';

  const half = size / 2;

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
        <Canvas style={{ width: size, height: size }}>
          <Rect x={0} y={0} width={size} height={size} color={palette.surface} />
          <Line p1={vec(half, 10)} p2={vec(half, size - 10)} color={palette.gridLine} strokeWidth={1}>
            <DashPathEffect intervals={[6, 6]} />
          </Line>
          <Line p1={vec(10, half)} p2={vec(size - 10, half)} color={palette.gridLine} strokeWidth={1}>
            <DashPathEffect intervals={[6, 6]} />
          </Line>
          <Rect
            x={size * 0.12}
            y={size * 0.12}
            width={size * 0.76}
            height={size * 0.76}
            style="stroke"
            strokeWidth={1}
            color={palette.border}
          />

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

          {showAutoGhost && referenceSvgPaths[currentStrokeIdx]
            ? (() => {
                const p = makeSkiaPath(referenceSvgPaths[currentStrokeIdx]!);
                return p ? (
                  <Path
                    path={p}
                    style="stroke"
                    strokeWidth={Math.max(6, size * 0.032)}
                    strokeCap="round"
                    strokeJoin="round"
                    color={palette.ghostStroke}
                  />
                ) : null;
              })()
            : null}

          {ghostPartialSvg
            ? (() => {
                const p = makeSkiaPath(ghostPartialSvg);
                return p ? (
                  <Path
                    path={p}
                    style="stroke"
                    strokeWidth={Math.max(6, size * 0.032)}
                    strokeCap="round"
                    strokeJoin="round"
                    color={palette.ghostCurrent}
                  />
                ) : null;
              })()
            : null}

          {ghostTip ? (
            <Circle cx={ghostTip.x * size} cy={ghostTip.y * size} r={6} color={palette.accent} />
          ) : null}

          {acceptedStrokes.map((st, idx) => {
            const p = makeSkiaPath(st.svgPath);
            return p ? <Path key={`acc-${idx}`} path={p} color={palette.ink} /> : null;
          })}

          {rejectFlashPath
            ? (() => {
                const p = makeSkiaPath(rejectFlashPath);
                return p ? <Path path={p} color={palette.accent} /> : null;
              })()
            : null}

          {livePath
            ? (() => {
                const p = makeSkiaPath(livePath);
                return p ? <Path path={p} color={palette.ink} /> : null;
              })()
            : null}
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
