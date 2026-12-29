import React from 'react';
import {
  Antenna, Armchair, ArrowDownLeft, Baby, Ban, Bird, Cheese, BowArrow, Car, Cat, ChartSpline,
  ChevronUp, Circle, Coins, CornerDownRight, PartyPopper, Droplet, Ear, Egg, Equal, Fence,
  Fish, FishingHook, Flag, Footprints, Grid2X2, Hammer, Hand, House, KeyRound, Laugh,
  Lasso, Leaf, Logs, Milk, Music, Phone, PersonStanding, Radio, Route, Sailboat,
  Smile, Soup, Sprout, Square, Target, Waves, Wheat, Wind, Worm, X, type LucideIcon,
} from 'lucide-react-native';

const pictures: Record<string, LucideIcon> = {
  あ: PersonStanding, い: Worm, う: Droplet, え: Egg, お: Flag,
  か: Car, き: KeyRound, く: Bird, け: Fence, こ: Coins,
  さ: Logs, し: FishingHook, す: Soup, せ: Sailboat, そ: ChartSpline,
  た: Hand, ち: PartyPopper, つ: Waves, て: Phone, と: Footprints,
  な: Hammer, に: Footprints, ぬ: Soup, ね: Cat, の: Ban,
  は: Laugh, ひ: Smile, ふ: Wind, へ: ChevronUp, ほ: Fence,
  ま: Sailboat, み: Route, む: Milk, め: Grid2X2, も: Leaf,
  や: BowArrow, ゆ: Fish, よ: Circle, ら: Droplet, り: Wheat,
  る: Lasso, れ: Footprints, ろ: Route, わ: Waves, を: Circle, ん: ChartSpline,
  ア: ArrowDownLeft, イ: Bird, ウ: House, エ: Egg, オ: Hand,
  カ: PersonStanding, キ: KeyRound, ク: Bird, ケ: Fence, コ: Coins,
  サ: Logs, シ: Smile, ス: Footprints, セ: Sailboat, ソ: Sprout,
  タ: Target, チ: Cheese, ツ: Waves, テ: Antenna, ト: Footprints,
  ナ: Hammer, ニ: Equal, ヌ: Soup, ネ: Cat, ノ: Ban,
  ハ: Laugh, ヒ: Armchair, フ: Wind, ヘ: ChevronUp, ホ: Footprints,
  マ: Baby, ミ: Music, ム: Ear, メ: X, モ: Leaf,
  ヤ: BowArrow, ユ: Armchair, ヨ: Circle, ラ: Droplet, リ: Wheat,
  ル: Footprints, レ: CornerDownRight, ロ: Square, ワ: Waves, ヲ: Circle, ン: ChartSpline,
};

export function KanaCue({ glyph, size, color }: { glyph: string; size: number; color: string }) {
  const [base, mark] = glyph.normalize('NFD');
  const Picture = mark === '\u3099' ? Radio : mark === '\u309a' ? Circle : pictures[base];
  return Picture ? <Picture aria-hidden size={size} color={color} strokeWidth={1.5} /> : null;
}
