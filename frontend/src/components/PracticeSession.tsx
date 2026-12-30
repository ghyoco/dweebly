import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ArrowRight, Check, X } from 'lucide-react-native';
import { stopSpeech } from '../audio/speech';
import type { LearningItem } from '../engine';
import { shuffled } from '../engine/kanaPractice';
import { gradePractice, isKana, practiceHint, practiceItems, shuffledRecall, type Attempt, type PracticeCard } from '../engine/practice';
import { useApp } from '../state/AppContext';
import { addMixup } from '../storage/types';
import { cardShadowStyle, FONTS } from '../theme/tokens';
import { Introduction, Listen, ListeningPrompt } from './PracticePrompt';
import { PracticeReading, useReadingOptions, WriteFromReading } from './PracticeReading';
import { PracticeRecap } from './PracticeRecap';
import { useWritingOptions, WritingSession, type WritingOptions } from './WritingSession';
import { ShinkaiPressable as Button } from './ShinkaiPressable';
import { KumihimoCordBar } from './ShinkaiMotifs';

const seconds = (ms: number) => (ms / 1000).toFixed(1) + 's';
const skill = { speaking: 'Speaking', recognition: 'Reading', listening: 'Listening', writing: 'Writing' };

type Props = {
  cards: PracticeCard[]; onClose: () => void; title: string; onComplete?: (skipAudio?: boolean) => void;
  daily?: string; goalMs?: number; onRepeat?: () => void; closeLabel?: string; switchSkill?: () => void;
  writingOptions?: WritingOptions; readingOptions?: ReturnType<typeof useReadingOptions>;
};
type QuestionProps = {
  reading: ReturnType<typeof useReadingOptions>; refresh?: () => void; card: PracticeCard; peers: LearningItem[]; skip: () => void; next: (result: Attempt) => void; goalMs?: number;
};

function useSaveResult() {
  const { recordReview, settings, updateSettings } = useApp();
  const [error, setError] = useState('');
  const save = async (result: Attempt) => {
    const { item, mode, ms, mistaken, rating } = result;
    try {
      await recordReview(item.id, mode, rating, ms);
    } catch (err) {
      console.warn('[Practice] Review failed', err);
      setError('Couldn’t save this review. Practice this item again later.');
      return;
    }
    if (!mistaken || !isKana(item) || item.surface.length + mistaken.surface.length !== 2) return;
    try {
      await updateSettings(addMixup(settings, item.surface + mistaken.surface, mode));
    } catch (err) {
      console.warn('[Practice] Saving mix-up failed', err);
      setError('Review saved, but this pair couldn’t be saved.');
    }
  };
  return { error, save };
}

function Feedback({ result, goalMs }: { result: Attempt; goalMs?: number }) {
  const { palette: p } = useApp();
  const { item, ms, rating, mistaken, answer } = result;
  const correct = rating > 1, Icon = correct ? Check : X;
  const color = correct ? p.success : p.danger;
  const status = !answer ? 'Revealed' : !correct ? 'Missed' : goalMs && ms <= goalMs ? 'On target' : 'Correct';
  const size = Math.min(82, (Math.min(590, useWindowDimensions().width) - 90) / item.surface.length);
  return (
    <View style={s.center} accessibilityLiveRegion="polite">
      <Text lang="ja" style={[s.glyph, { color: p.ink, fontSize: size }]}>{item.surface}</Text>
      <View style={s.row}>
        <Icon size={20} color={color} />
        <Text style={[s.label, { color }]}>{status} · {seconds(ms)}</Text>
      </View>
      <Text style={[s.title, { color: p.ink }]}>{item.romaji}</Text>
      <Text style={[s.copy, { color: p.inkMuted }]}>{practiceHint(item)}</Text>
      {mistaken && <Text style={[s.copy, { color: p.ink }]}>
        {mistaken.surface} reads {mistaken.romaji}. {practiceHint(mistaken)}
      </Text>}
      {!correct && !!answer && !mistaken && <Text style={[s.copy, { color: p.inkMuted }]}>You typed “{answer}”</Text>}
    </View>
  );
}

function Advance({ go, item }: { go: () => void; item: LearningItem }) {
  const { palette: p } = useApp();
  useFocusEffect(useCallback(() => {
    if (typeof document === 'undefined') return;
    const enter = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && !event.repeat && event.target === document.body) go();
    };
    document.addEventListener('keydown', enter);
    return () => document.removeEventListener('keydown', enter);
  }, [go]));
  return (
    <View style={s.row}>
      <Listen item={item} />
      <Button style={[s.cta, { backgroundColor: p.primary }]} onPress={go}>
        <Text style={[s.label, { color: p.primaryInk }]}>Next</Text>
        <ArrowRight size={18} color={p.primaryInk} />
      </Button>
    </View>
  );
}

