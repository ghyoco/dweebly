import { computeRms, encodePcmWav16k, normalizeLevel } from './wavEncode';

export type VoiceMode = 'kana' | 'word';

export interface Capture {
  signal: AbortSignal;
  stopSignal: AbortSignal;
  mode: VoiceMode;
  useWhisper?: boolean;
  ready: () => void;
  onLevel: (level: number) => void;
  onInterim: (text: string) => void;
  onProcessing: () => void;
  finish: (transcripts?: string[], error?: string) => void;
}

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: () => void;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onnomatch: () => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

type VoiceWindow = Window & {
  SpeechRecognition?: new () => Recognizer;
  webkitSpeechRecognition?: new () => Recognizer;
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

const SPEECH_RMS = 0.015;
const MIN_KANA_RMS = 0.005;
const SILENT_PEAK_RMS = 0.003;
const SILENCE_HOLD_MS = { kana: 300, word: 850 };
const PRE_SPEECH_TIMEOUT_MS = 8000;
const MAX_CAPTURE_MS = 9000;
const STT_RECHECK_MS = 30_000;
const STT_OK_TTL_MS = 5 * 60_000;

let sttProbe: { available: boolean; checkedAt: number } | null = null;
let sttProbeInFlight: Promise<boolean> | null = null;
let sttAuthToken = '';

function resolveSameOriginToken(token: string, syncUrl: string): string {
  const trimmed = token.trim();
  if (!trimmed || typeof window === 'undefined') return '';
  const base = syncUrl.trim();
  if (!base) return trimmed;
  try {
    return new URL(base).origin === window.location.origin ? trimmed : '';
  } catch {
    return '';
  }
}

function sttHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (sttAuthToken) headers.Authorization = `Bearer ${sttAuthToken}`;
  return headers;
}

export function setSttAuthToken(token: string, syncUrl: string): void {
  const next = resolveSameOriginToken(token, syncUrl);
  if (next === sttAuthToken) return;
  sttAuthToken = next;
  sttProbe = null;
  sttProbeInFlight = null;
  if (typeof window !== 'undefined' && window.isSecureContext) {
    void checkServerStt();
  }
}

function browserVoice() {
  if (typeof window === 'undefined' || !window.isSecureContext) return;
  const browser = window as VoiceWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

function audioContextCtor() {
  if (typeof window === 'undefined' || !window.isSecureContext) return;
  const browser = window as VoiceWindow;
  return browser.AudioContext ?? browser.webkitAudioContext;
}

function canRecordAudio(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    Boolean(audioContextCtor())
  );
}

async function checkServerStt(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  if (sttProbe) {
    const ttl = sttProbe.available ? STT_OK_TTL_MS : STT_RECHECK_MS;
    if (Date.now() - sttProbe.checkedAt < ttl) return sttProbe.available;
  }
  const tokenSnapshot = sttAuthToken;
  sttProbeInFlight ??= fetch(`${window.location.origin}/stt/status`, {
    headers: sttHeaders(),
  })
    .then((res) => (res.ok ? (res.json() as Promise<{ available?: boolean }>) : { available: false }))
    .then((data) => {
      const available = Boolean(data.available);
      if (sttAuthToken === tokenSnapshot) {
        sttProbe = { available, checkedAt: Date.now() };
      }
      return available;
    })
    .catch((err) => {
      console.warn('[recognition] STT status probe failed:', err);
      if (sttAuthToken === tokenSnapshot) {
        sttProbe = { available: false, checkedAt: Date.now() };
      }
      return false;
    })
    .finally(() => {
      sttProbeInFlight = null;
    });
  return sttProbeInFlight;
}

if (typeof window !== 'undefined' && window.isSecureContext) {
  void checkServerStt();
}

export function voiceUnavailable() {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'The in-app mic needs HTTPS or localhost.';
  }
  if (browserVoice()) return '';
  if (canRecordAudio() && sttProbe?.available !== false) return '';
  return 'This browser doesn’t support the in-app mic.';
}

export function extractWebTranscripts(results: ArrayLike<{ isFinal?: boolean; length: number; [k: number]: { transcript?: string } }>): {
  transcripts: string[];
  isFinal: boolean;
} {
  const seen = new Set<string>();
  let isFinal = false;
  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    if (item.isFinal) isFinal = true;
    for (let j = 0; j < item.length; j++) {
      const text = item[j]?.transcript?.trim();
      if (text) seen.add(text);
    }
  }
  return { transcripts: Array.from(seen), isFinal };
}

export function createVadTracker(startedAt: number, mode: VoiceMode = 'word') {
  let speechStarted = false;
  let lastLoudAt = 0;
  let loudFrames = 0;
  let peakRms = 0;
  let noiseFloor: number | undefined;

  return {
    update(rms: number, now: number): 'continue' | 'done' {
      peakRms = Math.max(peakRms, rms);
      // Learn the room level before speech, then keep a soft vowel from raising its own threshold.
      noiseFloor ??= Math.min(rms, SPEECH_RMS / 2);
      const threshold = mode === 'kana' ? Math.min(SPEECH_RMS, Math.max(MIN_KANA_RMS, noiseFloor * 2)) : SPEECH_RMS;
      if (rms >= threshold) {
        loudFrames++;
        lastLoudAt = now;
        if (loudFrames >= 2) speechStarted = true;
      } else {
        loudFrames = 0;
        if (!speechStarted) noiseFloor += (rms - noiseFloor) * 0.2;
      }
      const elapsed = now - startedAt;
      const finished = speechStarted && now - lastLoudAt >= SILENCE_HOLD_MS[mode];
      const timedOut = (!speechStarted && elapsed >= PRE_SPEECH_TIMEOUT_MS) || elapsed >= MAX_CAPTURE_MS;
      return finished || timedOut ? 'done' : 'continue';
    },
    isSilent: () => peakRms < SILENT_PEAK_RMS,
  };
}

