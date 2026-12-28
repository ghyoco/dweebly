import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type { Rating } from '../engine';
import {
  FONTS,
  RATING_OPTIONS,
  type RatingTone,
  type ThemePalette,
} from '../theme/tokens';
import { ShinkaiPressable } from './ShinkaiPressable';

export interface RatingBarProps {
  palette: ThemePalette;
  onRate: (rating: Rating) => void;
  disabled?: boolean;
}

const WEB_JA_PROPS =
  Platform.OS === 'web' ? ({ lang: 'ja' } as Record<string, unknown>) : undefined;

function getToneColors(palette: ThemePalette, tone: RatingTone) {
  switch (tone) {
    case 'danger':
      return { bg: palette.dangerSoft, fg: palette.danger, border: palette.danger };
    case 'warning':
      return { bg: palette.warningSoft, fg: palette.warning, border: palette.warning };
    case 'success':
      return { bg: palette.successSoft, fg: palette.success, border: palette.success };
    case 'primary':
      return { bg: palette.primarySoft, fg: palette.primary, border: palette.primary };
  }
}

export function RatingBar({
  palette,
  onRate,
  disabled = false,
}: RatingBarProps): React.JSX.Element {
  return (
    <View style={styles.row}>
      {RATING_OPTIONS.map((opt) => {
        const tone = getToneColors(palette, opt.tone);
        return (
          <ShinkaiPressable
            key={opt.rating}
            disabled={disabled}
            onPress={() => onRate(opt.rating)}
            accessibilityLabel={`${opt.label} (${opt.jpLabel})`}
            style={({ pressed }) => [
              styles.btn,
              {
                backgroundColor: tone.bg,
                borderColor: tone.border,
                opacity: disabled ? 0.45 : pressed ? 0.82 : 1,
              },
            ]}
          >
            <Text style={[styles.jp, { color: tone.fg }]} {...WEB_JA_PROPS}>
              {opt.jpLabel}
            </Text>
            <Text style={[styles.label, { color: tone.fg }]}>{opt.label}</Text>
          </ShinkaiPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  btn: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 8,
    borderWidth: 1.25,
    gap: 2,
  },
  jp: {
    fontFamily: FONTS.brush,
    fontSize: 20,
    lineHeight: 26,
  },
  label: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
});
