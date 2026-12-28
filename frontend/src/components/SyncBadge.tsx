import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, CheckCircle2, Cloud, CloudOff, RefreshCw } from 'lucide-react-native';
import { FONTS, type ThemePalette } from '../theme/tokens';
import { ShinkaiPressable } from './ShinkaiPressable';

export type SyncBannerState = 'unconfigured' | 'idle' | 'syncing' | 'ok' | 'error';

export type SyncBadgeProps = {
  state: SyncBannerState;
  palette: ThemePalette;
  onPress?: () => void;
} & ({ message: string; label?: string } | { label: string; message?: string });

const DECORATIVE_PROPS = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants' as const,
  ...(Platform.OS === 'web' ? ({ 'aria-hidden': true } as Record<string, unknown>) : undefined),
};

function getSyncTone(state: SyncBannerState, palette: ThemePalette) {
  switch (state) {
    case 'error':
      return { fg: palette.danger, bg: palette.dangerSoft, border: palette.danger };
    case 'ok':
      return { fg: palette.success, bg: palette.successSoft, border: palette.success };
    case 'syncing':
      return { fg: palette.primary, bg: palette.primarySoft, border: palette.primary };
    case 'idle':
      return { fg: palette.primary, bg: palette.surfaceAlt, border: palette.borderStrong };
    case 'unconfigured':
      return { fg: palette.inkMuted, bg: palette.surfaceAlt, border: palette.borderStrong };
  }
}

function SyncStateIcon({
  state,
  color,
}: {
  state: SyncBannerState;
  color: string;
}): React.JSX.Element {
  switch (state) {
    case 'unconfigured':
      return <CloudOff size={15} color={color} strokeWidth={1.75} />;
    case 'syncing':
      return <RefreshCw size={15} color={color} strokeWidth={1.75} />;
    case 'error':
      return <AlertCircle size={15} color={color} strokeWidth={1.75} />;
    case 'ok':
      return <CheckCircle2 size={15} color={color} strokeWidth={1.75} />;
    case 'idle':
      return <Cloud size={15} color={color} strokeWidth={1.75} />;
  }
}

export function SyncBadge({
  state,
  message,
  label,
  palette,
  onPress,
}: SyncBadgeProps): React.JSX.Element {
  const displayMessage = message ?? label ?? '';
  const tone = getSyncTone(state, palette);
  const isError = state === 'error';
  const webTitleProps =
    Platform.OS === 'web' ? ({ title: displayMessage } as Record<string, unknown>) : undefined;

  return (
    <ShinkaiPressable
      onPress={onPress}
      static={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`Sync status: ${displayMessage}`}
      {...webTitleProps}
      style={({ pressed }) => [
        styles.pill,
        isError ? styles.pillError : styles.pillCompact,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
          opacity: pressed && onPress ? 0.8 : 1,
        },
      ]}
    >
      <View style={styles.icon} {...DECORATIVE_PROPS}>
        <SyncStateIcon state={state} color={tone.fg} />
      </View>
      <Text
        style={[styles.text, { color: tone.fg }]}
        numberOfLines={isError ? 2 : 1}
        ellipsizeMode="tail"
      >
        {displayMessage}
      </Text>
    </ShinkaiPressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillCompact: {
    maxWidth: 210,
  },
  pillError: {
    maxWidth: 280,
  },
  icon: {
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  text: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
});