function useAnswer({ card }: QuestionProps) {
  const { dataset } = useApp();
  const items = useMemo(() => practiceItems(dataset.items), [dataset]);
  const [result, setResult] = useState<Attempt>();
  const { error, save } = useSaveResult();
  const startedRef = useRef(0), busy = useRef(false);
  useFocusEffect(useCallback(() => { startedRef.current = card.mode === 'listening' ? 0 : Date.now(); }, [card.mode]));
  const submit = async (answer: string, choice?: LearningItem) => {
    if (busy.current) return;
    busy.current = true;
    const ms = Math.min(86400000, Math.max(0, Date.now() - startedRef.current));
    const attempt = gradePractice(card, items, answer, ms, choice);
    await save(attempt);
    setResult(attempt);
  };
  return { items, startedRef, busy, submit, result, error };
}

function Question(props: QuestionProps) {
  const { card, peers, skip, goalMs, next, refresh, reading } = props;
  const { palette: p } = useApp();
  const { items, startedRef, busy, submit, result, error } = useAnswer(props);
  const [writing, setWriting] = useState(false);
  return <>
    {card.mode === 'recognition' ? <PracticeReading options={reading} item={card.item} items={items}
      submit={submit} result={result} goalMs={goalMs} write={() => { stopSpeech(); setWriting(true); }} />
      : result ? <Feedback result={result} goalMs={goalMs} />
      : <ListeningPrompt item={card.item} peers={peers} items={items} startedRef={startedRef}
        skip={() => { if (!busy.current) skip(); }} submit={submit} />}
    {!!error && <Text accessibilityRole="alert" style={[s.copy, { color: p.danger }]}>{error}</Text>}
    {writing ? <WriteFromReading item={card.item} close={() => setWriting(false)} />
      : result && <Advance go={() => next(result)} item={card.item} />}
    {!result && refresh && <Button style={s.link} onPress={() => { if (!busy.current) refresh(); }}>
      <Text style={[s.label, { color: p.primary }]}>Review sounds</Text>
    </Button>}
  </>;
}

function ResultRow({ result }: { result: Attempt }) {
  const { palette: p } = useApp();
  const { item, rating, ms, mode } = result;
  return (
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { color: p.ink }]}>{item.surface}  ·  {item.romaji}</Text>
        <Text style={[s.copy, { textAlign: 'left', color: p.inkMuted }]}>{skill[result.speaking ? 'speaking' : mode]}</Text>
      </View>
      <Text style={[s.label, { color: rating > 1 ? p.success : p.danger }]}>{rating > 1 ? '✓' : '×'} {seconds(ms)}</Text>
    </View>
  );
}

type SummaryProps = Omit<Props, 'cards'> & { results: Attempt[]; retry: (cards: PracticeCard[]) => void };

function Recap({ results, goalMs, retry, onClose, onRepeat, closeLabel }: SummaryProps) {
  const { palette: p } = useApp();
  const hits = results.filter(result => result.rating > 1);
  const average = results.reduce((sum, result) => sum + result.ms, 0) / results.length;
  const misses = results.filter(result => result.rating === 1 || (goalMs && result.ms > goalMs));
  return (
    <>
      <Text style={[s.title, { color: p.ink }]}>{hits.length} / {results.length} {results.some(r => r.mode === 'writing') ? 'complete' : 'correct'}</Text>
      <Text style={[s.copy, { color: p.inkMuted }]}>
        {seconds(average)} per answer {goalMs ? '· ' + (results.length - misses.length) + ' on target' : ''}
      </Text>
      {results.map(result => <ResultRow key={(result.speaking ? 'speaking' : result.mode) + result.item.id} result={result} />)}
      {!!misses.length && <Button style={[s.cta, { backgroundColor: p.primary }]}
        onPress={() => retry(shuffled(misses.map(({ item, mode, speaking }) => ({ item, mode, speaking }))))}>
        <Text style={[s.label, { color: p.primaryInk }]}>Retry {misses.length}</Text>
      </Button>}
      {onRepeat && <Button style={[s.cta, { backgroundColor: p.primarySoft }]} onPress={onRepeat}>
        <Text style={[s.label, { color: p.primary }]}>Another round</Text>
      </Button>}
      <Button style={s.link} onPress={onClose}><Text style={[s.label, { color: p.primary }]}>{closeLabel ?? 'Back to practice'}</Text></Button>
    </>
  );
}

