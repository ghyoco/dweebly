import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowRight, BookOpen, BookOpenText, ChevronRight, Columns2, Grid2X2, Headphones, Languages, Mic, PenLine,
  Shuffle, SlidersHorizontal, Timer, X, type LucideIcon,
} from 'lucide-react-native';
import { PracticeSession } from '../src/components/PracticeSession';
import { ShinkaiPressable as Button } from '../src/components/ShinkaiPressable';
import { cardKey, type LearningItem } from '../src/engine';
import { scripts, skills } from '../src/engine/daily';
import { practiceProgress, shuffled } from '../src/engine/kanaPractice';
import {
  buildRound, isKana, kanaPool, lookalikePairs, practiceItems, studyGroup, unlockedWords, writable,
  reviewMode, type DrillSkill, type PracticeCard,
} from '../src/engine/practice';
import { defaultSelection, type PracticeSelection, type KanaOptions } from '../src/engine/selection';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS } from '../src/theme/tokens';

type Launch = { title: string; cards: PracticeCard[]; goalMs?: number };
type Section = 'kana' | 'words';
type Level = keyof typeof levels;
type Request = 'kana' | 'familiar' | DrillSkill;
type Target = { pair?: string; ids?: string; mode?: string; from?: string; section?: string; level?: string; group?: string; script?: string; visit?: string };
type Change = (patch: Partial<KanaOptions>) => void;
type OptionProps = { options: KanaOptions; change: Change };

const sections = { kana: 'Kana', words: 'Words & sentences' };
const modes = {
  learn: ['Learn', BookOpen, 'Study up to five sounds with memory cues, then try a quiz.'],
  recognition: ['Reading', Languages, 'Type the reading in romaji or take a quiz.'],
  speaking: ['Speaking', Mic, 'Say each kana aloud and check what was heard.'],
  listening: ['Listening', Headphones, 'Listen to a sound and choose the matching kana.'],
  writing: ['Writing', PenLine, 'Follow the stroke guide, repeat each character and rate your recall.'],
  pairs: ['Lookalikes', Columns2, 'Compare similar shapes and review your mix-ups.'],
  speed: ['Speed', Timer, 'Beat your personal target on familiar kana.'],
  mixed: ['Mixed modes', Shuffle, 'Switch between the skills you select.'],
} as const;
const sets = { basic: 'Basic', marked: 'Marked', combinations: 'Combinations', weak: 'Weak spots', custom: 'Custom' };
const levels = { n5: 'N5', n4: 'N4', n3: 'N3', n2: 'N2', n1: 'N1' };
function keys<T extends object>(value: T) {
  return Object.keys(value) as (keyof T & string)[];
}

function toggle<T>(values: T[], key: T) {
  return values.includes(key) ? values.filter(value => value !== key) : [...values, key];
}

function Segment<T extends string>({ labels, value, select }: {
  labels: Record<T, string>; value: T; select: (id: T) => void;
}) {
  const { palette: p } = useApp();
  return (
    <View style={[s.row, s.segment, { backgroundColor: p.surfaceAlt }]}>
      {keys(labels).map(id => <Button key={id} accessibilityState={{ selected: id === value }} onPress={() => select(id)}
        style={[s.button, s.grow, id === value && { backgroundColor: p.primary }]}>
        <Text style={[s.small, { color: id === value ? p.primaryInk : p.ink }]}>{labels[id]}</Text>
      </Button>)}
    </View>
  );
}

function Choice({ name, Icon, selected, onPress, disabled }: {
  name: string; Icon?: LucideIcon; selected: boolean; onPress: () => void; disabled?: boolean;
}) {
  const { palette: p } = useApp();
  const color = disabled ? p.inkSubtle : selected ? p.primary : p.ink;
  return (
    <Button onPress={onPress} disabled={disabled} accessibilityState={{ selected }}
      style={[s.button, s.choice, { borderColor: selected ? p.primary : p.border, backgroundColor: selected ? p.primarySoft : p.surface }]}>
      {Icon && <Icon color={color} size={18} />}
      <Text style={[s.small, { color }]}>{name}</Text>
    </Button>
  );
}

