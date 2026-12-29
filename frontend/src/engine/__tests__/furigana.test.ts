import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DatasetBundle } from '../../storage/types';
import { buildSentenceFurigana, buildWordFurigana, type FuriganaSegment } from '../index';

const KANJI_CHAR = /[\u4e00-\u9fff\u3400-\u4dbf\u3005]/;
const toHira = (text: string) =>
  text.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
const joinText = (segs: readonly FuriganaSegment[]) => segs.map((s) => s.text).join('');
const joinReading = (segs: readonly FuriganaSegment[]) => segs.map((s) => s.reading ?? s.text).join('');
const formatSegments = (segs: readonly FuriganaSegment[]) =>
  segs.map((s) => (s.reading ? `${s.text}(${s.reading})` : s.text)).join('');

const datasetPath = new URL('../../../assets/data/japun-web.json', import.meta.url);
const dataset = JSON.parse(readFileSync(datasetPath, 'utf8')) as DatasetBundle;

function assertValidSegments(segs: readonly FuriganaSegment[], label: string): void {
  for (const seg of segs) {
    assert.ok(seg.text.length > 0, `${label}: empty segment text`);
    if (KANJI_CHAR.test(seg.text)) {
      assert.ok(seg.reading && seg.reading.length > 0, `${label}: missing reading on ${seg.text}`);
    } else {
      assert.equal(seg.reading, undefined, `${label}: unexpected reading on non-kanji ${seg.text}`);
    }
  }
}

describe('buildWordFurigana', () => {
  it('aligns okurigana, prefixes, suffixes, interleaved kanji, and pure kana', () => {
    assert.deepEqual(buildWordFurigana('食べる', 'たべる'), [
      { text: '食', reading: 'た' },
      { text: 'べる' },
    ]);
    assert.deepEqual(buildWordFurigana('お父さん', 'おとうさん'), [
      { text: 'お' },
      { text: '父', reading: 'とう' },
      { text: 'さん' },
    ]);
    assert.deepEqual(buildWordFurigana('食べ物', 'たべもの'), [
      { text: '食', reading: 'た' },
      { text: 'べ' },
      { text: '物', reading: 'もの' },
    ]);
    assert.deepEqual(buildWordFurigana('引っ越し', 'ひっこし'), [
      { text: '引', reading: 'ひ' },
      { text: 'っ' },
      { text: '越', reading: 'こ' },
      { text: 'し' },
    ]);
    assert.deepEqual(buildWordFurigana('間に合う', 'まにあう'), [
      { text: '間', reading: 'ま' },
      { text: 'に' },
      { text: '合', reading: 'あ' },
      { text: 'う' },
    ]);
    assert.deepEqual(buildWordFurigana('日々', 'ひび'), [{ text: '日々', reading: 'ひび' }]);
    assert.deepEqual(buildWordFurigana('かすか', 'かすか'), [{ text: 'かすか' }]);
    assert.deepEqual(buildWordFurigana('テスト', 'てすと'), [{ text: 'テスト' }]);
  });

  it('handles katakana/hiragana equivalence, empty inputs, and irregular fallbacks', () => {
    assert.deepEqual(buildWordFurigana('バス停', 'バスてい'), [
      { text: 'バス' },
      { text: '停', reading: 'てい' },
    ]);
    assert.deepEqual(buildWordFurigana('コーヒーを飲む', 'こーひーをのむ'), [
      { text: 'コーヒーを' },
      { text: '飲', reading: 'の' },
      { text: 'む' },
    ]);
    assert.deepEqual(buildWordFurigana('', ''), []);
    assert.deepEqual(buildWordFurigana('学校', ''), [{ text: '学校' }]);
    assert.deepEqual(buildWordFurigana('12月', 'じゅうにがつ'), [
      { text: '12月', reading: 'じゅうにがつ' },
    ]);
  });

  it('accurately aligns every word and example sentence in japun-web.json', () => {
    for (const item of dataset.items) {
      const wordSegs = buildWordFurigana(item.surface, item.reading);
      assertValidSegments(wordSegs, `${item.id} surface`);
      assert.equal(joinText(wordSegs), item.surface, item.id);
      assert.equal(toHira(joinReading(wordSegs)), toHira(item.reading), item.id);

      if (item.exampleJp && item.exampleReading) {
        const exSegs = buildWordFurigana(item.exampleJp, item.exampleReading);
        assertValidSegments(exSegs, `${item.id} example`);
        assert.equal(joinText(exSegs), item.exampleJp, `${item.id} example text`);
        assert.equal(toHira(joinReading(exSegs)), toHira(item.exampleReading), `${item.id} example reading`);
      }
    }
  });

  it('disambiguates tricky repeated particles and yoon readings in bundled examples', () => {
    const cases: readonly [string, string][] = [
      ['n5-004', '四月(しがつ)は春(はる)です。'],
      ['n5-032', '母(はは)は料理(りょうり)が上手(じょうず)です。'],
      ['n5-066', '建物(たてもの)の後(うし)ろに公園(こうえん)があります。'],
      ['n5-129', '今日(きょう)は母(はは)と旅行(りょこう)に行(い)きます。'],
      ['n4-021', '世界中(せかいじゅう)の人(ひと)と話(はな)したいです。'],
      ['n4-041', '日曜日(にちようび)に日本料理(にほんりょうり)を作(つく)ります。'],
      ['n3-018', '問題解決(もんだいかいけつ)の能力(のうりょく)を高(たか)めます。'],
      ['n2-003', '初(はじ)めての訪問(ほうもん)は強(つよ)い印象(いんしょう)を残(のこ)しました。'],
      ['n2-022', '新(あたら)しい仕組(しく)みを現場(げんば)に導入(どうにゅう)します。'],
      ['n1-033', '物事(ものごと)の本質(ほんしつ)を見極(みきわ)める力(ちから)が大切(たいせつ)です。'],
    ];
    for (const [id, expected] of cases) {
      const item = dataset.items.find((entry) => entry.id === id)!;
      const segs = buildWordFurigana(item.exampleJp!, item.exampleReading!);
      assert.equal(formatSegments(segs), expected, id);
    }
  });
});

