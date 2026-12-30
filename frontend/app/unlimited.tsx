import React, { useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type TextProps } from 'react-native';
import { ArrowRight, ChevronDown, ChevronUp, Eye, EyeOff, Infinity as Unlimited, KeyRound, Play, RotateCcw } from 'lucide-react-native';
import { FuriganaText, type FuriganaPart } from '../src/components/FuriganaText';
import { PencilCanvas } from '../src/components/PencilCanvas';
import { ShinkaiPressable as Button } from '../src/components/ShinkaiPressable';
import { canAnswerInHiragana, getAnswerChars, type WritingScript } from '../src/engine';
import { createWritingDeck, type WritingMode, type SentencePrompt } from '../src/engine/writingPrompts';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS } from '../src/theme/tokens';

const JA_TEXT_PROPS: Partial<TextProps> =
  Platform.OS === 'web' ? ({ lang: 'ja' } as Partial<TextProps>) : {};

const modes = [
  ['mixed', 'Mixed'], ['word', 'Words'], ['sentence', 'Fill in blanks'],
] as const;
const scripts = [
  ['kanji', 'Kanji'], ['hiragana', 'Hiragana'],
] as const;
const levels = [
  ['all', 'All'], ['n5', 'N5'], ['n4', 'N4'], ['n3', 'N3'], ['n2', 'N2'], ['n1', 'N1'],
] as const;
type Level = typeof levels[number][0];

function useDecks() {
  const { dataset } = useApp();
  return useMemo(() => new Map(levels.map(([id]) => {
    const items = id === 'all' ? dataset.items : dataset.items.filter(item => item.phase === id);
    return [id, createWritingDeck({ ...dataset, items })];
  })), [dataset]);
}

function useInitialChoice() {
  const { writingQueue: { activePhase } } = useApp();
  const params = useLocalSearchParams();
  const initial = levels.find(([id]) => id === params.level)?.[0];
  const fallback = activePhase === 'hiragana' || activePhase === 'katakana' ? 'n5' : activePhase;
  const mode = modes.find(([id]) => id === params.mode)?.[0] ?? 'mixed';
  return { level: initial ?? fallback, mode };
}

