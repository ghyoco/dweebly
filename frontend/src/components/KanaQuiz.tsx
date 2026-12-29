import React, { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ArrowRight, Check, Volume2, X } from 'lucide-react-native';
import { speakJapanese, stopSpeech } from '../audio/speech';
import type { LearningItem } from '../engine';
import { mnemonicFor } from '../engine/kana';
import { gradeKana, kanaRating, shuffled, type KanaPrompt, type KanaResult, type KanaRound } from '../engine/kanaPractice';
import { useApp } from '../state/AppContext';
import { MAX_KANA_MIXUPS } from '../storage/types';
import { cardShadowStyle, FONTS } from '../theme/tokens';
import { ShinkaiPressable as Button } from './ShinkaiPressable';
import { KumihimoCordBar } from './ShinkaiMotifs';

const titles = { lesson: 'Recall quiz', review: 'Review', pairs: 'Lookalikes', speed: 'Speed round', words: 'Read words' };
const seconds = (ms: number) => (ms / 1000).toFixed(1) + 's';

type Props = { round: KanaRound; symbols: LearningItem[]; close: () => void };
type QuestionProps = {
  card: KanaPrompt; symbols: LearningItem[]; next: (result: KanaResult) => void; goalMs?: number;
};

function useSaveResult() {
  const { recordReview, settings, updateSettings } = useApp();
  const [error, setError] = useState('');
  const save = async (result: KanaResult) => {
    const { card, ms, mistaken } = result;
    if (!('id' in card)) return;
    try {
      await recordReview(card.id, 'recognition', kanaRating(result), ms);
    } catch (err) {
      console.warn('[Kana] Review failed', err);
      setError('Couldn’t save this review.');
      return;
    }
    if (!mistaken) return;
    const kanaMixups = [...(settings.kanaMixups ?? []), card.surface + mistaken.surface].slice(-MAX_KANA_MIXUPS);
    try {
      await updateSettings({ kanaMixups });
    } catch (err) {
      console.warn('[Kana] Saving mix-up failed', err);
      setError('Review saved, but this pair couldn’t be saved.');
    }
  };
  return { error, save };
}

function AnswerField({ submit }: { submit: (answer: string) => void }) {
  const { palette: p } = useApp();
  const [value, setValue] = useState('');
  const check = () => value.trim() && submit(value.trim());
  return (
    <>
      <View style={s.row}>
        <TextInput autoFocus autoCorrect={false} autoCapitalize="none" spellCheck={false} returnKeyType="done"
          value={value} maxLength={40} onChangeText={setValue} onSubmitEditing={check}
          placeholder="Type in romaji" accessibilityLabel="Type in romaji" placeholderTextColor={p.inkSubtle}
          style={[s.field, { color: p.ink, borderColor: p.borderStrong, backgroundColor: p.bg }]} />
        <Button disabled={!value.trim()} onPress={check}
          style={[s.cta, { backgroundColor: value.trim() ? p.primary : p.surfaceAlt }]}>
          <Text style={[s.label, { color: value.trim() ? p.primaryInk : p.inkMuted }]}>Check</Text>
        </Button>
      </View>
      <Button style={s.link} onPress={() => submit('')}>
        <Text style={[s.label, { color: p.primary }]}>Show answer</Text>
      </Button>
    </>
  );
}

function Feedback({ result, goalMs }: { result: KanaResult; goalMs?: number }) {
  const { palette: p } = useApp();
  const { card, ms, correct, mistaken, answer } = result;
  const Icon = correct ? Check : X;
  const color = correct ? p.success : p.danger;
  const status = !answer ? 'Revealed' : !correct ? 'Missed' : goalMs && ms <= goalMs ? 'On target' : 'Correct';
  return (
    <View style={s.center} accessibilityLiveRegion="polite">
      <View style={s.row}>
        <Icon size={20} color={color} />
        <Text style={[s.label, { color }]}>{status} · {seconds(ms)}</Text>
      </View>
      <Text style={[s.title, { color: p.ink }]}>{card.romaji}</Text>
      <Text style={[s.copy, { color: p.inkMuted }]}>{'id' in card ? mnemonicFor(card.surface) : card.meaning}</Text>
      {mistaken && <Text style={[s.copy, { color: p.ink }]}>
        {mistaken.surface} reads {mistaken.romaji}. {mnemonicFor(mistaken.surface)}
      </Text>}
      {!correct && !!answer && !mistaken && <Text style={[s.copy, { color: p.inkMuted }]}>You typed “{answer}”</Text>}
    </View>
  );
}

function Advance({ go, text }: { go: () => void; text: string }) {
  const { palette: p } = useApp();
  const [failed, setFailed] = useState(false);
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
      <Button style={s.link} onPress={async () => setFailed(!(await speakJapanese(text)).ok)}>
        <Volume2 size={18} color={p.primary} />
        <Text style={[s.label, { color: p.primary }]}>{failed ? 'Retry' : 'Listen'}</Text>
      </Button>
      <Button style={[s.cta, { backgroundColor: p.primary }]} onPress={go}>
        <Text style={[s.label, { color: p.primaryInk }]}>Next</Text>
        <ArrowRight size={18} color={p.primaryInk} />
      </Button>
    </View>
  );
}

