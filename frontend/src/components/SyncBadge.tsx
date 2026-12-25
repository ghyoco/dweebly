import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react-native';
import { FONTS, type ThemePalette } from '../theme/tokens';

export type SyncBannerState = 'unconfigured' | 'idle' | 'syncing' | 'ok' | 'error';

interface SyncBadgeProps {
  state: SyncBannerState;
  label: string;
  palette: ThemePalette;
  onPress: () => void;
}

export function SyncBadge({
  state,
  label,
  palette,
  onPress,
}: SyncBadgeProps): React.JSX.Element {
  const color =
    state === 'error'
      ? palette.accent
      : state === 'ok'
        ? palette.sage
        : palette.inkMuted;
  const bg =
    state === 'error'
      ? palette.accentSoft
      : state === 'ok'
        ? palette.sageSoft
        : palette.surfaceAlt;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: bg, borderColor: palette.border, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <View style={styles.icon}>
        {state === 'unconfigured' ? (
          <CloudOff size={14} color={color} />
        ) : state === 'syncing' ? (
          <RefreshCw size={14} color={color} />
        ) : (
          <Cloud size={14} color={color} />
        )}
      </View>
      <Text style={[styles.text, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    maxWidth: 190,
  },
  icon: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
});
