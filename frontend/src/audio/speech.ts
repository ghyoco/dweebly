import { Platform } from 'react-native';
import * as Speech from 'expo-speech';

export interface SpeechResult {
  ok: boolean;
  error?: string;
}

const NOVELTY_VOICES = [
  'eddy',
  'flo',
  'grandma',
  'grandpa',
  'reed',
  'rocko',
  'sandy',
  'shelley',
];

const PREFERRED_VOICES = [
  'kyoko',
  'o-ren',
  'hattori',
  'haruka',
  'otoya',
  'nanami',
  'google 日本語',
];

const AUDIO_BACKOFF_MS = 15_000;

// Retain active utterance at module scope so iOS Safari/WebKit does not GC it mid-speech.
let activeUtterance: SpeechSynthesisUtterance | null = null;
let webAudioEl: HTMLAudioElement | null = null;
// Ignore pending audio fallbacks when the learner switches to the microphone.
let playbackId = 0;
let lastSpeechStopAt = 0;
let cachedNativeVoiceId: string | null | undefined;
let audioBackoffUntil = 0;

function scoreJapaneseVoice(name: string, lang: string, localService?: boolean): number {
  const lowerLang = lang.toLowerCase();
  if (!lowerLang.startsWith('ja')) return -1;
  const lowerName = name.toLowerCase();
  if (NOVELTY_VOICES.some((bad) => lowerName.includes(bad))) return 1;

  let score = lowerLang === 'ja-jp' ? 30 : 20;
  if (
    lowerName.includes('enhanced') ||
    lowerName.includes('premium') ||
    lowerName.includes('natural')
  ) {
    score += 40;
  }
  if (PREFERRED_VOICES.some((good) => lowerName.includes(good))) score += 25;
  if (localService) score += 5;
  return score;
}

function formatSpokenJapanese(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return /[。！？.!?]$/.test(trimmed) ? trimmed : `${trimmed}。`;
}

function defaultLearnerRate(text: string): number {
  return text.length <= 4 ? 0.65 : 0.78;
}

function waitForWebVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const existing = synth.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener('voiceschanged', finish);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', finish);
    setTimeout(finish, 250);
  });
}

async function pickJapaneseWebVoice(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice | null> {
  const voices = await waitForWebVoices(synth);
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const voice of voices) {
    const score = scoreJapaneseVoice(voice.name, voice.lang, voice.localService);
    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }
  return best;
}

async function pickNativeJapaneseVoice(): Promise<string | undefined> {
  if (cachedNativeVoiceId !== undefined) return cachedNativeVoiceId ?? undefined;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    let bestId: string | null = null;
    let bestScore = -1;
    for (const voice of voices) {
      const score = scoreJapaneseVoice(voice.name, voice.language);
      if (score > bestScore) {
        bestScore = score;
        bestId = voice.identifier;
      }
    }
    cachedNativeVoiceId = bestId;
    return bestId ?? undefined;
  } catch (err) {
    console.warn('[speech] getAvailableVoicesAsync failed:', err);
    cachedNativeVoiceId = null;
    return undefined;
  }
}

function awaitSpeechStart(play: (finish: (ok: boolean) => void) => void): Promise<SpeechResult> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'Speech did not start' }), 5000);
    play(ok => {
      clearTimeout(timer);
      resolve({ ok });
    });
  });
}

function playUtterance(synth: SpeechSynthesis, utterance: SpeechSynthesisUtterance, verify: boolean) {
  activeUtterance = utterance;
  const clearRef = () => {
    if (activeUtterance === utterance) activeUtterance = null;
  };
  utterance.onend = clearRef;
  utterance.onerror = clearRef;
  if (verify) return awaitSpeechStart(finish => {
    utterance.onstart = () => finish(true);
    utterance.onerror = () => { clearRef(); finish(false); };
    synth.speak(utterance);
  });
  synth.speak(utterance);
  return { ok: true };
}

