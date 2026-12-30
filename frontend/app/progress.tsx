import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { ShinkaiPressable as Button } from '../src/components/ShinkaiPressable';
import type { LearningItem, ReviewMode } from '../src/engine';
import { missionLabels } from '../src/engine/daily';
import { isKana, practiceItems, writable } from '../src/engine/practice';
import { frequentMixups, progressBySkill } from '../src/engine/progress';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS } from '../src/theme/tokens';

const scopes = { hiragana: 'Hiragana', katakana: 'Katakana', words: 'Words & kanji' };
type Scope = keyof typeof scopes;
type Stats = ReturnType<typeof progressBySkill>;
type Launch = (ids: string[], mode: ReviewMode, pair?: boolean) => void;

function ScopeTabs({ scope, select }: { scope: Scope; select: (next: Scope) => void }) {
  const { palette: p } = useApp();
  return (
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      {(Object.keys(scopes) as Scope[]).map(key => (
        <Button key={key} accessibilityState={{ selected: scope === key }} onPress={() => select(key)}
          style={[s.button, { backgroundColor: scope === key ? p.primary : p.surfaceAlt }]}>
          <Text style={[s.label, { color: scope === key ? p.primaryInk : p.ink }]}>{scopes[key]}</Text>
        </Button>
      ))}
    </View>
  );
}

function Overview({ stats, launch }: { stats: Stats; launch: Launch }) {
  const { palette: p } = useApp();
  const compact = useWindowDimensions().width < 840;
  return (
    <View style={compact ? { gap: 8 } : s.row}>
      {stats.map(({ mode, summary, weak, due }) => (
        <View key={mode} style={[s.summary, !compact && s.grow, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.label, { color: p.ink }]}>{missionLabels[mode]}</Text>
            <Text style={[s.copy, { color: p.inkMuted }]}>{summary ? summary.accuracy + '% · ' + summary.seconds + 's' : 'Not practiced'}</Text>
          </View>
          {!!summary && <Text style={[s.copy, { color: p.inkMuted }]}>{summary.hits} of {summary.attempts} correct</Text>}
          {!!summary && <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button disabled={!due.length} style={s.action} onPress={() => launch(due, mode)}>
              <Text style={[s.label, { color: due.length ? p.primary : p.inkMuted }]}>{due.length} due</Text>
            </Button>
            {!!weak.length && <Button style={s.action} onPress={() => launch(weak, mode)}>
              <Text style={[s.label, { color: p.primary }]}>Weak spots ({weak.length})</Text>
              <ArrowRight size={16} color={p.primary} />
            </Button>}
          </View>}
          {Math.max(weak.length, due.length) > 10 && <Text style={[s.copy, { color: p.inkMuted }]}>
            Practice up to 10 items per round.
          </Text>}
        </View>
      ))}
    </View>
  );
}

function Mixups({ items, launch }: { items: LearningItem[]; launch: Launch }) {
  const { palette: p, settings } = useApp();
  const pairs = frequentMixups(items, settings.kanaMixups);
  if (!pairs.length) return null;
  return (
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      <Text style={[s.label, { color: p.ink }]}>Practice mix-ups</Text>
      {pairs.map(({ pair, count, ids, mode }) => (
        <Button key={pair + mode} style={[s.button, { backgroundColor: p.primarySoft }]} onPress={() => launch(ids, mode, true)}>
          <Text style={[s.label, { color: p.primary }]}>{missionLabels[mode]} · {pair[0]} / {pair[1]}  ·  {count}×</Text>
        </Button>
      ))}
    </View>
  );
}

