export interface FuriganaSegment {
  text: string;
  reading?: string;
}

export interface SentenceFurigana {
  before: FuriganaSegment[];
  answer: FuriganaSegment[];
  after: FuriganaSegment[];
}

interface TextRun {
  text: string;
  isKanji: boolean;
}

interface AlignedResult {
  cost: number;
  segments: FuriganaSegment[];
}

const KANJI_CHAR = /[\u4e00-\u9fff\u3400-\u4dbf\u3005]/;
const KATAKANA_LETTER = /[\u30a1-\u30f6]/g;
const SMALL_YOON = /[ゃゅょぁぃぅぇぉ]/g;
const INVALID_READING_START = /^[んっゃゅょぁぃぅぇぉー]/;
const TARGET_KANA_PER_KANJI = 1.9;

function toHiragana(text: string): string {
  return text.replace(KATAKANA_LETTER, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function tokenizeRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  for (const ch of text) {
    const isKanji = KANJI_CHAR.test(ch);
    const prev = runs[runs.length - 1];
    if (prev && prev.isKanji === isKanji) prev.text += ch;
    else runs.push({ text: ch, isKanji });
  }
  return runs;
}

function scoreKanjiRun(kanjiLen: number, hiraSlice: string): number {
  const smallCount = hiraSlice.match(SMALL_YOON)?.length ?? 0;
  const effectiveLen = hiraSlice.length - 0.5 * smallCount;
  const ratioCost = (effectiveLen / kanjiLen - TARGET_KANA_PER_KANJI) ** 2;
  const shortCost = hiraSlice.length < kanjiLen ? 100 * (kanjiLen - hiraSlice.length) : 0;
  const startCost = INVALID_READING_START.test(hiraSlice) ? 50 : 0;
  return ratioCost + shortCost + startCost;
}

function alignKanjiToken(
  tokens: readonly TextRun[],
  reading: string,
  normReading: string,
  ti: number,
  ri: number,
  solve: (nextTi: number, nextRi: number) => AlignedResult | null,
): AlignedResult | null {
  const tok = tokens[ti];
  const kanjiLen = [...tok.text].length;
  if (ti === tokens.length - 1) {
    if (ri >= normReading.length) return null;
    const slice = reading.slice(ri);
    return { cost: scoreKanjiRun(kanjiLen, toHiragana(slice)), segments: [{ text: tok.text, reading: slice }] };
  }
  const nextAnchor = toHiragana(tokens[ti + 1].text);
  let best: AlignedResult | null = null;
  let idx = normReading.indexOf(nextAnchor, ri + 1);
  while (idx !== -1) {
    const rest = solve(ti + 1, idx);
    if (rest) {
      const slice = reading.slice(ri, idx);
      const cost = scoreKanjiRun(kanjiLen, toHiragana(slice)) + rest.cost;
      if (!best || cost < best.cost) {
        best = { cost, segments: [{ text: tok.text, reading: slice }, ...rest.segments] };
      }
    }
    idx = normReading.indexOf(nextAnchor, idx + 1);
  }
  return best;
}

function alignRuns(surface: string, reading: string): AlignedResult | null {
  if (!surface) return reading ? null : { cost: 0, segments: [] };
  const tokens = tokenizeRuns(surface);
  const normReading = toHiragana(reading);
  const stride = normReading.length + 1;
  const memo = new Map<number, AlignedResult | null>();

  const solve = (ti: number, ri: number): AlignedResult | null => {
    const key = ti * stride + ri;
    if (memo.has(key)) return memo.get(key) ?? null;
    let res: AlignedResult | null = null;
    if (ti === tokens.length) {
      res = ri === normReading.length ? { cost: 0, segments: [] } : null;
    } else if (!tokens[ti].isKanji) {
      const anchor = toHiragana(tokens[ti].text);
      if (normReading.startsWith(anchor, ri)) {
        const rest = solve(ti + 1, ri + anchor.length);
        if (rest) res = { cost: rest.cost, segments: [{ text: tokens[ti].text }, ...rest.segments] };
      }
    } else {
      res = alignKanjiToken(tokens, reading, normReading, ti, ri, solve);
    }
    memo.set(key, res);
    return res;
  };

  return solve(0, 0);
}

export function buildWordFurigana(surface: string, reading: string): FuriganaSegment[] {
  if (!surface) return [];
  if (!KANJI_CHAR.test(surface) || !reading) return [{ text: surface }];
  const aligned = alignRuns(surface, reading);
  return aligned ? aligned.segments : [{ text: surface, reading }];
}

function findAllIndices(haystack: string, needle: string): number[] {
  if (!needle) return [];
  const indices: number[] = [];
  let pos = haystack.indexOf(needle);
  while (pos !== -1) {
    indices.push(pos);
    pos = haystack.indexOf(needle, pos + 1);
  }
  return indices;
}

function findBestAlignedSplit(
  exampleJp: string,
  exampleReading: string,
  targetSurface: string,
  targetReading: string,
  surfaceIndices: readonly number[],
  readingIndices: readonly number[],
): SentenceFurigana | null {
  let best: { cost: number; result: SentenceFurigana } | null = null;
  for (const sIdx of surfaceIndices) {
    const beforeJp = exampleJp.slice(0, sIdx);
    const afterJp = exampleJp.slice(sIdx + targetSurface.length);
    for (const rIdx of readingIndices) {
      const before = alignRuns(beforeJp, exampleReading.slice(0, rIdx));
      if (!before) continue;
      const after = alignRuns(afterJp, exampleReading.slice(rIdx + targetReading.length));
      if (!after) continue;
      const cost = before.cost + after.cost;
      if (!best || cost < best.cost) {
        best = {
          cost,
          result: {
            before: before.segments,
            answer: buildWordFurigana(targetSurface, targetReading),
            after: after.segments,
          },
        };
      }
    }
  }
  return best?.result ?? null;
}

function fallbackSplitSentence(
  exampleJp: string,
  exampleReading: string,
  targetSurface: string,
  targetReading: string,
  sIdx: number,
  readingIndices: readonly number[],
): SentenceFurigana {
  const beforeJp = exampleJp.slice(0, sIdx);
  const afterJp = exampleJp.slice(sIdx + targetSurface.length);
  const answer = buildWordFurigana(targetSurface, targetReading);
  if (readingIndices.length > 0 && exampleJp.length > 0) {
    const targetRatio = sIdx / exampleJp.length;
    const bestR = readingIndices.reduce((a, b) =>
      Math.abs(b / exampleReading.length - targetRatio) < Math.abs(a / exampleReading.length - targetRatio) ? b : a,
    );
    return {
      before: buildWordFurigana(beforeJp, exampleReading.slice(0, bestR)),
      answer,
      after: buildWordFurigana(afterJp, exampleReading.slice(bestR + targetReading.length)),
    };
  }
  return {
    before: beforeJp ? [{ text: beforeJp }] : [],
    answer,
    after: afterJp ? [{ text: afterJp }] : [],
  };
}

export function buildSentenceFurigana(
  exampleJp: string,
  exampleReading: string,
  targetSurface: string,
  targetReading: string,
): SentenceFurigana {
  const surfaceIndices = findAllIndices(exampleJp, targetSurface);
  if (surfaceIndices.length === 0) {
    return {
      before: buildWordFurigana(exampleJp, exampleReading),
      answer: buildWordFurigana(targetSurface, targetReading),
      after: [],
    };
  }
  const readingIndices = findAllIndices(toHiragana(exampleReading), toHiragana(targetReading));
  const aligned = findBestAlignedSplit(
    exampleJp,
    exampleReading,
    targetSurface,
    targetReading,
    surfaceIndices,
    readingIndices,
  );
  if (aligned) return aligned;
  return fallbackSplitSentence(exampleJp, exampleReading, targetSurface, targetReading, surfaceIndices[0], readingIndices);
}
