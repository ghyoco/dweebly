import { requireOptionalNativeModule } from 'expo';
import type { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import type { Capture } from './recognition';
import { settleSpeechStop } from './speech';

// Expo Go and builds made before microphone support can still use keyboard dictation.
const mic = requireOptionalNativeModule<typeof ExpoSpeechRecognitionModule>('ExpoSpeechRecognition');

export function setSttAuthToken(_token: string, _syncUrl: string): void {
  // Native builds use on-device ExpoSpeechRecognition rather than web /stt.
}

export function voiceUnavailable() {
  return mic ? '' : 'The in-app mic needs a newer native build of Japun.';
}

export function extractNativeTranscripts(results: readonly { transcript?: string }[]): string[] {
  const seen = new Set<string>();
  for (const item of results) {
    const text = item.transcript?.trim();
    if (text) seen.add(text);
  }
  return Array.from(seen);
}

export async function startRecognition({ signal, stopSignal, ready, onLevel, onInterim, finish }: Capture) {
  if (!mic) return finish([], 'unavailable');
  const permission = await mic.requestPermissionsAsync();
  if (signal.aborted) return;
  if (!permission.granted) return finish([], 'not-allowed');
  if (!mic.isRecognitionAvailable()) return finish([], 'unavailable');
  await settleSpeechStop(150);
  if (signal.aborted) return;

  let latest: string[] = [];
  const subscriptions = [
    mic.addListener('start', ready),
    mic.addListener('volumechange', ({ value }) => {
      onLevel(Math.max(0, Math.min(1, (value + 1) / 9)));
    }),
    mic.addListener('result', ({ isFinal, results }) => {
      const transcripts = extractNativeTranscripts(results);
      if (transcripts.length === 0) return;
      latest = transcripts;
      onInterim(transcripts[0]);
      if (isFinal) finish(transcripts);
    }),
    mic.addListener('nomatch', () => finish(latest, latest.length ? undefined : 'no-match')),
    mic.addListener('error', ({ error }) => {
      if (error === 'no-speech' && latest.length > 0) finish(latest);
      else finish([], error);
    }),
    mic.addListener('end', () => finish(latest, latest.length ? undefined : 'no-speech')),
  ];
  stopSignal.addEventListener('abort', () => mic.stop(), { once: true });
  signal.addEventListener('abort', () => {
    subscriptions.forEach((subscription) => subscription.remove());
    mic.abort();
  }, { once: true });
  mic.start({
    lang: 'ja-JP',
    maxAlternatives: 5,
    interimResults: true,
    continuous: false,
    iosTaskHint: 'confirmation',
    androidIntentOptions: { EXTRA_LANGUAGE_MODEL: 'web_search' },
    volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
  });
}