function Question({ card, symbols, goalMs, next }: QuestionProps) {
  const { palette: p } = useApp();
  const { width } = useWindowDimensions();
  const [result, setResult] = useState<KanaResult>();
  const { error, save } = useSaveResult();
  const start = useRef(0);
  const busy = useRef(false);
  useFocusEffect(useCallback(() => { start.current = Date.now(); }, []));
  const submit = async (answer: string) => {
    if (busy.current) return;
    busy.current = true;
    const ms = Math.min(86400000, Math.max(0, Date.now() - start.current));
    const attempt = gradeKana(card, answer, ms, symbols);
    await save(attempt);
    setResult(attempt);
  };
  const fontSize = Math.min(110, Math.floor((width - 94) / card.surface.length), 430 / card.surface.length);
  return (
    <>
      <Text lang="ja" style={[s.glyph, { color: p.ink, fontSize }]}>{card.surface}</Text>
      {result ? <>
        <Feedback result={result} goalMs={goalMs} />
        {!!error && <Text accessibilityRole="alert" style={[s.copy, { color: p.danger }]}>{error}</Text>}
        <Advance go={() => next(result)} text={card.surface} />
      </> : <AnswerField submit={submit} />}
    </>
  );
}

function Recap({ results, goalMs, retry, close }: {
  results: KanaResult[]; goalMs?: number; retry: (cards: KanaPrompt[]) => void; close: () => void;
}) {
  const { palette: p } = useApp();
  const hits = results.filter(result => result.correct);
  const average = results.reduce((sum, result) => sum + result.ms, 0) / results.length;
  const misses = results.filter(result => !result.correct || (goalMs && result.ms > goalMs));
  return (
    <>
      <Text style={[s.title, { color: p.ink }]}>{hits.length} / {results.length} correct</Text>
      <Text style={[s.copy, { color: p.inkMuted }]}>
        {seconds(average)} per answer {goalMs ? ` · ${results.length - misses.length} on target` : ''}
      </Text>
      {results.map(({ card, correct, ms }) => (
        <View key={card.surface} style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.label, { color: p.ink }]}>{card.surface}  ·  {card.romaji}</Text>
          <Text style={[s.label, { color: correct ? p.success : p.danger }]}>{correct ? '✓' : '×'} {seconds(ms)}</Text>
        </View>
      ))}
      {!!misses.length && <Button style={[s.cta, { backgroundColor: p.primary }]}
        onPress={() => retry(shuffled(misses.map(result => result.card)))}>
        <Text style={[s.label, { color: p.primaryInk }]}>Retry {misses.length}</Text>
      </Button>}
      <Button style={s.link} onPress={close}><Text style={[s.label, { color: p.primary }]}>Back to practice</Text></Button>
    </>
  );
}

export function KanaQuiz({ round, symbols, close }: Props) {
  const { palette: p } = useApp();
  const [results, setResults] = useState<KanaResult[]>([]);
  const [cards, setCards] = useState(round.cards);
  const card = cards[results.length];
  const next = (result: KanaResult) => { stopSpeech(); setResults([...results, result]); };
  const retry = (deck: KanaPrompt[]) => { setCards(deck); setResults([]); };
  const exit = () => { stopSpeech(); close(); };
  return (
    <ScrollView key={results.length} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <View style={[s.panel, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text accessibilityRole="header" style={[s.label, { color: p.ink }]}>
            {titles[round.mode]} · {Math.min(results.length + 1, cards.length)} / {cards.length}
          </Text>
          <Button onPress={exit} style={s.close} accessibilityLabel="End quiz"><X size={21} color={p.ink} /></Button>
        </View>
        <KumihimoCordBar progress={results.length / cards.length} palette={p} height={5} />
        {!!round.goalMs && <Text style={[s.copy, { color: p.primary }]}>Target · {seconds(round.goalMs)}</Text>}
        {card ? <Question card={card} next={next} symbols={symbols} goalMs={round.goalMs} />
          : <Recap results={results} retry={retry} close={exit} goalMs={round.goalMs} />}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { width: '100%', alignSelf: 'center', padding: 16, maxWidth: 590 },
  panel: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24, borderRadius: 23, gap: 14 },
  center: { alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, padding: 8 },
  close: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  cta: { minHeight: 50, borderRadius: 14, paddingHorizontal: 20, alignItems: 'center',
    justifyContent: 'center', gap: 8, flexDirection: 'row' },
  title: { fontFamily: FONTS.serifBold, fontSize: 27, textAlign: 'center' },
  glyph: { fontFamily: FONTS.jpSemiBold, textAlign: 'center', paddingBottom: 10 },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  label: { fontFamily: FONTS.sansBold, fontSize: 16 },
  field: { flex: 1, minWidth: 0, minHeight: 50, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12,
    fontFamily: FONTS.sansMedium, fontSize: 17 },
});
