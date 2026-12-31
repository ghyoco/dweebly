import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WORKER_SCRIPT } from '../src/sttWorker.ts';

const venv = fileURLToPath(new URL('../.venv/bin/python', import.meta.url));
const python = existsSync(venv) ? venv : 'python3';

// Exercise the actual worker without downloading weights or sending audio to a TTS provider.
function checkWorker(test: string) {
  const setup = `
from types import SimpleNamespace
from unittest.mock import Mock

audio = np.full(1600, 0.03, dtype=np.float32)
engine = Mock()
decode = engine.transcribe_without_streaming
load_moonshine = moonshine
moonshine = Mock(return_value=engine)
transcribe_whisper = Mock(return_value="学校")

def output(text, complete=True):
    decode.return_value.lines = [SimpleNamespace(text=text, is_complete=complete)]
`;
  execFileSync(python, ['-c', `__name__ = "test"\n${WORKER_SCRIPT}\n${setup}\n${test}`], { stdio: 'pipe' });
}

it('caches Tiny with sensitive VAD for kana and Small with default VAD for words', () => {
  checkWorker(`
from pathlib import Path
from unittest.mock import call

arch = SimpleNamespace(TINY_STREAMING=2, SMALL_STREAMING=4)
create = Mock()
sys.modules["moonshine_voice"] = SimpleNamespace(ModelArch=arch, Transcriber=create)
sys.modules["moonshine_voice.download_file"] = SimpleNamespace(get_cache_dir=Path.cwd)
catalog = Mock(return_value={"download_url": "https://."})
sys.modules["moonshine_voice.download"] = SimpleNamespace(find_model_info=catalog)
for kana in (True, False, True):
    load_moonshine(kana)
assert catalog.call_args_list == [call("ja", 2), call("ja", 4)]
assert create.call_args_list == [
    call(model_path=Path.cwd(), model_arch=2, options={"vad_threshold": 0.1}),
    call(model_path=Path.cwd(), model_arch=4, options={}),
]
`);
});

it('isolates quiet kana after a long wait, pads in memory and skips Whisper', () => {
  checkWorker(`
assert transcribe(np.zeros(16000), True) == ""
assert transcribe(np.full(1600, 0.002), True) == ""
assert transcribe(np.array([0.2]), True) == ""
moonshine.assert_not_called()
audio[:320] = 0.005
for text in ["て", "湯"]:
    output(text)
    assert transcribe(np.pad(audio, (100000, 4000)), True) == text
    moonshine.assert_called_with(True)
    pcm, rate = decode.call_args.args
    assert rate == 16000
    np.testing.assert_allclose(pcm, np.pad(audio * 10, (3200, 13600)))
output("You")
assert transcribe(audio, True) == ""
decode.return_value.lines = []
assert transcribe(audio, True) == ""
transcribe_whisper.assert_not_called()
`);
});

it('uses Small alone on valid words and retries failed or uncertain word decoding', () => {
  checkWorker(`
for text in ["学校", "ときどき", "いろいろ"]:
    output(text)
    assert transcribe(audio, False) == text
    moonshine.assert_called_with(False)
transcribe_whisper.assert_not_called()
for text, complete in [("", True), ("学校、学校", True), ("学", False), ("...", True)]:
    output(text, complete)
    assert transcribe(audio, False) == "学校"
assert transcribe_whisper.call_count == 4
`);
});

it('rechecks a continuous vowel only when both decodes agree on the kana', () => {
  checkWorker(`
held = np.full(4800, 0.04, dtype=np.float32)
def line(text):
    return SimpleNamespace(lines=[SimpleNamespace(text=text, is_complete=True)])

for first, second, expected in [("ゆう", "ユ", "ユ"), ("こウ", "こっ", "こっ"),
                                ("てえ", "で", "てえ"), ("かあ", "かい", "かあ")]:
    decode.side_effect = [line(first), line(second)]
    assert transcribe(held, True) == expected
    assert len(decode.call_args.args[0]) == 3360 + sum(KANA_PAD)
for text in ["あい", "ゆ", "で", "湯", "ようか", "きゃ"]:
    decode.side_effect = [line(text)]
    assert transcribe(held, True) == text
held[2200:2800] = 0
decode.side_effect = [line("ゆう")]
assert transcribe(held, True) == "ゆう"
transcribe_whisper.assert_not_called()
`);
});

it('removes stray peaks before speech and gates silent Whisper retries', () => {
  checkWorker(`
clip = np.pad(audio, (16000, 5000))
clip[100] = 0.9
clip[-2] = 0.9
np.testing.assert_allclose(prepare_audio(clip, True), prepare_audio(audio, True))
assert transcribe(np.zeros(8000), True, True) == ""
transcribe_whisper.assert_not_called()
transcribe_whisper.return_value = "み"
assert transcribe(clip, True, True) == "み"
transcribe_whisper.assert_called_once()
moonshine.assert_not_called()
`);
});

it('retains Whisper when either Moonshine model fails or is missing', () => {
  checkWorker(`
decode.side_effect = RuntimeError("model failed")
for kana in (True, False):
    assert transcribe(audio, kana) == "学校"
moonshine.return_value = None
for kana in (True, False):
    assert transcribe(audio, kana) == "学校"
assert transcribe_whisper.call_count == 4
`);
});
