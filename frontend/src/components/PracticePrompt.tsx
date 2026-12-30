import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ArrowRight, Volume2 } from 'lucide-react-native';
import { speakJapanese, stopSpeech } from '../audio/speech';
import type { LearningItem } from '../engine';
import { isKana, listeningChoices, practiceHint } from '../engine/practice';
import { useApp } from '../state/AppContext';
import { FONTS } from '../theme/tokens';
import { KanaCue } from './KanaCue';
import { ShinkaiPressable as Button } from './ShinkaiPressable';

type PromptProps = { item: LearningItem; submit: (answer: string) => void };

export function Listen({ item }: { item: LearningItem }) {
  const { palette: p } = useApp();
  const [failed, setFailed] = useState(false);
  return (
    <Button style={s.link} onPress={async () => setFailed(!(await speakJapanese(item.reading)).ok)}>
      <Volume2 size={18} color={p.primary} />
      <Text style={[s.label, { color: p.primary }]}>{failed ? 'Retry audio' : 'Listen'}</Text>
    </Button>
  );
}

function IntroductionRow({ item }: { item: LearningItem }) {
  const { palette: p } = useApp();
  return (
    <View style={[s.lesson, { borderColor: p.border }]}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text lang="ja" style={[s.glyph, { color: p.ink }]}>{item.surface}</Text>
        <Text style={[s.label, { color: p.primary }]}>{item.romaji}</Text>
        <Listen item={item} />
      </View>
      <View style={s.row}>
        {isKana(item) && <KanaCue glyph={item.surface} size={34} color={p.primary} />}
        <Text style={[s.copy, { flex: 1, color: p.ink }]}>{practiceHint(item)}</Text>
      </View>
      {!!item.exampleJp && <Text style={[s.copy, { color: p.inkMuted }]}>{item.exampleJp} · {item.exampleEn}</Text>}
    </View>
  );
}

export function Introduction({ items, proceed }: { items: LearningItem[]; proceed: () => void }) {
  const { palette: p } = useApp();
  return (
    <>
      <Text style={[s.label, { color: p.ink }]}>Study the sounds before you start</Text>
      {items.map(item => <IntroductionRow key={item.id} item={item} />)}
      <Button style={[s.cta, { backgroundColor: p.primary }]} onPress={proceed}>
        <Text style={[s.label, { color: p.primaryInk }]}>Start quiz</Text>
        <ArrowRight size={18} color={p.primaryInk} />
      </Button>
    </>
  );
}

function Reveal({ submit }: Pick<PromptProps, 'submit'>) {
  const { palette: p } = useApp();
  return (
    <Button style={s.link} onPress={() => submit('')}>
      <Text style={[s.label, { color: p.primary }]}>Show answer</Text>
    </Button>
  );
}

function usePlayback(item: LearningItem, startedRef: React.RefObject<number>) {
  const [status, setStatus] = useState<'loading' | 'playing' | 'failed'>('loading');
  const token = useRef(0);
  const play = useCallback(async () => {
    const id = ++token.current;
    setStatus('loading');
    const timer = setTimeout(() => {
      if (id !== token.current) return;
      token.current++;
      stopSpeech();
      setStatus('failed');
    }, 9000);
    const speech = await speakJapanese(item.reading, undefined, true);
    clearTimeout(timer);
    if (token.current !== id) return;
    if (speech.ok && !startedRef.current) startedRef.current = Date.now();
    setStatus(speech.ok ? 'playing' : 'failed');
  }, [item, startedRef]);
  useFocusEffect(useCallback(() => {
    void play();
    return () => { token.current++; stopSpeech(); };
  }, [play]));
  return { play, status };
}

type ListeningProps = PromptProps & {
  skip: () => void; peers: LearningItem[]; items: LearningItem[]; startedRef: React.RefObject<number>;
};

export function ListeningPrompt({ item, submit, skip, peers, items, startedRef }: ListeningProps) {
  const { palette: p, cardStates } = useApp();
  const [choices] = useState(() => listeningChoices(item, items, peers, cardStates));
  const { play, status } = usePlayback(item, startedRef);
  const caption = status === 'loading' ? 'Loading audio…' : status === 'failed' ? 'Retry audio' : 'Replay audio';
  return (
    <>
      <Text style={[s.label, { color: p.ink }]}>Choose what you hear</Text>
      <Button onPress={play} disabled={status === 'loading'} style={[s.cta, { backgroundColor: p.primarySoft }]}>
        <Volume2 color={p.primary} size={24} />
        <Text style={[s.label, { color: p.primary }]}>{caption}</Text>
      </Button>
      {status === 'failed' && <Text accessibilityRole="alert" style={[s.copy, { color: p.ink }]}>
        Japanese audio is unavailable. Retry or leave listening for later.
      </Text>}
      {status === 'playing' && <View style={[s.row, { flexWrap: 'wrap' }]}>
        {choices.map(option => <Button key={option.id} onPress={() => submit(option.id)}
          style={[s.option, { backgroundColor: p.bg, borderColor: p.border }]}>
          <Text lang="ja" style={[s.glyph, { color: p.ink, fontSize: option.surface.length > 2 ? 22 : 35 }]}>{option.surface}</Text>
        </Button>)}
      </View>}
      {status === 'playing' && <Reveal submit={submit} />}
      <Button style={s.link} onPress={skip}>
        <Text style={[s.label, { color: p.primary }]}>Skip listening for now</Text>
      </Button>
    </>
  );
}

const row = { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 } as const;
const s = StyleSheet.create({
  row,
  lesson: { gap: 6, borderTopWidth: 1, paddingTop: 6 },
  link: { ...row, flexShrink: 1, minHeight: 44, paddingHorizontal: 3 },
  cta: { ...row, minHeight: 50, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 8 },
  glyph: { fontFamily: FONTS.jpSemiBold, fontSize: 38, textAlign: 'center' },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: FONTS.sansBold, fontSize: 16, textAlign: 'center', flexShrink: 1 },
  option: { flexBasis: '45%', flexGrow: 1, minHeight: 82, borderRadius: 16, borderWidth: 1, justifyContent: 'center' },
});