async function speakWebSynthesis(spoken: string, rate: number, id: number, verify: boolean): Promise<SpeechResult> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { ok: false, error: 'Speech synthesis unavailable in this browser' };
  }
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
      await new Promise((r) => setTimeout(r, 80));
    }
    if (synth.paused) synth.resume();

    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = 'ja-JP';
    utterance.rate = rate;
    utterance.pitch = 1.0;
    const voice = await pickJapaneseWebVoice(synth);
    if (id !== playbackId) return { ok: false, error: 'Playback cancelled' };
    if (verify && !voice) return { ok: false, error: 'No Japanese voice' };
    if (voice) utterance.voice = voice;

    return await playUtterance(synth, utterance, verify);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Web speech failed';
    console.warn('[speech] web error:', msg);
    return { ok: false, error: msg };
  }
}

async function speakWebAudio(text: string): Promise<SpeechResult> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return { ok: false, error: 'HTMLAudioElement unavailable' };
  }
  if (Date.now() < audioBackoffUntil) {
    return { ok: false, error: 'Neural audio cooling down' };
  }
  try {
    if (!webAudioEl) {
      webAudioEl = new Audio();
      webAudioEl.preload = 'auto';
    }
    webAudioEl.pause();
    webAudioEl.src = `${window.location.origin}/audio?text=${encodeURIComponent(text)}`;
    webAudioEl.currentTime = 0;
    await webAudioEl.play();
    audioBackoffUntil = 0;
    return { ok: true };
  } catch (err) {
    // A tap can immediately start playback after the browser blocks autoplay.
    if (err instanceof Error && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
      return { ok: false, error: err.message };
    }
    audioBackoffUntil = Date.now() + AUDIO_BACKOFF_MS;
    const msg = err instanceof Error ? err.message : 'Neural audio playback failed';
    console.warn('[speech] neural audio failed, falling back:', msg);
    return { ok: false, error: msg };
  }
}

export function stopSpeech(): void {
  playbackId++;
  try {
    const hadActive = activeUtterance !== null || (webAudioEl !== null && !webAudioEl.paused);
    activeUtterance = null;
    if (Platform.OS === 'web') {
      if (webAudioEl) {
        webAudioEl.pause();
        // Release the media source so iOS Safari frees its playback audio session before mic capture.
        webAudioEl.removeAttribute('src');
        webAudioEl.load();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (hadActive) lastSpeechStopAt = Date.now();
      return;
    }
    lastSpeechStopAt = Date.now();
    void Speech.stop();
  } catch (err) {
    console.warn('[speech] stop failed:', err);
  }
}

export async function settleSpeechStop(waitMs = 150): Promise<void> {
  const remaining = waitMs - (Date.now() - lastSpeechStopAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

export async function speakJapanese(text: string, rate?: number, verify = false): Promise<SpeechResult> {
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, error: 'Nothing to speak' };
  const spoken = formatSpokenJapanese(cleaned);
  const resolvedRate = rate ?? defaultLearnerRate(cleaned);
  const id = ++playbackId;

  if (Platform.OS === 'web') {
    const neural = await speakWebAudio(cleaned);
    if (neural.ok || id !== playbackId) return neural;
    return speakWebSynthesis(spoken, resolvedRate, id, verify);
  }

  return speakNative(spoken, resolvedRate, id, verify);
}

async function speakNative(spoken: string, resolvedRate: number, id: number, verify: boolean): Promise<SpeechResult> {
  try {
    await Speech.stop();
    const voice = await pickNativeJapaneseVoice();
    if (id !== playbackId) return { ok: false, error: 'Playback cancelled' };
    if (verify && !voice) return { ok: false, error: 'No Japanese voice' };
    if (verify) return await awaitSpeechStart(finish => Speech.speak(spoken, {
      language: 'ja-JP', rate: resolvedRate, voice,
      onStart: () => finish(true), onError: () => finish(false), onStopped: () => finish(false),
    }));
    Speech.speak(spoken, {
      language: 'ja-JP',
      rate: resolvedRate,
      pitch: 1.0,
      ...(voice ? { voice } : {}),
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Native speech failed';
    console.warn('[speech] native error:', msg);
    return { ok: false, error: msg };
  }
}
