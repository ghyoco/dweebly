import React, { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Eye, EyeOff, Volume2, X } from 'lucide-react-native';
import { speakJapanese, stopSpeech } from '../src/audio/speech';
import { KanaCue } from '../src/components/KanaCue';
import { KanaScriptTabs } from '../src/components/KanaScriptTabs';
import { ShinkaiPressable as Button } from '../src/components/ShinkaiPressable';
import { kanaTables, mnemonicFor, type KanaRow, type KanaScript, type KanaTile } from '../src/engine/kana';
import { kanaStats } from '../src/engine/kanaPractice';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS } from '../src/theme/tokens';

type Section = keyof ReturnType<typeof kanaTables>;
type Controls = { show: boolean; select: (tile: KanaTile) => void };

function TableHeader({ script, group, show, toggle }: { script: KanaScript; group: Section; show: boolean; toggle: () => void }) {
  const { palette: p } = useApp();
  const router = useRouter();
  const Icon = show ? Eye : EyeOff;
  return (
    <>
      <View style={s.toolbar}>
        <Text accessibilityRole="header" style={[s.title, { color: p.ink }]}>Kana table</Text>
        <Button style={s.action} onPress={() => router.navigate({ pathname: '/practice', params: { script, group: group.toLowerCase() } })}>
          <Text style={[s.label, { color: p.primary }]}>Practice</Text>
          <ArrowRight color={p.primary} size={18} />
        </Button>
      </View>
      <View style={s.toolbar}>
        <KanaScriptTabs script={script} />
        <Button style={s.action} onPress={toggle} accessibilityState={{ selected: show }}>
          <Icon color={p.primary} size={18} />
          <Text style={[s.label, { color: p.primary }]}>{show ? 'Hide romaji' : 'Show romaji'}</Text>
        </Button>
      </View>
    </>
  );
}

function SectionTabs({ active, change }: { active: Section; change: (name: Section) => void }) {
  const { palette: p } = useApp();
  return (
    <View style={s.toolbar}>
      {(['Basic', 'Marked', 'Combinations'] as const).map(name => (
        <Button key={name} onPress={() => change(name)} accessibilityState={{ selected: active === name }}
          style={[s.action, s.category, { borderBottomColor: active === name ? p.primary : p.border }]}>
          <Text style={[s.small, { color: active === name ? p.primary : p.inkMuted }]}>{name}</Text>
        </Button>
      ))}
    </View>
  );
}

function Tile({ tile, show, select }: Controls & { tile: KanaTile }) {
  const { palette: p } = useApp();
  const { surface, romaji } = tile;
  return (
    <Button onPress={() => select(tile)} accessibilityLabel={show ? `${surface}, ${romaji}` : surface}
      accessibilityHint="Open reading and pronunciation"
      style={({ pressed }) => [s.cell, { backgroundColor: pressed ? p.primarySoft : p.surface }]}>
      <Text lang="ja" style={[s.kana, { color: p.ink }]}>{surface}</Text>
      {show && <Text style={[s.small, { color: p.primary }]}>{romaji}</Text>}
    </Button>
  );
}

function Chart({ name, rows, show, select, wide }: Controls & { name: Section; rows: KanaRow[]; wide: boolean }) {
  const { palette: p } = useApp();
  const count = rows.flat().filter(Boolean).length;
  return (
    <View style={s.chart}>
      <View style={s.toolbar}>
        {wide ? <Text accessibilityRole="header" style={[s.heading, { color: p.ink }]}>{name}</Text>
          : <Text style={[s.copy, { color: p.inkMuted }]}>Tap a kana for its reading and audio.</Text>}
        <Text style={[s.small, { color: p.inkMuted }]}>{count}</Text>
      </View>
      <View style={[s.grid, { backgroundColor: p.border }, cardShadowStyle(p)]}>
        {rows.map((row, i) => (
          <View key={i} style={s.line}>
            {row.map((tile, j) => tile
              ? <Tile key={tile.surface} tile={tile} show={show} select={select} />
              : <View key={j} style={[s.cell, { backgroundColor: p.bg }]} />)}
          </View>
        ))}
      </View>
    </View>
  );
}

function ReadingNotes({ katakana }: { katakana: boolean }) {
  const { palette: p } = useApp();
  const notes = katakana ? [
    'Two marks (dakuten) change the consonant, as in カ → ガ (ka → ga). A circle (handakuten) changes h to p, as in ハ → パ (ha → pa).',
    'The small ッ doubles the next consonant, as in カップ (kappu). The long bar ー stretches the previous vowel, as in ケーキ (keeki).',
    'Small ャ, ュ and ョ blend into the previous sound. キヤ is kiya, while キャ is kya.',
  ] : [
    'Two marks (dakuten) change the consonant, as in か → が (ka → ga). A circle (handakuten) changes h to p, as in は → ぱ (ha → pa).',
    'The small っ doubles the next consonant, as in きって (kitte).',
    'Small ゃ, ゅ and ょ blend into the previous sound. きや is kiya, while きゃ is kya.',
    'As particles, は, へ and を are pronounced wa, e and o.',
  ];
  return (
    <View style={s.notes}>
      <Text accessibilityRole="header" style={[s.heading, { color: p.ink }]}>Reading tips</Text>
      {notes.map(note => <Text key={note} style={[s.copy, { color: p.inkMuted }]}>{note}</Text>)}
    </View>
  );
}

