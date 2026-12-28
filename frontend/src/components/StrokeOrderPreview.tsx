import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Pause, Play, RotateCcw } from 'lucide-react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import {
  samplePathAtProgress,
  slicePathByProgress,
  type CharacterStrokes,
  type Point2D,
} from '../engine';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { cardShadowStyle, FONTS, type ThemePalette } from '../theme/tokens';
import { extractNormalizedPolylines, polylineToPixelSvgPath } from './PencilCanvas.helpers';
import { ShinkaiPressable } from './ShinkaiPressable';

export interface StrokeOrderPreviewProps {
  strokes: CharacterStrokes | readonly string[] | undefined;
  palette: ThemePalette;
  size?: number;
}

type PlaybackMode = 'static' | 'playing' | 'paused';

const STROKE_DURATION_MS = 680;

const DECORATIVE_PROPS = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants' as const,
  ...(Platform.OS === 'web' ? ({ 'aria-hidden': true } as Record<string, unknown>) : undefined),
};

function clampCoord(value: number, margin: number, size: number): number {
  return Math.min(size - margin, Math.max(margin, value));
}

function getStrokeKey(strokes: CharacterStrokes | readonly string[] | undefined): string {
  if (!strokes) return '';
  if (Array.isArray(strokes)) return strokes.join('|');
  const data = strokes as CharacterStrokes;
  return `${data.viewBox}:${data.paths.join('|')}`;
}

function GridOverlaySvg({
  size,
  palette,
}: {
  size: number;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <>
      <Line
        x1={size / 2}
        y1={8}
        x2={size / 2}
        y2={size - 8}
        stroke={palette.gridLine}
        strokeDasharray="6 6"
        strokeWidth={1}
      />
      <Line
        x1={8}
        y1={size / 2}
        x2={size - 8}
        y2={size / 2}
        stroke={palette.gridLine}
        strokeDasharray="6 6"
        strokeWidth={1}
      />
      <Rect
        x={size * 0.12}
        y={size * 0.12}
        width={size * 0.76}
        height={size * 0.76}
        stroke={palette.gridInnerBorder}
        strokeWidth={1}
        fill="none"
      />
    </>
  );
}