function mapMediaError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'not-allowed';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'NotReadableError') return 'audio-capture';
  return 'unavailable';
}

function startBrowserSpeech({ signal, stopSignal, ready, onInterim, finish }: Capture) {
  const Voice = browserVoice();
  if (!Voice) return finish([], 'unavailable');
  const mic = new Voice();
  let latest: string[] = [];
  mic.lang = 'ja-JP';
  mic.continuous = false;
  mic.interimResults = true;
  mic.maxAlternatives = 5;
  mic.onstart = ready;
  mic.onresult = ({ results }) => {
    const { transcripts, isFinal } = extractWebTranscripts(results);
    if (transcripts.length === 0) return;
    latest = transcripts;
    onInterim(transcripts[0]);
    if (isFinal) finish(transcripts);
  };
  mic.onnomatch = () => finish(latest, latest.length ? undefined : 'no-match');
  mic.onerror = ({ error }) => (error === 'no-speech' && latest.length > 0 ? finish(latest) : finish([], error));
  mic.onend = () => finish(latest, latest.length ? undefined : 'no-speech');
  stopSignal.addEventListener('abort', () => {
    try { mic.stop(); } catch { finish(latest, latest.length ? undefined : 'no-speech'); }
  }, { once: true });
  signal.addEventListener('abort', () => {
    try { mic.abort(); } catch { /* already stopped */ }
  }, { once: true });
  mic.start();
}

function mapSttHttpFailure(status: number): string {
  if (status === 401 || status === 403) {
    sttProbe = { available: false, checkedAt: Date.now() };
    return 'auth';
  }
  if (status === 429) return 'rate-limited';
  if (status === 503) {
    sttProbe = { available: false, checkedAt: Date.now() };
    return 'busy';
  }
  return 'network';
}

async function submitRecordedWav(chunks: readonly Float32Array[], sampleRate: number, capture: Capture) {
  capture.onProcessing();
  try {
    const wav = encodePcmWav16k(chunks, sampleRate);
    const body = new Blob([wav as unknown as BlobPart], { type: 'audio/wav' });
    const mode = capture.mode === 'kana' && capture.useWhisper ? 'kana-whisper' : capture.mode;
    const res = await fetch(`${window.location.origin}/stt?mode=${mode}`, {
      method: 'POST',
      headers: sttHeaders({ 'Content-Type': 'audio/wav' }),
      body,
      signal: capture.signal,
    });
    if (capture.signal.aborted) return;
    if (!res.ok) {
      capture.finish([], mapSttHttpFailure(res.status));
      return;
    }
    const data = (await res.json()) as { text?: string; alternatives?: string[]; noSpeech?: boolean };
    if (capture.signal.aborted) return;
    const alts = Array.isArray(data.alternatives) ? data.alternatives.filter(Boolean) : [];
    if (alts.length === 0 && data.text?.trim()) alts.push(data.text.trim());
    if (alts.length > 0 && !data.noSpeech) capture.finish(alts);
    else capture.finish([], 'no-speech');
  } catch (err) {
    if (!capture.signal.aborted) {
      console.warn('[recognition] STT upload failed:', err);
      capture.finish([], 'network');
    }
  }
}

async function startServerRecording(capture: Capture): Promise<void> {
  const Ctor = audioContextCtor();
  if (!Ctor) return capture.finish([], 'unavailable');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch (err) {
    return capture.finish([], mapMediaError(err));
  }
  if (capture.signal.aborted) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  const ctx = new Ctor();
  if (ctx.state === 'suspended') await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  // shortcut: ScriptProcessorNode avoids AudioWorklet CSP/Blob issues on iOS Safari; migrate when AudioWorklet bundling stabilizes.
  const kanaFrame = ctx.sampleRate <= 24000 ? 512 : 1024;
  const processor = ctx.createScriptProcessor(capture.mode === 'kana' ? kanaFrame : 2048, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  const chunks: Float32Array[] = [];
  const vad = createVadTracker(Date.now(), capture.mode);
  let stopped = false;

  const release = () => {
    processor.onaudioprocess = null;
    try { source.disconnect(); processor.disconnect(); mute.disconnect(); } catch { /* ignore */ }
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  };
  const submit = () => {
    if (stopped) return;
    stopped = true;
    release();
    if (capture.signal.aborted) return;
    if (vad.isSilent()) return capture.finish([], 'silent-mic');
    void submitRecordedWav(chunks, ctx.sampleRate, capture);
  };
  processor.onaudioprocess = (event) => {
    if (stopped || capture.signal.aborted) return;
    const frame = new Float32Array(event.inputBuffer.getChannelData(0));
    chunks.push(frame);
    const rms = computeRms(frame);
    capture.onLevel(normalizeLevel(rms));
    if (vad.update(rms, Date.now()) === 'done') submit();
  };
  source.connect(processor);
  processor.connect(mute);
  mute.connect(ctx.destination);
  capture.stopSignal.addEventListener('abort', submit, { once: true });
  capture.signal.addEventListener('abort', () => { stopped = true; release(); }, { once: true });
  capture.ready();
}

export async function startRecognition(capture: Capture) {
  if (canRecordAudio() && (await checkServerStt())) {
    if (capture.signal.aborted) return;
    return startServerRecording(capture);
  }
  if (capture.signal.aborted) return;
  if (capture.useWhisper) return capture.finish([], 'network');
  return startBrowserSpeech(capture);
}
