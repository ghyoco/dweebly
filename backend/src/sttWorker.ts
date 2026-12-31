// Keep one CPU model per mode warm in the serial worker. Never fetch Moonshine weights on a request.
export const WORKER_SCRIPT = String.raw`
import json, os, re, sys, wave
from functools import lru_cache

import numpy as np

RATE = 16000
KANA_PAD = (3200, 13600)


def warn_fallback(kana, reason):
    name = "Tiny" if kana else "Small"
    print(json.dumps({"warning": f"Moonshine JA {name} unavailable ({reason}). Using Whisper."}), flush=True)


@lru_cache(maxsize=2)
def moonshine(kana):
    try:
        from moonshine_voice import ModelArch, Transcriber
        from moonshine_voice.download import find_model_info
        from moonshine_voice.download_file import get_cache_dir

        arch = ModelArch.TINY_STREAMING if kana else ModelArch.SMALL_STREAMING
        url = find_model_info("ja", arch)["download_url"]
        path = get_cache_dir() / url.removeprefix("https://")
        if path.is_dir():
            options = {"vad_threshold": 0.1} if kana else {}
            return Transcriber(model_path=path, model_arch=arch, options=options)
        warn_fallback(kana, f"missing model directory {path}")
    except Exception as exc:
        warn_fallback(kana, exc)
    return None


@lru_cache(maxsize=1)
def whisper():
    from faster_whisper import WhisperModel

    return WhisperModel(os.environ.get("STT_MODEL", "base"), device="cpu",
                        compute_type="int8", cpu_threads=4,
                        local_files_only=os.environ.get("STT_LOCAL_ONLY", "1") != "0")


def read_pcm(path):
    with wave.open(path, "rb") as w:
        frames = w.getnframes()
        if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (RATE, 1, 2) or frames > RATE * 15:
            raise ValueError("PUBLIC:Audio exceeds 15s duration or format limits")
        return np.frombuffer(w.readframes(frames), dtype="<i2").astype(np.float32) / 32768.0


def trim_kana(pcm):
    # One noise spike used to keep the entire wait before the learner spoke.
    frame = RATE // 100
    if pcm.size >= RATE // 2:
        frames = pcm[:pcm.size // frame * frame].reshape(-1, frame)
        rms = np.sqrt(np.mean(frames * frames, axis=1))
        floor = np.percentile(rms, 20)
        active = rms >= max(0.004, floor * 2.5)
        pairs = np.flatnonzero(active[:-1] & active[1:])
        if pairs.size:
            pcm = pcm[max(0, pairs[0] - 5) * frame:(pairs[-1] + 5) * frame]
    level = np.abs(pcm)
    gain = max(1.0, 0.3 / float(level.max(initial=0.03)))
    edges = np.flatnonzero(level > 0.01 / gain)
    if not edges.size:
        return pcm[:0], gain
    return pcm[edges[0]:edges[-1] + 1], gain


def prepare_audio(pcm, kana):
    if kana:
        pcm, gain = trim_kana(pcm)
    if pcm.size < RATE * 0.02 or np.sqrt(np.mean(pcm * pcm)) < 0.004:
        return None
    # Fixed context for the short-utterance VAD, independent of microphone wait time.
    return np.pad(pcm * gain, KANA_PAD) if kana else pcm


def transcribe_whisper(pcm):
    segments, _ = whisper().transcribe(
        pcm, language="ja", beam_size=3, temperature=0.0, vad_filter=False,
        condition_on_previous_text=False, max_new_tokens=32,
    )
    segments = list(segments)
    if all(s.no_speech_prob > 0.85 for s in segments):
        return ""
    return "".join(s.text for s in segments).strip()


def decode_moonshine(model, pcm):
    lines = model.transcribe_without_streaming(pcm.tolist(), RATE).lines
    text = "".join(line.text for line in lines).strip()
    if not all(line.is_complete for line in lines) or not re.search(r"[ぁ-ヿ一-鿿々0-9０-９]", text):
        return ""
    return "" if re.fullmatch(r"(.+?)[、,。]\s*\1[、,。]?", text) else text


def sustained_kana(text):
    token = text.rstrip("。、,.!?！？")
    token = "".join(chr(ord(c) - 96) if "ァ" <= c <= "ヶ" else c for c in token)
    if len(token) != 2:
        return ""
    for vowels, row in (("あぁ", "あかがさざただなはばぱまやらわ"),
                        ("いぃ", "いきぎしじちぢにひびぴみり"),
                        ("うぅ", "うくぐすずつづぬふぶぷむゆる"),
                        ("えぇ", "えけげせぜてでねへべぺめれ"),
                        ("おぉう", "おこごそぞとどのほぼぽもよろを")):
        if token[0] in row and token[1] in vowels:
            return token[0]
    return ""


def recheck_kana(model, pcm, text):
    # Only retry a sustained syllable. Keep the consonant and release intact.
    sound = pcm[KANA_PAD[0]:-KANA_PAD[1]]
    if not 0.23 * RATE <= sound.size <= 0.45 * RATE:
        return text
    initial = sustained_kana(text)
    if not initial:
        return text
    middle = sound[1600:-800]
    frames = middle[:middle.size // 160 * 160].reshape(-1, 160)
    if np.min(np.mean(frames * frames, axis=1)) < 0.005 ** 2:
        return text
    # Crossfade 20 ms into the last 50 ms to produce a 210 ms alternative.
    fade = np.linspace(0, 1, 320, dtype=np.float32)
    join = sound[2560:2880] * (1 - fade) + sound[-800:-480] * fade
    shorter = np.concatenate((sound[:2560], join, sound[-480:]))
    retry = decode_moonshine(model, np.pad(shorter, KANA_PAD))
    short = retry.rstrip("。、,.!?！？").rstrip("ーっッ")
    return retry if short in (initial, chr(ord(initial) + 96)) else text


def transcribe(pcm, kana, use_whisper=False):
    pcm = prepare_audio(pcm, kana)
    if pcm is None:
        return ""
    if use_whisper:
        return transcribe_whisper(pcm)
    model = moonshine(kana)
    if model is None:
        return transcribe_whisper(pcm)
    try:
        text = decode_moonshine(model, pcm)
        if kana:
            return recheck_kana(model, pcm, text)
    except Exception as exc:
        warn_fallback(kana, exc)
        return transcribe_whisper(pcm)

    return text or transcribe_whisper(pcm)


def run():
    print(json.dumps({"ready": True}), flush=True)
    for raw in sys.stdin:
        try:
            req = json.loads(raw)
            mode = req.get("mode")
            text = transcribe(read_pcm(req["path"]), mode in ("kana", "kana-whisper"), mode == "kana-whisper")
            out = {"text": text, "alternatives": [text] if text else [], "noSpeech": not text}
        except Exception as exc:
            msg = str(exc)
            out = {"error": msg[7:], "public": True} if msg.startswith("PUBLIC:") else {"error": msg}
        print(json.dumps(out, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    run()
`;
