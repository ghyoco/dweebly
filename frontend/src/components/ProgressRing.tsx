import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { FONTS, type ThemePalette } from '../theme/tokens';

export interface ProgressRingProps {
  completed: number;
  target: number;
  color: string;
  label: string;
  sublabel?: string;
  jpCaption?: string;
  size?: number;
  strokeWidth?: number;
  palette: ThemePalette;
}

const DECORATIVE_PROPS = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants' as const,
  ...(Platform.OS === 'web' ? ({ 'aria-hidden': true } as Record<string, unknown>) : undefined),
};

const WEB_JA_PROPS =
  Platform.OS === 'web' ? ({ lang: 'ja' } as Record<string, unknown>) : undefined;

function RingGraphic({
  size,
  strokeWidth,
  trackColor,
  arcColor,
  ratio,
}: {
  size: number;
  strokeWidth: number;
  trackColor: string;
  arcColor: string;
  ratio: number;
}): React.JSX.Element {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <Svg width={size} height={size} {...DECORATIVE_PROPS}>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={trackColor}
        strokeWidth={strokeWidth}
        fill="none"
      />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={arcColor}
        strokeOpacity={ratio > 0 ? 1 : 0}
        strokeWidth={strokeWidth}
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={dashOffset}
        strokeLinecap="round"
        fill="none"
        rotation={-90}
        origin={`${size / 2}, ${size / 2}`}
      />
    </Svg>
  );
}

export function ProgressRing({
  completed,
  target,
  color,
  label,
  sublabel,
  jpCaption,
  size = 92,
  strokeWidth = 5.5,
  palette,
}: ProgressRingProps): React.JSX.Element {
  const isGoalMet = target > 0 && completed >= target;
  const arcColor = isGoalMet ? palette.success : color;
  const ratio =
    target <= 0 ? (completed > 0 ? 1 : 0) : Math.min(1, Math.max(0, completed / target));

  return (
    <View
      style={styles.container}
      accessible
      accessibilityLabel={`${label}: ${completed} of ${target}`}
    >
      <View style={[styles.ringFrame, { width: size, height: size }]}>
        <RingGraphic
          size={size}
          strokeWidth={strokeWidth}
          trackColor={palette.border}
          arcColor={arcColor}
          ratio={ratio}
        />
        <View style={styles.centerText} {...DECORATIVE_PROPS}>
          <Text style={[styles.count, { color: palette.ink }]}>{completed}</Text>
          <Text style={[styles.denom, { color: palette.inkMuted }]}>/ {target}</Text>
        </View>
      </View>

      <View style={styles.labelBlock}>
        {jpCaption ? (
          <Text style={[styles.jpCaption, { color: palette.inkSubtle }]} {...WEB_JA_PROPS}>
            {jpCaption}
          </Text>
        ) : null}
        <Text style={[styles.label, { color: palette.ink }]}>{label}</Text>
        {sublabel ? (
          <Text style={[styles.sublabel, { color: palette.inkMuted }]}>{sublabel}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 8,
  },
  ringFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: {
    position: 'absolute',
    alignItems: 'center',
  },
  count: {
    fontFamily: FONTS.serifBold,
    fontSize: 22,
    lineHeight: 26,
    fontVariant: ['tabular-nums'],
  },
  denom: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  labelBlock: {
    alignItems: 'center',
    gap: 2,
  },
  jpCaption: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  label: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  sublabel: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
});