function Activity({ label, caption, Icon, press, disabled }: {
  label: string; caption: string; Icon: LucideIcon; press: () => void; disabled?: boolean;
}) {
  const { palette: p } = useApp();
  return (
    <Button style={[s.row, s.activity, { borderColor: p.border }]} disabled={disabled} onPress={press}>
      <Icon size={22} color={disabled ? p.inkSubtle : p.primary} />
      <View style={s.grow}>
        <Text style={[s.label, { color: disabled ? p.inkMuted : p.ink }]}>{label}</Text>
        <Text style={[s.copy, { color: p.inkMuted }]}>{caption}</Text>
      </View>
      {!disabled && <ChevronRight size={18} color={p.primary} />}
    </Button>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  const { palette: p } = useApp();
  return (
    <View style={[s.panel, cardShadowStyle(p), { backgroundColor: p.surface }]}>
      <Text accessibilityRole="header" style={[s.heading, { color: p.ink }]}>{title}</Text>
      {children}
    </View>
  );
}

function Start({ action, label, disabled }: { action: () => void; label: string; disabled?: boolean }) {
  const { palette: p } = useApp();
  const color = disabled ? p.inkMuted : p.primaryInk;
  return (
    <Button disabled={disabled} style={[s.button, s.cta, { backgroundColor: disabled ? p.surfaceAlt : p.primary }]} onPress={action}>
      <Text style={[s.label, { color }]}>{label}</Text>
      {!disabled && <ArrowRight size={18} color={color} />}
    </Button>
  );
}

function CustomPicker({ items, close, options, change }: OptionProps & { items: LearningItem[]; close: () => void }) {
  const { palette: p } = useApp();
  const [chosen, setChosen] = useState(options.custom);
  const visible = items.filter(i => isKana(i) && (options.script === 'mixed' || options.script === i.script));
  const total = visible.filter(i => chosen.includes(i.id)).length;
  const dismiss = () => {
    if (chosen !== options.custom) change({ custom: chosen });
    close();
  };
  return (
    <Modal transparent onRequestClose={dismiss}>
      <View style={[s.overlay, { backgroundColor: p.backdropScrim }]}>
        <View style={[s.panel, s.dialog, { backgroundColor: p.surface }]}>
          <View style={s.row}>
            <Text style={[s.heading, s.grow, { color: p.ink }]}>Custom set</Text>
            <Button style={s.button} onPress={() => setChosen([])}><Text style={[s.small, { color: p.primary }]}>Clear</Text></Button>
            <Button style={s.button} accessibilityLabel="Close" onPress={dismiss}><X color={p.ink} size={20} /></Button>
          </View>
          <ScrollView contentContainerStyle={s.wrap}>
            {visible.map(i => <Button key={i.id} accessibilityState={{ selected: chosen.includes(i.id) }}
              style={[s.button, s.tile, { backgroundColor: chosen.includes(i.id) ? p.primary : p.bg }]}
              onPress={() => setChosen(toggle(chosen, i.id))}>
              <Text lang="ja" style={[s.glyph, { color: chosen.includes(i.id) ? p.primaryInk : p.ink }]}>{i.surface}</Text>
            </Button>)}
          </ScrollView>
          {total ? <Start action={() => { change({ custom: chosen, group: 'custom' }); close(); }} label={'Use ' + total + ' kana'} />
            : <Start action={dismiss} label="Done" />}
        </View>
      </View>
    </Modal>
  );
}

function Material({ options, change, items, readWords }: OptionProps & { items: LearningItem[]; readWords: () => void }) {
  const { cardStates } = useApp();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { group, script } = options;
  const words = unlockedWords(items, script, cardStates);
  const n = script === 'mixed' ? 2 : 1;
  const count = { basic: 46 * n, marked: 25 * n, combinations: 33 * n, weak: null, custom: null };
  return (
    <Panel title="Choose your kana">
      <Segment labels={scripts} value={script} select={script => change({ script })} />
      <View style={s.wrap}>
        {keys(sets).map(id => <Choice key={id} name={sets[id] + (count[id] ? ' · ' + count[id] : '')}
          Icon={id === 'custom' ? SlidersHorizontal : undefined} selected={group === id}
          onPress={() => id === 'custom' ? setEditing(true) : change({ group: id })} />)}
      </View>
      {editing && <CustomPicker close={() => setEditing(false)} items={items} options={options} change={change} />}
      {script !== 'mixed' && <Activity label="Guided kana review" Icon={BookOpen}
        caption="Review due characters and past mistakes."
        press={() => router.navigate({ pathname: '/kana', params: { script } })} />}
      <Activity label="Read familiar words" Icon={BookOpenText} disabled={!words.length} press={readWords}
        caption={words.length ? words.length + ' words from kana you know' : 'Recall a few kana to unlock short words.'} />
    </Panel>
  );
}

function modeSkills({ mode, mixed }: KanaOptions): DrillSkill[] {
  if (mode === 'mixed') return mixed;
  return [mode === 'writing' || mode === 'listening' || mode === 'speaking' ? mode : 'recognition'];
}

function useKanaDeck(items: LearningItem[], options: KanaOptions) {
  const { dataset, cardStates, settings, events } = useApp();
  const { script, group, custom, mode } = options;
  const pool = kanaPool(items, script, group, custom, cardStates, modeSkills(options).map(reviewMode), events);
  const canWrite = pool.some(item => writable(item, dataset.strokes));
  const familiar = pool.filter(i => cardStates.has(cardKey(i.id, 'recognition')));
  const goalMs = mode === 'speed' ? practiceProgress(pool, events).goalMs : undefined;
  const selected = mode === 'speed' ? familiar : mode === 'pairs' ? lookalikePairs(pool, settings.kanaMixups)
    : mode === 'learn' ? studyGroup(pool, cardStates) : pool;
  const build = () => {
    if (mode === 'learn' || mode === 'pairs') {
      const study = selected.map(item => ({ item, mode: 'recognition' as const, introduce: true }));
      return { title: modes[mode][0], cards: study };
    }
    return { title: modes[mode][0], cards: buildRound(group === 'weak' ? selected.slice(0, 10) : selected, modeSkills(options), dataset.strokes), goalMs };
  };
  const reason = !pool.length ? (group === 'custom' ? 'Choose kana from this script.' : 'No weak spots for this skill yet.')
    : !selected.length ? (mode === 'speed' ? 'Read some kana in this set first.' : 'Choose a set with similar shapes.')
    : !modeSkills(options).some(id => id !== 'writing' || canWrite) ? 'Select a supported skill.' : '';
  return { pool, canWrite, build, reason, goalMs };
}

function ModePanel({ options, change, deck, launch }: OptionProps & {
  deck: ReturnType<typeof useKanaDeck>; launch: () => void;
}) {
  const { palette: p } = useApp();
  const { mode, mixed } = options;
  const { pool, canWrite, reason, goalMs } = deck;
  const warning = !canWrite && (mode === 'writing' || mode === 'mixed') && !!pool.length;
  return (
    <Panel title="Practice mode">
      <View style={s.wrap}>
        {keys(modes).map(id => <Choice key={id} name={modes[id][0]} Icon={modes[id][1]} selected={id === mode}
          disabled={id === 'writing' && !!pool.length && !canWrite} onPress={() => change({ mode: id })} />)}
      </View>
      {mode === 'mixed' && <View style={s.wrap}>
        {(['recognition', 'speaking', 'listening', 'writing'] as const).map(id => <Choice key={id} name={'Mix in ' + modes[id][0].toLowerCase()} selected={mixed.includes(id) && (id !== 'writing' || canWrite)}
          disabled={id === 'writing' && !canWrite} onPress={() => change({ mixed: toggle(mixed, id) })} />)}
      </View>}
      <Text style={[s.copy, { color: p.inkMuted }]}>{modes[mode][2]}{goalMs ? ' Target ' + goalMs / 1000 + 's.' : ''}</Text>
      {options.group === 'weak' && pool.length > 10 && <Text style={[s.copy, { color: p.inkMuted }]}>
        Up to 10 of {pool.length} weak spots per round.
      </Text>}
      {warning && <Text style={[s.copy, { color: p.inkMuted }]}>Writing needs single kana with stroke data.</Text>}
      {reason && <Text accessibilityLiveRegion="polite" style={[s.copy, { color: p.ink }]}>{reason}</Text>}
      <Start action={launch} label="Start practice" disabled={!!reason} />
    </Panel>
  );
}

function Words({ play, level, select }: {
  play: (mode: DrillSkill) => void; level: Level; select: (level: Level) => void;
}) {
  const router = useRouter();
  const open = (mode: 'word' | 'sentence') => router.navigate({ pathname: '/unlimited', params: { level, mode, visit: String(Date.now()) } });
  return (
    <>
      <Panel title="Vocabulary">
        <Segment labels={levels} value={level} select={select} />
        <Activity label="Word reading" caption="Type the reading or take a quiz." Icon={Languages} press={() => play('recognition')} />
        <Activity label="Speaking" caption="Say the word aloud and check your reading." Icon={Mic} press={() => play('speaking')} />
        <Activity label="Word listening" caption="Match the recording to a word." Icon={Headphones} press={() => play('listening')} />
        <Activity label="Kanji writing" caption="Use the stroke guide, then rate your writing." Icon={PenLine} press={() => play('writing')} />
      </Panel>
      <Panel title="Stories and extra practice">
        <Activity label="Story quiz" caption="Read or listen, then choose each sentence’s meaning." Icon={BookOpenText}
          press={() => router.navigate('/extra')} />
        <Activity label="Fill in blanks" caption={levels[level] + ' sentences · Write the missing word.'} Icon={PenLine}
          press={() => open('sentence')} />
        <Activity label="Word clues" caption={levels[level] + ' words · Practice with clues and tracing.'} Icon={BookOpen}
          press={() => open('word')} />
      </Panel>
    </>
  );
}

function TargetSession({ params, items }: { params: Target; items: LearningItem[] }) {
  const router = useRouter();
  const { dataset, cardStates } = useApp();
  const familiar = params.section === 'familiar';
  const fromProgress = params.from === 'progress';
  const [round, setRound] = useState(() => {
    const ids = params.ids?.split(',') ?? [];
    const script = keys(scripts).find(id => id === params.script) ?? 'hiragana';
    if (familiar) return buildRound(unlockedWords(items, script, cardStates), ['recognition'], dataset.strokes);
    const mode = skills.find(s => s === params.mode) ?? 'recognition';
    const pool = items.filter(i => ids.includes(i.id) && (mode !== 'writing' || writable(i, dataset.strokes)));
    return shuffled(pool).map(item => ({ item, mode }));
  });
  const close = () => {
    router.setParams({ ids: '', mode: '', from: '', section: '', script: '', pair: '' });
    if (fromProgress) router.navigate('/progress');
    else if (familiar) router.navigate('/');
  };
  if (!round.length) return <Start action={close} label="No matching items · Go back" />;
  const switchSkill = params.pair === '1' ? () => {
    const mode = round[0].mode === 'recognition' ? 'listening' : 'recognition';
    setRound(round.map(card => ({ item: card.item, mode })));
  } : undefined;
  return <PracticeSession key={round[0].mode} switchSkill={switchSkill} cards={round} title={familiar ? 'Familiar words' : 'Focused practice'} onClose={close}
    closeLabel={fromProgress ? 'Back to progress' : familiar ? 'Back to daily' : undefined} />;
}

function useSelection(params: Target) {
  const { settings, updateSettings } = useApp();
  const router = useRouter();
  const saved = settings.practiceSelection ?? defaultSelection;
  const chart = !!(params.script || params.group);
  const [selection, setSelection] = useState<PracticeSelection>(() => ({
    ...saved,
    section: chart ? 'kana' : keys(sections).find(id => id === params.section) ?? saved.section,
    level: keys(levels).find(id => id === params.level) ?? saved.level,
    script: keys(scripts).find(id => id === params.script) ?? saved.script,
    group: keys(sets).find(id => id === params.group) ?? (chart ? 'basic' : saved.group),
    mode: chart ? 'learn' : saved.mode,
  }));
  const change = (patch: Partial<PracticeSelection>) => {
    const next = { ...selection, ...patch };
    setSelection(next);
    void updateSettings({ practiceSelection: next }).then(() => {
      if (chart || params.section || params.level) router.setParams({ script: '', group: '', level: '', section: '' });
    }).catch(error => console.warn('[Practice] Selection could not be saved', error));
  };
  return { options: selection, change };
}

function usePractice(items: LearningItem[], params: Target) {
  const { dataset, cardStates } = useApp();
  const { options, change } = useSelection(params);
  const { level, section } = options;
  const [round, setRound] = useState<Launch & { request: Request; attempt: number }>();
  const deck = useKanaDeck(items, options);
  const build = (request: Request): Launch => {
    if (request === 'kana') return deck.build();
    const familiar = request === 'familiar';
    const pool = familiar ? unlockedWords(items, options.script, cardStates)
      : items.filter(i => i.phase === level && (request !== 'writing' || /[一-龯]/.test(i.surface)));
    const title = familiar ? 'Familiar words' : levels[level] + ' words';
    const cards = buildRound(pool, [familiar ? 'recognition' : request], dataset.strokes);
    return { title, cards };
  };
  const launch = (request: Request) => {
    const next = build(request);
    if (next.cards.length) setRound({ ...next, request, attempt: (round?.attempt ?? 0) + 1 });
    else setRound(undefined);
  };
  return { options, change, level, section, deck, round, launch, end: () => setRound(undefined) };
}

function PracticeHome({ items, params }: { items: LearningItem[]; params: Target }) {
  const router = useRouter();
  const { palette: p } = useApp();
  const { options, change, level, section, deck, round, launch, end } = usePractice(items, params);
  const wide = useWindowDimensions().width >= 810;
  if (round) return <PracticeSession key={round.attempt} cards={round.cards} title={round.title} goalMs={round.goalMs}
    onClose={end} onRepeat={() => launch(round.request)} />;
  return (
    <ScrollView contentContainerStyle={[s.page, wide && s.wide]}>
      <Header section={section} select={section => change({ section })} table={() => router.navigate({
        pathname: '/kana-table', params: { script: options.script === 'katakana' ? 'katakana' : 'hiragana' },
      })} />
      <View style={wide ? s.columns : s.stack}>
        {section === 'words' ? <Words play={launch} level={level} select={level => change({ level })} /> : <>
          <Material items={items} change={change} options={options} readWords={() => launch('familiar')} />
          <ModePanel change={change} options={options} deck={deck} launch={() => launch('kana')} />
        </>}
      </View>
      <Text style={[s.copy, { color: p.inkMuted }]}>
        {section === 'kana' ? 'Graded rounds count toward matching daily missions.' : 'Vocabulary rounds update your progress. Stories and word clues are ungraded.'}
      </Text>
    </ScrollView>
  );
}

function Header({ section, select, table }: { section: Section; select: (section: Section) => void; table: () => void }) {
  const { palette: p } = useApp();
  return (
    <>
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.title, s.grow, { color: p.ink }]}>Practice</Text>
        {section === 'kana' && <Button onPress={table} style={s.button}>
          <Grid2X2 color={p.primary} size={18} />
          <Text style={[s.small, { color: p.primary }]}>Kana table</Text>
        </Button>}
      </View>
      <View style={{ maxWidth: 415 }}>
        <Segment labels={sections} value={section} select={select} />
      </View>
    </>
  );
}