function ItemRow({ stats, item, launch }: { stats: Stats; item: LearningItem; launch: Launch }) {
  const { palette: p, dataset } = useApp();
  return (
    <View style={[s.tableRow, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={[s.grow, { alignItems: 'center' }]}>
        <Text lang="ja" style={[s.glyph, { color: p.ink }]}>{item.surface}</Text>
        <Text style={[s.small, { color: p.inkMuted }]}>{item.romaji}</Text>
      </View>
      {stats.map(({ mode, cells }) => {
        const cell = cells.get(item.id);
        const available = mode !== 'writing' || writable(item, dataset.strokes);
        const accuracy = cell && (cell.attempts < 10 ? cell.hits + '/' + cell.attempts : cell.accuracy + '%');
        const caption = cell ? accuracy + '\n' + cell.seconds + 's' : available ? '—' : 'N/A';
        const spoken = cell ? `${cell.hits} of ${cell.attempts} correct, ${cell.seconds} seconds`
          : available ? 'Not practiced' : 'Unavailable';
        return (
          <Button key={mode} style={[s.grow, s.cell]} disabled={!available} onPress={() => launch([item.id], mode)}
            accessibilityLabel={item.surface + ' ' + missionLabels[mode] + ', ' + spoken + (cell?.due ? ', due' : '')}>
            <Text style={[s.small, { color: cell ? p.primary : p.inkMuted }]}>{caption}</Text>
            {!!cell?.due && <Text style={[s.small, { color: p.accent }]}>Due</Text>}
          </Button>
        );
      })}
    </View>
  );
}

function useProgress(scope: Scope) {
  const { dataset, cardStates, events, studyDate } = useApp();
  const items = useMemo(() => practiceItems(dataset.items)
    .filter(item => scope === 'words' ? !isKana(item) : item.script === scope), [scope, dataset]);
  const stats = useMemo(() => progressBySkill(items, events, cardStates, studyDate), [items, events, cardStates, studyDate]);
  return { items, stats };
}

export default function ProgressScreen() {
  const { palette: p, settings } = useApp();
  const [scope, select] = useState<Scope>(() => settings.dailyPlan?.script === 'katakana' ? 'katakana' : 'hiragana');
  const { items, stats } = useProgress(scope);
  const router = useRouter();
  const launch: Launch = (ids, mode, pair) => router.navigate({ pathname: '/practice',
    params: { ids: ids.slice(0, 10).join(','), mode, pair: pair ? '1' : '', from: 'progress', visit: String(Date.now()) } });
  return (
    <FlatList key={scope} data={items} keyExtractor={item => item.id} contentContainerStyle={s.page}
      renderItem={({ item }) => <ItemRow stats={stats} item={item} launch={launch} />}
      ListHeaderComponent={<View style={s.header}>
        <Text accessibilityRole="header" style={[s.title, { color: p.ink }]}>Progress</Text>
        <ScopeTabs scope={scope} select={select} />
        <Overview stats={stats} launch={launch} />
        <Mixups items={items} launch={launch} />
        <Text style={[s.copy, { color: p.inkMuted }]}>Accuracy and average time per answer. Select a skill below to practice it.</Text>
        <Text style={[s.small, { color: p.inkMuted, textAlign: 'left' }]}>— Not practiced     N/A Unavailable</Text>
        <View style={[s.tableRow, { borderBottomColor: p.borderStrong }]}>
          {[scope === 'words' ? 'Word' : 'Kana', ...stats.map(s => missionLabels[s.mode])].map(label =>
            <Text key={label} style={[s.grow, s.small, { color: p.ink }]}>{label}</Text>)}
        </View>
      </View>} />
  );
}

const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 1000, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 20 },
  header: { gap: 14 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  grow: { flex: 1, minWidth: 0 },
  button: { borderRadius: 14, paddingHorizontal: 9, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  action: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44 },
  summary: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, minHeight: 52, alignSelf: 'stretch' },
  title: { fontFamily: FONTS.serifBold, fontSize: 26 },
  glyph: { fontFamily: FONTS.jpSemiBold, fontSize: 21, textAlign: 'center' },
  label: { fontFamily: FONTS.sansBold, fontSize: 15, flexShrink: 1 },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: FONTS.sansMedium, fontSize: 13, textAlign: 'center', lineHeight: 17 },
  tableRow: { flexDirection: 'row', paddingVertical: 8, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { minHeight: 48, paddingHorizontal: 4, justifyContent: 'center' },
});