function useRound({ cards, onClose, onComplete, goalMs }: Props) {
  const reading = useReadingOptions(goalMs ? 'speed' : 'typing');
  const speaking = useReadingOptions('speaking');
  const [deck, setDeck] = useState(cards);
  const [results, setResults] = useState<Attempt[]>([]);
  const [studying, setStudying] = useState(() => cards.some(card => card.introduce));
  const [deferred, setDeferred] = useState(false);
  useFocusEffect(useCallback(() => stopSpeech, []));
  const next = (result: Attempt) => {
    stopSpeech();
    if (results.length + 1 === deck.length && onComplete) return onComplete(deferred);
    setResults([...results, result]);
  };
  const skip = () => {
    stopSpeech();
    const remaining = deck.slice(results.length).filter(card => card.mode !== 'listening');
    if (!remaining.length && (!results.length || onComplete)) return (onComplete ?? onClose)(true);
    setDeck([...deck.slice(0, results.length), ...remaining]);
    setDeferred(true);
  };
  const retry = (cards: PracticeCard[]) => { setDeck(cards); setResults([]); setDeferred(false); };
  const proceed = () => { stopSpeech(); setDeck(shuffledRecall(deck)); setStudying(false); };
  const refresh = () => setStudying(true);
  return { reading, speaking, deck, results, studying, deferred, next, skip, retry, proceed, refresh };
}

type Round = ReturnType<typeof useRound>;

function RoundHeader({ props, round }: { props: Props; round: Round }) {
  const { palette: p } = useApp();
  const { deck, results, studying, deferred } = round;
  const card = deck[results.length];
  const label = card && skill[card.speaking ? 'speaking' : card.mode];
  const title = label && props.title !== label ? props.title + ' · ' + label : props.title;
  return <>
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <View style={{ flex: 1 }}>
        {!!props.daily && <Text style={[s.copy, { color: p.primary, textAlign: 'left' }]}>{props.daily}</Text>}
        <Text accessibilityRole="header" style={[s.label, { color: p.ink }]}>
          {studying ? props.title : title} · {Math.min(results.length + 1, deck.length)} / {deck.length}
        </Text>
      </View>
      <Button onPress={props.onClose} style={s.close} accessibilityLabel="End quiz"><X size={21} color={p.ink} /></Button>
    </View>
    <KumihimoCordBar progress={results.length / deck.length} palette={p} height={5} />
    {props.switchSkill && <Button style={s.link} onPress={props.switchSkill}>
      <Text style={[s.label, { color: p.primary }]}>Switch to {deck[0].mode === 'listening' ? 'reading' : 'listening'}</Text>
    </Button>}
    {!!props.goalMs && <Text style={[s.copy, { color: p.primary }]}>Target · {seconds(props.goalMs)}</Text>}
    {deferred && <Text style={[s.copy, { color: p.inkMuted }]}>Listening skipped for this round.</Text>}
  </>;
}

function RoundContent({ props, round }: { props: Props; round: Round }) {
  const { deck, results, studying, next, skip, retry, proceed, refresh } = round;
  const card = deck[results.length];
  if (!card) return <Recap {...props} results={results} retry={retry} />;
  const intro = deck.filter(c => c.introduce);
  const peers = deck.map(c => c.item);
  if (studying) return <Introduction items={intro.length ? intro.map(c => c.item) : peers} proceed={proceed} />;
  const review = props.daily && !results.length && !intro.length && peers.every(isKana);
  return <Question reading={card.speaking ? round.speaking : props.readingOptions ?? round.reading} card={card} peers={peers} next={next} skip={skip} goalMs={props.goalMs}
    refresh={review ? refresh : undefined} />;
}

export function PracticeSession(props: Props) {
  const { palette: p } = useApp();
  const round = useRound(props);
  const options = useWritingOptions();
  const { deck, results, studying, next } = round;
  const card = deck[results.length];
  if (card?.mode === 'writing' && !studying) {
    const position = 'Writing ' + (results.length + 1) + ' / ' + deck.length;
    return <WritingSession options={props.writingOptions ?? options} step={{
      item: card.item, onClose: props.onClose,
      caption: props.daily ? props.daily + '\n' + position : position,
      onRated: (rating, ms) => next({ ...card, rating, ms, answer: card.item.surface }),
    }} />;
  }
  if (!card && results.every(r => r.mode === 'writing')) {
    const { onClose, onRepeat, closeLabel } = props;
    return <PracticeRecap activity="writing" round={{ count: results.length, onClose, onRepeat, closeLabel }} />;
  }
  return (
    <ScrollView key={studying ? 'intro' : results.length} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <View style={[s.panel, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
        <RoundHeader props={props} round={round} />
        <RoundContent props={props} round={round} />
      </View>
    </ScrollView>
  );
}

const row = { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 } as const;
const s = StyleSheet.create({
  page: { width: '100%', alignSelf: 'center', padding: 14, maxWidth: 590 },
  panel: { paddingHorizontal: 17, paddingTop: 10, paddingBottom: 22, borderRadius: 23, gap: 13 },
  center: { alignItems: 'center', gap: 8 },
  row,
  link: { ...row, minHeight: 44, padding: 8 },
  close: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  cta: { ...row, minHeight: 50, borderRadius: 14, paddingHorizontal: 20 },
  title: { fontFamily: FONTS.serifBold, fontSize: 27, textAlign: 'center' },
  glyph: { fontFamily: FONTS.jpSemiBold, textAlign: 'center', paddingBottom: 10 },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  label: { fontFamily: FONTS.sansBold, fontSize: 16 },
});