export default function Practice() {
  const params = useLocalSearchParams<Target>();
  const { dataset } = useApp();
  const items = useMemo(() => practiceItems(dataset.items), [dataset]);
  if (params.ids || params.section === 'familiar') return <TargetSession key={[params.ids, params.mode, params.visit].join('/')} items={items} params={params} />;
  return <PracticeHome key={[params.section, params.script, params.level, params.group].join('/')} items={items} params={params} />;
}

const row = { flexDirection: 'row', alignItems: 'center', gap: 9 } as const;
const s = StyleSheet.create({
  page: { padding: 14, gap: 14, width: '100%', maxWidth: 620, alignSelf: 'center' },
  wide: { maxWidth: 1050, padding: 25, gap: 18 },
  row,
  grow: { flex: 1, minWidth: 0 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  stack: { gap: 14 },
  panel: { flexGrow: 1, flexBasis: 'auto', flexShrink: 1, gap: 14, padding: 17, borderRadius: 22 },
  title: { fontFamily: FONTS.serifBold, fontSize: 27 },
  heading: { fontFamily: FONTS.serifBold, fontSize: 21 },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: FONTS.sansBold, fontSize: 16 },
  small: { fontFamily: FONTS.sansBold, fontSize: 14, flexShrink: 1, textAlign: 'center' },
  segment: { padding: 4, gap: 2, borderRadius: 16 },
  button: { ...row, minHeight: 44, justifyContent: 'center', gap: 7, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 6 },
  wrap: { ...row, flexWrap: 'wrap', gap: 8 },
  choice: { flexBasis: '44%', flexGrow: 1, borderWidth: 1 },
  activity: { paddingTop: 10, minHeight: 62, borderTopWidth: 1 },
  cta: { backgroundColor: 'transparent', minHeight: 50, borderRadius: 14 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 590, maxHeight: '90%', flexGrow: 0 },
  tile: { minWidth: 51, minHeight: 49, paddingHorizontal: 4 },
  glyph: { fontFamily: FONTS.jpSemiBold, fontSize: 21 },
});