describe('buildSentenceFurigana', () => {
  it('splits cleanly into before, answer, and after without leaking the blanked answer', () => {
    const school = buildSentenceFurigana('毎日学校へ行きます。', 'まいにちがっこうへいきます。', '学校', 'がっこう');
    assert.deepEqual(school.before, [{ text: '毎日', reading: 'まいにち' }]);
    assert.deepEqual(school.answer, [{ text: '学校', reading: 'がっこう' }]);
    assert.deepEqual(school.after, [
      { text: 'へ' },
      { text: '行', reading: 'い' },
      { text: 'きます。' },
    ]);

    const mother = buildSentenceFurigana(
      '今日は母と旅行に行きます。',
      'きょうはははとりょこうにいきます。',
      '母',
      'はは',
    );
    assert.equal(formatSegments(mother.before), '今日(きょう)は');
    assert.equal(formatSegments(mother.answer), '母(はは)');
    assert.equal(formatSegments(mother.after), 'と旅行(りょこう)に行(い)きます。');

    const mountain = buildSentenceFurigana('富士山は高い山です。', 'ふじさんはたかいやまです。', '山', 'やま');
    assert.equal(formatSegments(mountain.before), '富士山(ふじさん)は高(たか)い');
    assert.equal(formatSegments(mountain.answer), '山(やま)');
    assert.equal(formatSegments(mountain.after), 'です。');
  });

  it('handles irregular sentence readings and missing targets gracefully without leaking', () => {
    const irregular = buildSentenceFurigana('一つください。', 'ひとつください。', '一', 'いち');
    assert.equal(joinText(irregular.before), '');
    assert.deepEqual(irregular.answer, [{ text: '一', reading: 'いち' }]);
    assert.equal(joinText(irregular.after), 'つください。');
    assert.equal(joinText(irregular.after).includes('一'), false);

    const missing = buildSentenceFurigana('朝ごはんを食べます。', 'あさごはんをたべます。', '食べる', 'たべる');
    assert.equal(joinText(missing.before), '朝ごはんを食べます。');
    assert.deepEqual(missing.answer, [{ text: '食', reading: 'た' }, { text: 'べる' }]);
    assert.deepEqual(missing.after, []);
  });

  it('aligns every blankable JLPT sentence in japun-web.json cleanly', () => {
    let checked = 0;
    for (const item of dataset.items) {
      if (!item.jlpt || !item.exampleJp || !item.exampleReading) continue;
      if (item.exampleJp.split(item.surface).length !== 2) continue;
      if (item.exampleReading.split(item.reading).length !== 2) continue;
      checked += 1;

      const sf = buildSentenceFurigana(item.exampleJp, item.exampleReading, item.surface, item.reading);
      const combined = [...sf.before, ...sf.answer, ...sf.after];
      assertValidSegments(combined, `${item.id} sentence`);
      assert.equal(joinText(combined), item.exampleJp, `${item.id} sentence text`);
      assert.equal(toHira(joinReading(combined)), toHira(item.exampleReading), `${item.id} sentence reading`);
      assert.equal(joinText(sf.before).includes(item.surface), false, `${item.id} before leaks answer`);
      assert.equal(joinText(sf.after).includes(item.surface), false, `${item.id} after leaks answer`);
      assert.deepEqual(sf.answer, buildWordFurigana(item.surface, item.reading), `${item.id} answer furigana`);
    }
    assert.ok(checked >= 379, `expected >= 379 blankable sentences, got ${checked}`);
  });

  it('aligns every story line in japun-web.json with highlighted target furigana', () => {
    const storyItems = dataset.items.filter((item) => Boolean(item.story));
    assert.ok(storyItems.length >= 100, `expected >= 100 story lines, got ${storyItems.length}`);
    for (const item of storyItems) {
      assert.ok(item.exampleJp && item.exampleReading, `${item.id} missing example`);
      const sf = buildSentenceFurigana(item.exampleJp, item.exampleReading, item.surface, item.reading);
      const combined = [...sf.before, ...sf.answer, ...sf.after];
      assertValidSegments(combined, `${item.id} story`);
      assert.equal(joinText(combined), item.exampleJp, `${item.id} story text`);
      assert.equal(toHira(joinReading(combined)), toHira(item.exampleReading), `${item.id} story reading`);
      assert.deepEqual(sf.answer, buildWordFurigana(item.surface, item.reading), `${item.id} story target`);
    }
  });
});
