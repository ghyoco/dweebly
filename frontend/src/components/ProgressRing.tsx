import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { FONTS, type ThemePalette } from '../theme/tokens';

interface ProgressRingProps {
  completed: number;
  target: number;
  size?: number;
  strokeWidth?: number;
  color: string;
  palette: ThemePalette;
  label: string;
  sublabel?: string;
}

export function ProgressRing({
  completed,
  target,
  size = 92,
  strokeWidth = 5.5,
  color,
  palette,
  label,
  sublabel,
}: ProgressRingProps): React.JSX.Element {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = target <= 0 ? (completed > 0 ? 1 : 0) : Math.min(1, completed / target);
  const dashOffset = circumference * (1 - ratio);

  return (
    <View style={styles.container}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={palette.border}
            strokeWidth={strokeWidth}
            fill="none"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            fill="none"
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        </Svg>
        <View style={styles.centerText}>
          <Text style={[styles.count, { color: palette.ink }]}>{completed}</Text>
          <Text style={[styles.denom, { color: palette.inkMuted }]}>/ {target}</Text>
        </View>
      </View>
      <Text style={[styles.label, { color: palette.ink }]}>{label}</Text>
      {sublabel ? (
        <Text style={[styles.sublabel, { color: palette.inkMuted }]}>{sublabel}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 6,
  },
  centerText: {
    position: 'absolute',
    alignItems: 'center',
  },
  count: {
    fontFamily: FONTS.serifBold,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
  },
  denom: {
    fontFamily: FONTS.sansRegular,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 15,
  },
  sublabel: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
});