function StaticStrokesSvg({
  polylines,
  size,
  palette,
}: {
  polylines: Point2D[][];
  size: number;
  palette: ThemePalette;
}): React.JSX.Element {
  const strokeWidth = Math.max(4, size * 0.032);
  const badgeRadius = Math.max(7, Math.min(8.5, size * 0.046));
  const margin = badgeRadius + 2;

  return (
    <>
      {polylines.map((poly, idx) => (
        <Path
          key={`static-${idx}`}
          d={polylineToPixelSvgPath(poly, size)}
          stroke={palette.canvasInk}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
      {polylines.map((poly, idx) => {
        const start = poly[0];
        if (!start) return null;
        const cx = clampCoord(start.x * size, margin, size);
        const cy = clampCoord(start.y * size, margin, size);
        return (
          <React.Fragment key={`num-${idx}`}>
            <Circle cx={cx} cy={cy} r={badgeRadius} fill={palette.primary} />
            <SvgText
              x={cx}
              y={cy + 3.5}
              fill={palette.primaryInk}
              fontSize={10}
              fontWeight="700"
              textAnchor="middle"
            >
              {idx + 1}
            </SvgText>
          </React.Fragment>
        );
      })}
    </>
  );
}

function AnimatedStrokesSvg({
  polylines,
  strokeIndex,
  progress,
  size,
  palette,
}: {
  polylines: Point2D[][];
  strokeIndex: number;
  progress: number;
  size: number;
  palette: ThemePalette;
}): React.JSX.Element {
  const activePoly = polylines[strokeIndex];
  const tip = activePoly ? samplePathAtProgress(activePoly, progress) : null;
  const startPt = activePoly?.[0] ?? null;
  const activeSvg = activePoly
    ? polylineToPixelSvgPath(slicePathByProgress(activePoly, progress), size)
    : '';

  return (
    <>
      {polylines.map((poly, idx) => (
        <Path
          key={`bg-${idx}`}
          d={polylineToPixelSvgPath(poly, size)}
          stroke={idx < strokeIndex ? palette.canvasInk : palette.ghostStroke}
          strokeWidth={Math.max(4, size * 0.032)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
      {activeSvg ? (
        <Path
          d={activeSvg}
          stroke={palette.primary}
          strokeWidth={Math.max(4.5, size * 0.036)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : null}
      {startPt ? (
        <Circle
          cx={startPt.x * size}
          cy={startPt.y * size}
          r={4}
          fill={palette.canvasPaper}
          stroke={palette.primary}
          strokeWidth={2}
        />
      ) : null}
      {tip ? (
        <Circle cx={tip.x * size} cy={tip.y * size} r={4.5} fill={palette.primary} />
      ) : null}
    </>
  );
}

function PreviewControls({
  totalStrokes,
  mode,
  strokeIndex,
  palette,
  onTogglePlay,
  onReplay,
}: {
  totalStrokes: number;
  mode: PlaybackMode;
  strokeIndex: number;
  palette: ThemePalette;
  onTogglePlay: () => void;
  onReplay: () => void;
}): React.JSX.Element {
  const isPlaying = mode === 'playing';
  const caption =
    totalStrokes === 0
      ? 'No stroke data'
      : mode === 'static'
        ? `${totalStrokes} ${totalStrokes === 1 ? 'stroke' : 'strokes'}`
        : `Stroke ${Math.min(strokeIndex + 1, totalStrokes)} of ${totalStrokes}`;

  return (
    <View style={styles.controlsBlock}>
      <Text style={[styles.caption, { color: palette.inkMuted }]}>{caption}</Text>
      {totalStrokes > 0 ? (
        <View style={styles.btnRow}>
          <ShinkaiPressable
            onPress={onTogglePlay}
            accessibilityLabel={
              isPlaying ? 'Pause stroke order animation' : 'Play stroke order animation'
            }
            style={({ pressed }) => [
              styles.ctrlBtn,
              {
                backgroundColor: isPlaying ? palette.primarySoft : palette.surface,
                borderColor: isPlaying ? palette.primary : palette.borderStrong,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View {...DECORATIVE_PROPS}>
              {isPlaying ? (
                <Pause size={14} color={palette.primary} strokeWidth={1.75} />
              ) : (
                <Play size={14} color={palette.ink} strokeWidth={1.75} />
              )}
            </View>
            <Text style={[styles.ctrlText, { color: isPlaying ? palette.primary : palette.ink }]}>
              {isPlaying ? 'Pause' : 'Play'}
            </Text>
          </ShinkaiPressable>

          <ShinkaiPressable
            onPress={onReplay}
            accessibilityLabel="Replay stroke order animation"
            style={({ pressed }) => [
              styles.ctrlBtn,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderStrong,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View {...DECORATIVE_PROPS}>
              <RotateCcw size={14} color={palette.ink} strokeWidth={1.75} />
            </View>
            <Text style={[styles.ctrlText, { color: palette.ink }]}>Replay</Text>
          </ShinkaiPressable>
        </View>
      ) : null}
    </View>
  );
}

function StrokeOrderPreviewInner({
  polylines,
  palette,
  size,
  initialMode,
}: {
  polylines: Point2D[][];
  palette: ThemePalette;
  size: number;
  initialMode: PlaybackMode;
}): React.JSX.Element {
  const [mode, setMode] = useState<PlaybackMode>(initialMode);
  const [strokeIndex, setStrokeIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [playRunId, setPlayRunId] = useState(0);
  const resumeRef = useRef({ idx: 0, progress: 0 });

  useEffect(() => {
    if (mode !== 'playing' || polylines.length === 0) return;
    let rafId = 0;
    let currentIdx = Math.min(resumeRef.current.idx, polylines.length - 1);
    let start = Date.now() - resumeRef.current.progress * STROKE_DURATION_MS;

    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / STROKE_DURATION_MS);
      resumeRef.current = { idx: currentIdx, progress: t };
      setStrokeIndex(currentIdx);
      setProgress(t);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else if (currentIdx + 1 < polylines.length) {
        currentIdx += 1;
        start = Date.now();
        rafId = requestAnimationFrame(tick);
      } else {
        resumeRef.current = { idx: 0, progress: 0 };
        setMode('static');
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mode, polylines, playRunId]);

  const handleTogglePlay = useCallback(() => {
    if (mode === 'playing') {
      setMode('paused');
      return;
    }
    if (mode === 'static') {
      resumeRef.current = { idx: 0, progress: 0 };
      setStrokeIndex(0);
      setProgress(0);
      setPlayRunId((id) => id + 1);
    }
    setMode('playing');
  }, [mode]);

  const handleReplay = useCallback(() => {
    resumeRef.current = { idx: 0, progress: 0 };
    setStrokeIndex(0);
    setProgress(0);
    setMode('playing');
    setPlayRunId((id) => id + 1);
  }, []);

  return (
    <View style={styles.container}>
      <View
        accessible
        accessibilityLabel={
          polylines.length > 0
            ? `Stroke order preview with ${polylines.length} ${polylines.length === 1 ? 'stroke' : 'strokes'}`
            : 'No stroke order data available'
        }
        style={[
          styles.box,
          cardShadowStyle(palette),
          {
            width: size,
            height: size,
            backgroundColor: palette.canvasPaper,
            borderWidth: 1.5,
            borderColor: palette.borderStrong,
            borderTopColor: palette.borderStrong,
          },
        ]}
      >
        <Svg width={size} height={size} {...DECORATIVE_PROPS}>
          <GridOverlaySvg size={size} palette={palette} />
          {mode === 'static' ? (
            <StaticStrokesSvg polylines={polylines} size={size} palette={palette} />
          ) : (
            <AnimatedStrokesSvg
              polylines={polylines}
              strokeIndex={strokeIndex}
              progress={progress}
              size={size}
              palette={palette}
            />
          )}
        </Svg>
      </View>

      <PreviewControls
        totalStrokes={polylines.length}
        mode={mode}
        strokeIndex={strokeIndex}
        palette={palette}
        onTogglePlay={handleTogglePlay}
        onReplay={handleReplay}
      />
    </View>
  );
}

export function StrokeOrderPreview({
  strokes,
  palette,
  size = 180,
}: StrokeOrderPreviewProps): React.JSX.Element {
  const reducedMotion = useReducedMotion();
  const strokeKey = useMemo(() => getStrokeKey(strokes), [strokes]);
  const polylines = useMemo(() => extractNormalizedPolylines(strokes), [strokes]);

  return (
    <StrokeOrderPreviewInner
      key={`${strokeKey}:${reducedMotion ? 'static' : 'play'}`}
      polylines={polylines}
      palette={palette}
      size={size}
      initialMode={reducedMotion ? 'static' : 'playing'}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 10,
  },
  box: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  controlsBlock: {
    alignItems: 'center',
    gap: 8,
  },
  caption: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 8,
  },
  ctrlText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
});
