import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { samplePathAtProgress, slicePathByProgress, type CharacterStrokes } from '../engine';
import { FONTS, type ThemePalette } from '../theme/tokens';
import { extractNormalizedPolylines, polylineToPixelSvgPath } from './PencilCanvas.helpers';

interface StrokeOrderPreviewProps {
  strokes: CharacterStrokes | undefined;
  palette: ThemePalette;
  size?: number;
}

export function StrokeOrderPreview({
  strokes,
  palette,
  size = 180,
}: StrokeOrderPreviewProps): React.JSX.Element {
  const polylines = useMemo(() => extractNormalizedPolylines(strokes), [strokes]);
  const [strokeIndex, setStrokeIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [replayKey, setReplayKey] = useState(0);

  useEffect(() => {
    if (polylines.length === 0) return;
    let rafId = 0;
    let currentIdx = 0;
    let start = Date.now();
    const duration = 680;

    const tick = () => {
      const elapsed = Date.now() - start;
      const t = Math.min(1, elapsed / duration);
      setStrokeIndex(currentIdx);
      setProgress(t);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else if (currentIdx + 1 < polylines.length) {
        currentIdx += 1;
        start = Date.now();
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [polylines, replayKey]);

  const activePoly = polylines[strokeIndex];
  const tip = activePoly ? samplePathAtProgress(activePoly, progress) : null;
  const activeSvg = activePoly
    ? polylineToPixelSvgPath(slicePathByProgress(activePoly, progress), size)
    : '';

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.box,
          {
            width: size,
            height: size,
            backgroundColor: palette.surface,
            borderColor: palette.borderStrong,
          },
        ]}
      >
        <Svg width={size} height={size}>
          <Line
            x1={size / 2}
            y1={8}
            x2={size / 2}
            y2={size - 8}
            stroke={palette.gridLine}
            strokeDasharray="5 5"
            strokeWidth={1}
          />
          <Line
            x1={8}
            y1={size / 2}
            x2={size - 8}
            y2={size / 2}
            stroke={palette.gridLine}
            strokeDasharray="5 5"
            strokeWidth={1}
          />
          {polylines.map((poly, idx) => (
            <Path
              key={`bg-${idx}`}
              d={polylineToPixelSvgPath(poly, size)}
              stroke={idx < strokeIndex ? palette.ink : palette.ghostStroke}
              strokeWidth={Math.max(4, size * 0.032)}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ))}
          {activeSvg ? (
            <Path
              d={activeSvg}
              stroke={palette.accent}
              strokeWidth={Math.max(4.5, size * 0.036)}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ) : null}
          {tip ? (
            <Circle cx={tip.x * size} cy={tip.y * size} r={4.5} fill={palette.accent} />
          ) : null}
        </Svg>
      </View>

      <View style={styles.row}>
        <Text style={[styles.caption, { color: palette.inkMuted }]}>
          {polylines.length > 0
            ? `Stroke ${Math.min(strokeIndex + 1, polylines.length)} of ${polylines.length}`
            : 'No stroke data'}
        </Text>
        <Pressable
          onPress={() => setReplayKey((k) => k + 1)}
          style={[styles.replayBtn, { borderColor: palette.borderStrong }]}
        >
          <Text style={[styles.replayText, { color: palette.ink }]}>Replay</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 8,
  },
  box: {
    borderRadius: 4,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  caption: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  replayBtn: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  replayText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
});