function usePractice(scroll: React.RefObject<ScrollView | null>) {
  const { dataset } = useApp();
  const decks = useDecks();
  const [choice, setChoice] = useState(useInitialChoice());
  const { mode, level } = choice;
  const [script, setScript] = useState<WritingScript>('kanji');
  const [prompt, setPrompt] = useState(() => decks.get(level)!(mode));
  const [written, setWritten] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [tally, setTally] = useState({ complete: 0, incomplete: 0 });
  const canHiragana = canAnswerInHiragana(prompt.item, dataset.strokes);
  const activeScript: WritingScript = script === 'hiragana' && canHiragana ? 'hiragana' : 'kanji';
  const chars = getAnswerChars(prompt.item, activeScript, dataset.strokes);
  const finished = written === chars.length;
  const locked = revealed && !finished;
  const complete = tally.complete + Number(finished && !revealed);
  const incomplete = tally.incomplete + Number(revealed);
  const load = (choice: WritingMode, target: Level) => {
    setTally({ complete, incomplete }); setChoice({ mode: choice, level: target });
    setPrompt(decks.get(target)!(choice, prompt)); setWritten(0); setRevealed(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const next = (choice = mode, target = level) => {
    if (!locked && (choice !== mode || target !== level || finished)) load(choice, target);
  };
  const switchScript = (choice: WritingScript) => {
    if (locked || choice === activeScript || (choice === 'hiragana' && !canHiragana)) return;
    setScript(choice);
    if (finished) load(mode, level); else setWritten(0);
  };
  return { mode, level, activeScript, canHiragana, prompt, chars, written, revealed, finished, locked,
    complete, incomplete, next, switchScript, accept: () => setWritten(Math.min(chars.length, written + 1)),
    reveal: () => setRevealed(true) };
}

type Practice = ReturnType<typeof usePractice>;

function Picker<T extends string>({ options, value, locked, select }: {
  options: readonly (readonly [T, string])[]; value: T; locked: boolean; select: (id: T) => void;
}) {
  const { palette: p } = useApp();
  return (
    <View style={[s.row, s.picker, { backgroundColor: p.bg }]}>
      {options.map(([id, name]) => (
        <Button key={id} onPress={() => select(id)} disabled={locked || value === id}
          accessibilityState={{ selected: value === id }}
          style={[s.mode, value === id && { backgroundColor: p.primary }, locked && { opacity: 0.65 }]}>
          <Text style={[s.label, { color: value === id ? p.primaryInk : p.inkMuted }]}>{name}</Text>
        </Button>
      ))}
    </View>
  );
}

function ScriptPicker({ script, canHiragana, locked, select }: {
  script: WritingScript; canHiragana: boolean; locked: boolean; select: (id: WritingScript) => void;
}) {
  const { palette: p } = useApp();
  return (
    <View style={[s.row, s.picker, s.scriptPicker, { backgroundColor: p.bg }]}>
      {scripts.map(([id, name]) => {
        const selected = script === id;
        const unavailable = id === 'hiragana' && !canHiragana;
        const disabled = locked || selected || unavailable;
        return (
          <Button key={id} onPress={() => select(id)} disabled={disabled}
            accessibilityLabel={`Answer in ${name}`} accessibilityState={{ selected }}
            style={[s.mode, selected && { backgroundColor: p.primary }, (locked || unavailable) && { opacity: 0.55 }]}>
            <Text style={[s.label, { color: selected ? p.primaryInk : p.inkMuted }]}>{name}</Text>
          </Button>
        );
      })}
    </View>
  );
}

function ClueToggle({ label, on, toggle }: { label: string; on: boolean; toggle: () => void }) {
  const { palette: p } = useApp();
  const { width } = useWindowDimensions();
  const Icon = on ? Eye : EyeOff;
  const color = on ? p.primary : p.inkMuted;
  return (
    <Button onPress={toggle} accessibilityState={{ selected: on }}
      style={[s.button, { paddingHorizontal: 8, backgroundColor: on ? p.primarySoft : p.bg }]}>
      {width >= 350 && <Icon size={16} color={color} />}
      <Text style={[s.label, { color }]}>{label}</Text>
    </Button>
  );
}

function Sentence({ prompt, showRomaji, showFurigana, filled, answer }: {
  prompt: SentencePrompt; showRomaji: boolean; showFurigana: boolean; filled: boolean; answer: boolean;
}) {
  const { palette: p } = useApp();
  const reading = answer ? prompt.sentenceRomaji.replace('___', prompt.item.romaji) : prompt.sentenceRomaji;
  const blankPart: FuriganaPart = { text: '＿\u2060＿', color: p.primary };
  const filledParts: FuriganaPart[] = prompt.sentenceFurigana.answer.map(seg => ({
    ...seg, color: p.primary, furiganaColor: p.primary,
  }));
  const segments: FuriganaPart[] = [
    ...prompt.sentenceFurigana.before,
    ...(filled ? filledParts : [blankPart]),
    ...prompt.sentenceFurigana.after,
  ];
  return (
    <View style={s.center}>
      <FuriganaText segments={segments} showFurigana={showFurigana}
        textStyle={[s.japanese, { color: p.ink }]} furiganaColor={p.inkMuted} furiganaSize={11} />
      {showRomaji && <Text style={[s.body, { color: p.primary }]}>{reading}</Text>}
      <Text style={[s.body, { color: p.inkMuted }]}>{prompt.item.exampleEn}</Text>
    </View>
  );
}

function Clue({ prompt, finished, revealed }: Practice) {
  const { palette: p, settings, updateSettings } = useApp();
  const [sentence, setSentence] = useState(false);
  const [answer, setAnswer] = useState(false);
  const { item } = prompt;
  const blank = prompt.kind === 'sentence';
  const furigana = settings.showFurigana;
  const toggleFurigana = () => {
    void updateSettings({ showFurigana: !furigana }).catch((err) => {
      console.error('[Unlimited] Failed to save furigana setting:', err);
    });
  };
  return (
    <View style={s.center}>
      {!blank && <Text style={[s.label, { color: p.inkMuted }]}>Write in Japanese</Text>}
      {blank && <Sentence prompt={prompt} showRomaji={sentence} showFurigana={furigana}
        filled={finished || revealed} answer={answer} />}
      <Text style={[blank ? s.meaning : s.word, { color: p.ink }]}>
        {item.meaning}{answer && <Text style={{ color: p.primary }}> · {item.romaji}</Text>}
      </Text>
      <View style={[s.row, s.wrap]}>
        {(blank || finished || revealed) && (
          <ClueToggle label="Furigana" on={furigana} toggle={toggleFurigana} />
        )}
        {blank && <ClueToggle label="Sentence romaji" on={sentence} toggle={() => setSentence(!sentence)} />}
        <ClueToggle label="Answer romaji" on={answer} toggle={() => setAnswer(!answer)} />
      </View>
    </View>
  );
}

function Answer({ prompt, chars, written, revealed, finished, activeScript, canHiragana, locked, switchScript }: Practice) {
  const { palette: p, settings } = useApp();
  const status = revealed ? (finished ? 'Copied · Incomplete' : 'Incomplete · Trace the answer')
    : finished ? 'Complete' : `Write character ${written + 1} of ${chars.length}`;
  const color = revealed ? p.warning : finished ? p.success : p.inkMuted;
  return (
    <View style={[s.center, s.answer, { borderColor: p.border }]} accessibilityLiveRegion="polite">
      <ScriptPicker script={activeScript} canHiragana={canHiragana} locked={locked} select={switchScript} />
      {(revealed || finished) && (
        <View style={[s.answerKey, {
          backgroundColor: revealed ? p.warningSoft : p.successSoft,
          borderColor: revealed ? p.warning : p.success,
        }]}>
          <FuriganaText segments={prompt.answerFurigana} showFurigana={settings.showFurigana}
            textStyle={[s.answerKeyText, { color: p.ink }]}
            furiganaColor={revealed ? p.warning : p.success} furiganaSize={12} />
        </View>
      )}
      <View style={[s.row, s.wrap]}>
        {chars.map((char, index) => (
          <View key={index} style={[s.slot, {
            borderColor: index < written ? p.success : index === written ? p.primary : p.border,
            backgroundColor: index < written ? p.successSoft : index === written ? p.primarySoft : p.bg,
          }]}>
            <Text {...JA_TEXT_PROPS} style={[s.japanese, { color: index < written ? p.success : p.ink }]}>
              {index < written || revealed ? char : ''}
            </Text>
          </View>
        ))}
      </View>
      <Text style={[s.label, { color }]}>{status}</Text>
    </View>
  );
}

function Header({ practice, split }: { practice: Practice; split: boolean }) {
  const { palette: p } = useApp();
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronUp : ChevronDown;
  const level = practice.level === 'all' ? 'All' : practice.level.toUpperCase();
  return (
    <>
      <View style={[s.row, s.wrap]}>
        {split && <Unlimited size={24} color={p.primary} />}
        <View style={{ flexShrink: 1 }}>
          <Text accessibilityRole="header" style={[s.title, { fontSize: split ? 23 : 20, color: p.ink }]}>Unlimited writing</Text>
          <Text style={[s.score, { color: p.inkMuted }]} accessibilityLiveRegion="polite">
            {practice.complete} complete   ·   {practice.incomplete} incomplete
          </Text>
        </View>
        <Button style={[s.button, { backgroundColor: p.bg }]} onPress={() => setOpen(!open)}
          accessibilityState={{ expanded: open }} accessibilityLabel={`JLPT level, ${level}`}>
          <Text style={[s.label, { color: p.primary }]}>{level}</Text>
          <Icon size={16} color={p.primary} />
        </Button>
      </View>
      {open && <Picker options={levels} value={practice.level} locked={practice.locked}
        select={id => { setOpen(false); practice.next(practice.mode, id); }} />}
    </>
  );
}

function PromptCard({ practice, split }: { practice: Practice; split: boolean }) {
  const { palette: p } = useApp();
  return (
    <View style={[s.card, split && s.wideCard, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
      <Header practice={practice} split={split} />
      <Picker options={modes} value={practice.mode} locked={practice.locked} select={practice.next} />
      <Clue {...practice} />
      <Answer {...practice} />
    </View>
  );
}

function Tools({ practice, clear, play }: { practice: Practice; clear: () => void; play: () => void }) {
  const { palette: p } = useApp();
  if (practice.finished) return (
    <Button style={[s.primary, { backgroundColor: p.primary }]} onPress={() => practice.next()}>
      <Text style={[s.action, { color: p.primaryInk }]}>Next prompt</Text>
      <ArrowRight size={19} color={p.primaryInk} />
    </Button>
  );
  const Icon = practice.revealed ? Play : KeyRound;
  return (
    <View style={s.center}>
      <View style={s.row}>
        <Button style={[s.button, { backgroundColor: p.surface }]} onPress={clear}>
          <RotateCcw size={17} color={p.inkMuted} />
          <Text style={[s.label, { color: p.inkMuted }]}>Clear</Text>
        </Button>
        <Button style={[s.button, { backgroundColor: p.primarySoft }]} onPress={practice.revealed ? play : practice.reveal}>
          <Icon size={17} color={p.primary} />
          <Text style={[s.label, { color: p.primary }]}>{practice.revealed ? 'Play stroke' : 'Answer key'}</Text>
        </Button>
      </View>
      {!practice.revealed && <Text style={[s.score, { color: p.inkMuted }]}>Using the key marks this prompt incomplete.</Text>}
    </View>
  );
}

function Pad({ practice, size }: { practice: Practice; size: number }) {
  const { settings, dataset, palette } = useApp();
  const [reset, setReset] = useState(0);
  const [ghost, setGhost] = useState(0);
  const [allowTouch, setAllowTouch] = useState(false);
  const { chars, written, revealed, accept, activeScript } = practice;
  const index = Math.min(written, chars.length - 1);
  const char = chars[index];
  const pencilOnly = settings.pencilOnly && !allowTouch;
  return (
    <View style={s.center}>
      <PencilCanvas key={`${practice.prompt.item.id}-${practice.prompt.kind}-${activeScript}-${index}-${reset}`} char={char} strokes={dataset.strokes[char]} palette={palette}
        accessibilityLabel={`Writing canvas for character ${index + 1} of ${chars.length}`}
        pencilOnly={pencilOnly} size={size} autoDemo={false} showReferenceOverlay={revealed}
        ghostTrigger={ghost} onCharacterComplete={() => { setGhost(0); accept(); }} />
      <Tools practice={practice} clear={() => { setReset(reset + 1); setGhost(0); }} play={() => setGhost(ghost + 1)} />
      {pencilOnly && <Button style={s.button} onPress={() => setAllowTouch(true)}>
        <Text style={[s.label, { color: palette.primary }]}>Pencil only · Enable touch</Text>
      </Button>}
    </View>
  );
}

export default function UnlimitedScreen() {
  const { visit } = useLocalSearchParams<{ visit?: string }>();
  return <UnlimitedPractice key={visit} />;
}

function UnlimitedPractice() {
  const router = useRouter();
  const { settings, palette } = useApp();
  const { width, height } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const practice = usePractice(scroll);
  const split = width >= 768;
  const reserved = practice.prompt.kind === 'sentence' ? 610 : 530;
  const size = split ? Math.min(450, Math.floor(width * 0.44), Math.max(285, height - 275))
    : Math.min(350, width - 40, Math.max(220, height - reserved));
  return (
    <ScrollView ref={scroll} role={Platform.OS === 'web' ? 'main' : undefined} contentContainerStyle={s.page}>
      <View style={[s.layout, split && { flexDirection: settings.leftHanded ? 'row-reverse' : 'row', gap: 24 }]}>
        <PromptCard practice={practice} split={split} />
        <Pad practice={practice} size={size} />
      </View>
      <Text style={[s.score, { color: palette.inkMuted }]}>Tracing and clues are ungraded.</Text>
      <Button style={s.button} onPress={() => router.navigate({ pathname: '/practice', params: { section: 'words', level: practice.level } })}>
        <Text style={[s.label, { color: palette.primary }]}>Back to Words &amp; sentences</Text>
      </Button>
    </ScrollView>
  );
}

const row = { flexDirection: 'row', alignItems: 'center', gap: 8 } as const;
const button = { ...row, justifyContent: 'center', minHeight: 44, paddingHorizontal: 12, borderRadius: 24 } as const;
const s = StyleSheet.create({
  page: { alignItems: 'center', padding: 8, gap: 16, paddingBottom: 26 },
  layout: { width: '100%', maxWidth: 1000, alignItems: 'center', justifyContent: 'center', gap: 8 },
  card: { width: '100%', maxWidth: 500, borderRadius: 20, padding: 8, gap: 6 },
  wideCard: { flex: 1, padding: 20, gap: 16 },
  row,
  wrap: { flexWrap: 'wrap', justifyContent: 'center' },
  center: { alignItems: 'center', gap: 4 },
  title: { fontFamily: FONTS.serifBold, lineHeight: 30 },
  score: { fontFamily: FONTS.sansMedium, fontSize: 14, textAlign: 'center', fontVariant: ['tabular-nums'] },
  picker: { padding: 3, borderRadius: 14, gap: 2 },
  mode: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 12 },
  label: { fontFamily: FONTS.sansBold, fontSize: 14, textAlign: 'center' },
  body: { fontFamily: FONTS.sansMedium, fontSize: 16, textAlign: 'center' },
  japanese: { fontFamily: FONTS.jpSemiBold, fontSize: 25, lineHeight: 36, textAlign: 'center' },
  word: { fontFamily: FONTS.serifBold, fontSize: 30, textAlign: 'center' },
  meaning: { fontFamily: FONTS.sansBold, fontSize: 19, textAlign: 'center' },
  button,
  scriptPicker: { width: '100%', maxWidth: 220, marginBottom: 4 },
  answer: { paddingTop: 6, borderTopWidth: 1, gap: 6 },
  answerKey: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 12, borderWidth: 1 },
  answerKeyText: { fontFamily: FONTS.jpSemiBold, fontSize: 22, lineHeight: 30, textAlign: 'center' },
  slot: { width: 41, height: 43, borderRadius: 9, borderWidth: 1, justifyContent: 'center' },
  primary: { ...button, paddingHorizontal: 26, minHeight: 50 },
  action: { fontFamily: FONTS.sansBold, fontSize: 16 },
});
