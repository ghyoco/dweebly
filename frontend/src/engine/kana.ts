import type { LearningItem } from './types';

export type KanaScript = 'hiragana' | 'katakana';
export type KanaWord = Pick<LearningItem, 'surface' | 'reading' | 'romaji' | 'meaning'>;

const hints: Readonly<Record<string, string>> = {
  あ: 'An acrobat swings around the bar below. The crowd goes “ah!”',
  い: 'Two eels swim side by side. Stretch the “ee” in eel.',
  う: 'A drop lands in a pool and makes a curved ripple. “Ooh!”',
  え: 'An egg rolls down the zigzag ramp. Listen for the “e” in egg.',
  お: 'An “o” loops around a pole with a little flag on the right.',
  か: 'A car has a bent roof and one loose mirror on the right. “Ka!”',
  き: 'A key has two teeth across its stem and a curved handle below.',
  く: 'A cuckoo opens its beak to call “ku, ku!”',
  け: 'A gate has two posts and a latch. Keep the gate shut, Keiko!',
  こ: 'Two coins stacked on their edges, one above the other.',
  さ: 'One blade of a saw cuts across the handle. Say “sa” as it cuts.',
  し: 'She catches a fish with one long, curved hook.',
  す: 'A spoon dips into soup and stirs a little loop.',
  せ: 'Two sails on a boat with a long, flat deck. Set sail!',
  そ: 'A sewing thread zigzags down and curls at the bottom. Sew!',
  た: 'A tall “t” stands beside two short lines. Tap them both, “ta, ta!”',
  ち: 'A cheerleader holds a cross above a curled pom-pom. Cheer!',
  つ: 'A tsunami wave curls over to the left. Start with “tsu”.',
  て: 'A telephone cord bends down from the flat top of the desk.',
  と: 'A toe dips into a curved tub. The short stroke is the toe.',
  な: 'A knot hangs from a cross. Now add a little nail on the right. “Na!”',
  に: 'Two short marks sit beside a bent knee. Listen for “nee”.',
  ぬ: 'A noodle twists around itself and ends in a tiny knot on the right.',
  ね: 'A cat curls its tail into a loop beside a post. Neko means cat.',
  の: 'A circle with a slash through it says “no”.',
  は: 'A laughing face with one eyebrow and a round mouth. “Ha!”',
  ひ: 'A wide smile curves up at both ends. “Hee hee!”',
  ふ: 'A puff of air scatters three little wisps. Blow a soft “fu”.',
  へ: 'A hill rises to a single peak. Call “he” from the top.',
  ほ: 'Two rails cross the post of a horse fence. “Ho!”',
  ま: 'A mast has two spars and a loop of rope below. “Ma” for mast.',
  み: 'A winding path and a signpost on the right. Follow me!',
  む: 'A cow has a loop for a nose and a flicking tail. “Moo!”',
  め: 'Two lines cross like a mesh. The strand ends without a knot.',
  も: 'Two blades on a mower and a long curved handle. Time to mow.',
  や: 'An arrow pierces a round target. Ya means arrow.',
  ゆ: 'A fish swims around a vertical line. It’s looking at you.',
  よ: 'A yo-yo hangs at the end of a string with a short handle on top.',
  ら: 'A raindrop falls into a curved bowl. Say “ra” as it lands.',
  り: 'Two reeds bend in the wind. The one on the right is longer.',
  る: 'The end of a rope curls into a loop. Tie it to a kangaroo.',
  れ: 'A runner starts at a post and races off to the right. Ready!',
  ろ: 'A winding road ends with a long, open curve. “Ro” for road.',
  わ: 'A wave rises up and breaks against the post. “Wa!”',
  を: 'A little “o” at the bottom opens into a long sweep. Type wo, say o.',
  ん: 'A handwritten n rises to a peak, dips and sweeps up again.',
  ア: 'An arrow bends down from the top bar. “Ah, watch out!”',
  イ: 'An eagle glides down a slope with one leg out. Hear the “ee”.',
  ウ: 'A roof shelters a tiny chimney. Wind blows through it, “ooh!”',
  エ: 'Two shelves joined in the middle hold a stack of eggs.',
  オ: 'A pole with one raised arm waves “oh, over here!”',
  カ: 'A sharp corner and a kick through the middle. Karate starts with ka.',
  キ: 'Two teeth cross the stem of a key. Its handle is straight.',
  ク: 'A cuckoo has a short beak on the left and a long sloping back.',
  ケ: 'A crooked cane leans against a long rail. Keiko left it here.',
  コ: 'Three sides of a coin box. Drop a coin in from the left.',
  サ: 'Two teeth of a saw stick up above its single long blade.',
  シ: 'She smiles with two eyes stacked on the left and a rising grin.',
  ス: 'A skier slips down the long slope with one ski sticking out. “Su!”',
  セ: 'A sail catches wind above the hooked bottom of the boat. Set sail!',
  ソ: 'A single seed falls beside a steep slope. Sow it there.',
  タ: 'The extra line inside the slope marks a target. Tap it, “ta!”',
  チ: 'A slice of cheese balances on a cross with a curved stem.',
  ツ: 'Two drops sit across the top of a steep tsunami wave.',
  テ: 'An antenna with two bars picks up a television signal.',
  ト: 'A tall leg has a toe that points down to the right.',
  ナ: 'One nail sticks through a board at an angle. “Na!”',
  ニ: 'Two parallel lines. Ni means two.',
  ヌ: 'Two noodles cross inside a bowl. One sticks out to the right.',
  ネ: 'A cat has two whiskers under a tiny nose. Neko means cat.',
  ノ: 'One long sloping stroke crosses something out. “No!”',
  ハ: 'Two legs spring apart as someone laughs, “ha!”',
  ヒ: 'A chair with a high back and a short armrest. Sit and giggle “hee!”',
  フ: 'One sharp gust of wind blows down from the top. “Fu!”',
  ヘ: 'A hill has the same peak as hiragana へ. Call “he” from the top.',
  ホ: 'Two hooves kick out from the base of a tall cross. “Ho!”',
  マ: 'The short stroke is a mouth opening wide to call “ma!”',
  ミ: 'Three sloping strings on a harp play the note mi.',
  ム: 'A cow’s pointed ear sticks out of a triangular head. “Moo!”',
  メ: 'Two lines cross like strands of mesh. Listen for “me” in mesh.',
  モ: 'A mower with two blades and a square handle. Ready to mow.',
  ヤ: 'An arrow cuts through a bent branch. Ya means arrow.',
  ユ: 'A low chair rests on a long floor. This seat is for you.',
  ヨ: 'A yo-yo drops down three shelves, all joined on the right.',
  ラ: 'A raindrop hovers above a steep roof. Say “ra” as it falls.',
  リ: 'Two upright reeds. The longer right reed bends at the bottom.',
  ル: 'Two long legs belong to a kangaroo. The right foot kicks up.',
  レ: 'A runner turns sharply at the bottom of the track. Ready!',
  ロ: 'Four straight sides form a little room. “Ro” marks the door.',
  ワ: 'A waterfall pours from a flat ledge with a lip on the left. “Wa!”',
  ヲ: 'Two bars above a sloping side form an open “o”. Type wo, say o.',
  ン: 'An n on its side has one short dash on the left and a rising line.',
};

