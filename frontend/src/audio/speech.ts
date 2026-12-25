import { Platform } from 'react-native';
import * as Speech from 'expo-speech';

export interface SpeechResult {
  ok: boolean;
  error?: string;
}

function pickJapaneseWebVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase() === 'ja-jp') ??
    voices.find((v) => v.lang.toLowerCase().startsWith('ja')) ??
    null
  );
}

export function stopSpeech(): void {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }
    void Speech.stop();
  } catch (err) {
    console.warn('[speech] stop failed:', err);
  }
}

export async function speakJapanese(text: string, rate = 0.92): Promise<SpeechResult> {
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, error: 'Nothing to speak' };

  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return { ok: false, error: 'Speech synthesis unavailable in this browser' };
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = 'ja-JP';
      utterance.rate = rate;
      const voice = pickJapaneseWebVoice();
      if (voice) utterance.voice = voice;
      window.speechSynthesis.speak(utterance);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Web speech failed';
      console.warn('[speech] web error:', msg);
      return { ok: false, error: msg };
    }
  }

  try {
    await Speech.stop();
    Speech.speak(cleaned, { language: 'ja-JP', rate, pitch: 1.0 });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Native speech failed';
    console.warn('[speech] native error:', msg);
    return { ok: false, error: msg };
  }
}