function Details({ tile }: { tile: KanaTile }) {
  const { palette: p, events } = useApp();
  const { surface, item } = tile;
  const stats = item && kanaStats(item, events);
  if (!item) return (
    <Text style={[s.copy, { color: p.ink }]}>
      {surface[0]} + small {surface[1]} blend into one sound, {tile.romaji}.
    </Text>
  );
  return (
    <>
      <View style={s.hint}>
        <KanaCue glyph={surface} size={36} color={p.primary} />
        <Text style={[s.copy, { flex: 1, color: p.ink }]}>{mnemonicFor(surface)}</Text>
      </View>
      <Text style={[s.label, { color: p.inkMuted }]}>{item.exampleJp} · {item.exampleEn}</Text>
      {!!stats?.count && <Text style={[s.copy, { color: p.inkMuted }]}>
        {stats.count} {stats.count === 1 ? 'answer' : 'answers'} · {stats.accuracy}% recalled · {(stats.averageMs / 1000).toFixed(1)}s average
      </Text>}
    </>
  );
}

function ReadingDialog({ tile, close }: { tile: KanaTile; close: () => void }) {
  const { palette: p } = useApp();
  const [failed, setFailed] = useState(false);
  const listen = async () => setFailed(!(await speakJapanese(tile.surface)).ok);
  return (
    <Modal transparent onRequestClose={close}>
      <View style={[s.overlay, { backgroundColor: p.backdropScrim }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={close} />
        <ScrollView style={[s.dialog, { backgroundColor: p.surface }]} contentContainerStyle={s.content}>
          <Button style={s.close} accessibilityLabel="Close reading" onPress={close}>
            <X size={22} color={p.ink} />
          </Button>
          <Text lang="ja" style={[s.big, { color: p.ink }]}>{tile.surface}</Text>
          <Button accessibilityLabel={`Listen to ${tile.romaji}`} style={s.action} onPress={listen}>
            <Volume2 size={22} color={p.primary} />
            <Text style={[s.heading, { color: p.primary }]}>{tile.romaji}</Text>
          </Button>
          {failed && <Text accessibilityRole="alert" style={[s.copy, { color: p.danger }]}>Audio unavailable</Text>}
          <Details tile={tile} />
        </ScrollView>
      </View>
    </Modal>
  );
}

export default function KanaTableScreen() {
  const active = useLocalSearchParams().script === 'katakana' ? 'katakana' : 'hiragana';
  const { palette: p, dataset } = useApp();
  const [section, setSection] = useState<Section>('Basic');
  const [tile, select] = useState<KanaTile>();
  const close = useCallback(() => { stopSpeech(); select(undefined); }, []);
  useFocusEffect(useCallback(() => close, [close]));
  const [show, setShow] = useState(true);
  const { width } = useWindowDimensions();
  const wide = width >= 980;
  const tables = kanaTables(dataset.items, active);
  const visible = wide ? Object.keys(tables) as Section[] : [section];
  return (
    <ScrollView contentContainerStyle={[s.page, !wide && s.narrow]}>
      <TableHeader script={active} group={section} show={show} toggle={() => setShow(!show)} />
      {!wide && <SectionTabs active={section} change={setSection} />}
      {wide && <Text style={[s.copy, { color: p.inkMuted }]}>Select a kana to check its reading and hear it aloud.</Text>}
      <View style={wide && s.columns}>
        {visible.map(name => (
          <View key={name} style={wide && { flex: name === 'Combinations' ? 3.4 : 5 }}>
            <Chart name={name} rows={tables[name]} select={select} show={show} wide={wide} />
            {show && name === 'Marked' && <ReadingNotes katakana={active === 'katakana'} />}
          </View>
        ))}
      </View>
      {tile && <ReadingDialog tile={tile} close={close} />}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { width: '100%', alignSelf: 'center', maxWidth: 1152, padding: 26, gap: 14 },
  narrow: { padding: 14, maxWidth: 640, gap: 9 },
  title: { fontSize: 26, fontFamily: FONTS.serifBold },
  heading: { fontSize: 21, fontFamily: FONTS.serifBold },
  label: { fontFamily: FONTS.sansBold, fontSize: 16 },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 15, lineHeight: 23 },
  small: { fontFamily: FONTS.sansBold, fontSize: 14, lineHeight: 20 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 3 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, gap: 7 },
  category: { borderBottomWidth: 2, paddingHorizontal: 8, flexGrow: 1 },
  columns: { flexDirection: 'row', gap: 20 },
  chart: { gap: 12 },
  grid: { borderRadius: 18, overflow: 'hidden', gap: 1 },
  line: { flexDirection: 'row', gap: 1 },
  cell: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  kana: { fontFamily: FONTS.jpSemiBold, fontSize: 27, lineHeight: 34 },
  notes: { gap: 9, marginTop: 8 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
  dialog: { flexGrow: 0, width: '100%', maxWidth: 390, borderRadius: 22 },
  content: { alignItems: 'center', padding: 24, gap: 10 },
  close: { position: 'absolute', top: 5, right: 5, width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  big: { fontSize: 74, fontFamily: FONTS.jpSemiBold },
  hint: { flexDirection: 'row', gap: 14, alignItems: 'center', marginVertical: 8 },
});