export function mnemonicFor(glyph: string): string {
  const [base, mark] = glyph.normalize('NFD');
  if (mark === '\u3099') return `Picture ${base} with two tiny vibration marks. Voice the sound to get ${glyph}.`;
  if (mark === '\u309a') return `Picture ${base} blowing a bubble. The little circle pops with a p sound.`;
  return hints[base] ?? '';
}

const similarShapes = [
  'あお', 'いり', 'うつ', 'えん', 'かや', 'きさ', 'くへ', 'けはほ', 'こに', 'しつ',
  'すむ', 'せそ', 'たな', 'ちら', 'てと', 'めぬの', 'ねれわ', 'ひゆ', 'ふう', 'まほ', 'みむ',
  'もき', 'よま', 'るろ', 'をち', 'アイ', 'アマ', 'ウワ', 'エユ', 'オホ', 'カク', 'キチ',
  'クケタ', 'コヨロ', 'サナ', 'シツ', 'シン', 'スヌ', 'セヤ', 'ソン', 'ツソ', 'チテ',
  'トナ', 'ニミ', 'ヌメ', 'ネホ', 'ノソ', 'ハル', 'ヒレ', 'フラヲ', 'ヘム', 'モキ', 'リソ',
];

export function lookalikesFor(glyph: string): string[] {
  const [base, mark] = glyph.normalize('NFD');
  const others = similarShapes.filter(group => group.includes(base)).flatMap(group => [...group]);
  const voiced = ['\u3099', '\u309a'].map(sign => (base + sign).normalize('NFC'));
  const peers = mark ? [base, ...voiced] : [...others, ...voiced];
  return [...new Set(peers)].filter(peer => peer !== glyph && peer.length === 1 && !'ゔヴヷヺ'.includes(peer));
}

