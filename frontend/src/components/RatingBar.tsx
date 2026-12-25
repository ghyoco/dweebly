import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Rating } from '../engine';
import { FONTS, RATING_OPTIONS, type ThemePalette } from '../theme/tokens';

interface RatingBarProps {
  palette: ThemePalette;
  onRate: (rating: Rating) => void;
  disabled?: boolean;
}

export function RatingBar({
  palette,
  onRate,
  disabled = false,
}: RatingBarProps): React.JSX.Element {
  const toneStyles = {
    accent: { bg: palette.accentSoft, fg: palette.accent, border: palette.accent },
    amber: { bg: palette.amberSoft, fg: palette.amber, border: palette.amber },
    sage: { bg: palette.sageSoft, fg: palette.sage, border: palette.sage },
    ink: { bg: palette.surfaceAlt, fg: palette.ink, border: palette.borderStrong },
  } as const;

  return (
    <View style={styles.row}>
      {RATING_OPTIONS.map((opt) => {
        const tone = toneStyles[opt.tone];
        return (
          <Pressable
            key={opt.rating}
            disabled={disabled}
            onPress={() => onRate(opt.rating)}
            style={({ pressed }) => [
              styles.btn,
              {
                backgroundColor: tone.bg,
                borderColor: tone.border,
                opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text style={[styles.jp, { color: tone.fg }]}>{opt.jpLabel}</Text>
            <Text style={[styles.label, { color: tone.fg }]}>{opt.label}</Text>
          </Pressable>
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
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
  },
  jp: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 16,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
});
