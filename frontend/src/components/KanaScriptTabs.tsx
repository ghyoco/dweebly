import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '../state/AppContext';
import { FONTS, PHASE_META } from '../theme/tokens';
import type { KanaScript } from '../engine/kana';
import { ShinkaiPressable } from './ShinkaiPressable';

export function KanaScriptTabs({ script }: { script: KanaScript }) {
  const { palette: p } = useApp();
  const router = useRouter();
  return (
    <View style={[s.selector, { backgroundColor: p.surfaceAlt }]}>
      {(['hiragana', 'katakana'] as const).map(id => (
        <ShinkaiPressable key={id} style={[s.tab, id === script && { backgroundColor: p.primary }]}
          accessibilityState={{ selected: id === script }} onPress={() => router.setParams({ script: id })}>
          <Text style={[s.label, { color: id === script ? p.primaryInk : p.ink }]}>{PHASE_META[id].label}</Text>
        </ShinkaiPressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  selector: { width: '100%', maxWidth: 332, flexDirection: 'row', borderRadius: 16, padding: 4 },
  tab: { flex: 1, borderRadius: 13, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: FONTS.sansBold, fontSize: 16 },
});