const starters: Record<KanaScript, [string, string][]> = {
  hiragana: [
    ['あい', 'love'], ['あお', 'blue'], ['いい', 'good'], ['いえ', 'house'], ['うえ', 'above'],
    ['おい', 'nephew'], ['あう', 'to meet'], ['いか', 'squid'], ['あか', 'red'], ['あき', 'autumn'],
    ['いく', 'to go'], ['かお', 'face'], ['ここ', 'here'], ['きく', 'to listen'], ['おか', 'hill'],
  ],
  katakana: [
    ['エイ', 'ray (fish)'], ['アイ', 'eye'], ['イエイ', 'yay!'], ['オウム', 'parrot'],
    ['イカ', 'squid'], ['カキ', 'oyster'], ['エコ', 'eco-friendly'], ['ココア', 'cocoa'],
    ['キク', 'chrysanthemum'], ['コイ', 'carp'], ['カイ', 'shellfish'], ['カカオ', 'cacao'],
  ],
};

export function kanaWords(items: readonly LearningItem[], script: KanaScript): KanaWord[] {
  const kana = items.filter(item => item.script === script);
  const letters = new Map(kana.map(item => [item.surface, item.romaji]));
  const examples = new Map(starters[script]);
  for (const { exampleJp, exampleEn } of kana) {
    if (exampleJp && exampleEn && !/[をヲヂ]/.test(exampleJp)) examples.set(exampleJp, exampleEn);
  }
  const words: KanaWord[] = [];
  for (const [surface, meaning] of examples) {
    if (![...surface].every(char => letters.has(char))) continue;
    const romaji = [...surface].map(char => letters.get(char)).join('');
    words.push({ surface, reading: surface, romaji, meaning });
  }
  return words;
}

export type KanaTile = Pick<LearningItem, 'surface' | 'romaji'> & { item?: LearningItem };
export type KanaRow = (KanaTile | null)[];

function combinationRows(script: KanaScript): KanaRow[] {
  const hiragana = script === 'hiragana';
  const starts = hiragana ? 'きしちにひみりぎじびぴ' : 'キシチニヒミリギジビピ';
  const endings = hiragana ? 'ゃゅょ' : 'ャュョ';
  const stems = ['ky', 'sh', 'ch', 'ny', 'hy', 'my', 'ry', 'gy', 'j', 'by', 'py'];
  return [...starts].map((start, row) => [...endings].map((end, col) => ({
    surface: start + end, romaji: stems[row] + 'auo'[col],
  })));
}

export function kanaTables(items: readonly LearningItem[], script: KanaScript) {
  const letters = items.filter(item => item.script === script).sort((a, b) => a.orderIndex - b.orderIndex);
  const basic: KanaRow[] = [];
  const marked: KanaRow[] = [];
  for (const item of letters) {
    const { romaji, surface } = item;
    const section = item.orderIndex <= 46 ? basic : marked;
    const col = romaji === 'n' ? 0 : 'aiueo'.indexOf(romaji.slice(-1));
    if (col === 0) section.push(Array(5).fill(null));
    section[section.length - 1][col] = { surface, romaji, item };
  }
  return { Basic: basic, Marked: marked, Combinations: combinationRows(script) };
}
