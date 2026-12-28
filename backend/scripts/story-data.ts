import type { JlptRow } from './jlpt-data.ts';

interface Story {
  title: string;
  lines: readonly [JlptRow, JlptRow, JlptRow, JlptRow, JlptRow];
}

// Each sentence stands alone as a vocabulary example and also advances a short story.
export const STORIES: Record<5 | 4 | 3 | 2 | 1, readonly Story[]> = {
  5: [
    {
      title: 'A seat by the window',
      lines: [
        ['旅行', 'りょこう', 'ryokou', 'trip', '今日は母と旅行に行きます。', 'きょうはははとりょこうにいきます。', 'Today I’m going on a trip with my mother.'],
        ['窓', 'まど', 'mado', 'window', '電車の窓を開けます。', 'でんしゃのまどをあけます。', 'I open the train window.'],
        ['風', 'かぜ', 'kaze', 'wind', 'いい風ですね。', 'いいかぜですね。', 'What a nice breeze!'],
        ['海', 'うみ', 'umi', 'sea', '山の下に海が見えます。', 'やまのしたにうみがみえます。', 'I can see the sea below the mountains.'],
        ['写真', 'しゃしん', 'shashin', 'photograph', '母と海の写真を撮ります。', 'ははとうみのしゃしんをとります。', 'My mother and I take a picture of the sea.'],
      ],
    },
    {
      title: 'The little visitor',
      lines: [
        ['庭', 'にわ', 'niwa', 'garden', '庭で本を読みます。', 'にわでほんをよみます。', 'I read a book in the garden.'],
        ['声', 'こえ', 'koe', 'voice / cry', '木の上から小さい声がします。', 'きのうえからちいさいこえがします。', 'A little cry comes from up in the tree.'],
        ['猫', 'ねこ', 'neko', 'cat', '白い猫がいます。', 'しろいねこがいます。', 'There’s a white cat.'],
        ['椅子', 'いす', 'isu', 'chair', '猫は私の椅子に来ます。', 'ねこはわたしのいすにきます。', 'The cat comes over to my chair.'],
        ['膝', 'ひざ', 'hiza', 'knee / lap', '私の膝で寝ています。', 'わたしのひざでねています。', 'It’s sleeping on my lap.'],
      ],
    },
    {
      title: 'A snowy morning',
      lines: [
        ['雪', 'ゆき', 'yuki', 'snow', '朝から雪が降っています。', 'あさからゆきがふっています。', 'It’s been snowing since this morning.'],
        ['帽子', 'ぼうし', 'boushi', 'hat', '赤い帽子をかぶります。', 'あかいぼうしをかぶります。', 'I put on a red hat.'],
        ['靴', 'くつ', 'kutsu', 'shoes', '新しい靴を履きます。', 'あたらしいくつをはきます。', 'I put on my new shoes.'],
        ['犬', 'いぬ', 'inu', 'dog', '犬と外に出ます。', 'いぬとそとにでます。', 'I go outside with my dog.'],
        ['公園', 'こうえん', 'kouen', 'park', '公園で一緒に遊びます。', 'こうえんでいっしょにあそびます。', 'We play together in the park.'],
      ],
    },
    {
      title: 'A birthday secret',
      lines: [
        ['誕生日', 'たんじょうび', 'tanjoubi', 'birthday', '明日は父の誕生日です。', 'あしたはちちのたんじょうびです。', 'Tomorrow is Dad’s birthday.'],
        ['自転車', 'じてんしゃ', 'jitensha', 'bicycle', '自転車で店に行きます。', 'じてんしゃでみせにいきます。', 'I ride my bike to the shop.'],
        ['卵', 'たまご', 'tamago', 'egg', '卵を三つ買います。', 'たまごをみっつかいます。', 'I buy three eggs.'],
        ['台所', 'だいどころ', 'daidokoro', 'kitchen', '台所でケーキを作ります。', 'だいどころでケーキをつくります。', 'I bake a cake in the kitchen.'],
        ['冷蔵庫', 'れいぞうこ', 'reizouko', 'refrigerator', 'ケーキは冷蔵庫の中です。', 'ケーキはれいぞうこのなかです。', 'The cake is in the fridge.'],
      ],
    },
  ],
  4: [
    {
      title: 'The last train',
      lines: [
        ['花火', 'はなび', 'hanabi', 'fireworks', '川で花火を見た。', 'かわではなびをみた。', 'We watched the fireworks by the river.'],
        ['急ぐ', 'いそぐ', 'isogu', 'to hurry', '最後の電車に乗るために急ぐ。', 'さいごのでんしゃにのるためにいそぐ。', 'We hurry to catch the last train.'],
        ['橋', 'はし', 'hashi', 'bridge', '橋の上で友だちが止まった。', 'はしのうえでともだちがとまった。', 'My friend stopped on the bridge.'],
        ['財布', 'さいふ', 'saifu', 'wallet', '「財布がない！」', '「さいふがない！」', '“My wallet’s gone!”'],
        ['足元', 'あしもと', 'ashimoto', 'by one’s feet', '「足元を見て。そこにあるよ！」', '「あしもとをみて。そこにあるよ！」', '“Look down at your feet. It’s right there!”'],
      ],
    },
    {
      title: 'Summer mail',
      lines: [
        ['島', 'しま', 'shima', 'island', '夏休みに小さな島に来た。', 'なつやすみにちいさなしまにきた。', 'I came to a small island for summer vacation.'],
        ['港', 'みなと', 'minato', 'harbor', '港の近くに古い店がある。', 'みなとのちかくにふるいみせがある。', 'There’s an old shop near the harbor.'],
        ['絵葉書', 'えはがき', 'ehagaki', 'picture postcard', '青い海の絵葉書を買った。', 'あおいうみのえはがきをかった。', 'I bought a postcard of the blue sea.'],
        ['祖母', 'そぼ', 'sobo', 'grandmother', '祖母に短い手紙を書いた。', 'そぼにみじかいてがみをかいた。', 'I wrote my grandmother a short letter.'],
        ['招待', 'しょうたい', 'shoutai', 'invitation', '「来年はおばあちゃんも招待するね。」', '「らいねんはおばあちゃんもしょうたいするね。」', '“Next year, Grandma, I’ll invite you too.”'],
      ],
    },
    {
      title: 'Under one umbrella',
      lines: [
        ['天気予報', 'てんきよほう', 'tenkiyohou', 'weather forecast', '天気予報では晴れだった。', 'てんきよほうでははれだった。', 'The forecast said it would be sunny.'],
        ['雲', 'くも', 'kumo', 'cloud', '急に黒い雲が出てきた。', 'きゅうにくろいくもがでてきた。', 'Dark clouds suddenly appeared.'],
        ['屋根', 'やね', 'yane', 'roof', 'バス停の屋根に雨が当たる。', 'バスていのやねにあめがあたる。', 'Rain hits the roof of the bus shelter.'],
        ['隣', 'となり', 'tonari', 'next door / beside', '隣の人が傘を開いた。', 'となりのひとがかさをひらいた。', 'The person beside me opened an umbrella.'],
        ['途中', 'とちゅう', 'tochuu', 'partway / on the way', '「途中まで一緒に帰りませんか。」', '「とちゅうまでいっしょにかえりませんか。」', '“Shall we walk part of the way home together?”'],
      ],
    },
    {
      title: 'The first song',
      lines: [
        ['舞台', 'ぶたい', 'butai', 'stage', '妹は初めて舞台に立つ。', 'いもうとははじめてぶたいにたつ。', 'My little sister takes the stage for the first time.'],
        ['会場', 'かいじょう', 'kaijou', 'venue', '会場が静かになった。', 'かいじょうがしずかになった。', 'The hall fell silent.'],
        ['指', 'ゆび', 'yubi', 'finger', '小さな指がピアノの上で動く。', 'ちいさなゆびがピアノのうえでうごく。', 'Little fingers move across the piano keys.'],
        ['曲', 'きょく', 'kyoku', 'piece of music', '母の好きな曲だ。', 'ははのすきなきょくだ。', 'It’s Mom’s favorite piece.'],
        ['涙', 'なみだ', 'namida', 'tears', '母の目に涙が光った。', 'ははのめになみだがひかった。', 'Tears glistened in Mom’s eyes.'],
      ],
    },
  ],
  3: [
    {
      title: 'The forgotten camera',
      lines: [
        ['引っ越し', 'ひっこし', 'hikkoshi', 'moving house', '引っ越しの準備をしていた。', 'ひっこしのじゅんびをしていた。', 'I was getting ready to move.'],
        ['引き出し', 'ひきだし', 'hikidashi', 'drawer', '引き出しの奥から古いカメラが出てきた。', 'ひきだしのおくからふるいカメラがでてきた。', 'An old camera turned up in the back of a drawer.'],
        ['現像', 'げんぞう', 'genzou', 'film development', '中のフィルムを現像してもらった。', 'なかのフィルムをげんぞうしてもらった。', 'I had the film inside developed.'],
        ['笑顔', 'えがお', 'egao', 'smiling face', 'どの写真にも母の笑顔があった。', 'どのしゃしんにもははのえがおがあった。', 'Mom was smiling in every photograph.'],
        ['偶然', 'ぐうぜん', 'guuzen', 'coincidence', '偶然にも、今日は母の誕生日だ。', 'ぐうぜんにも、きょうはははのたんじょうびだ。', 'By coincidence, today is Mom’s birthday.'],
      ],
    },
    {
      title: 'Lights on the lake',
      lines: [
        ['湖', 'みずうみ', 'mizuumi', 'lake', '夕方、湖に着いた。', 'ゆうがた、みずうみについた。', 'We reached the lake at dusk.'],
        ['岸', 'きし', 'kishi', 'shore', '岸には誰もいなかった。', 'きしにはだれもいなかった。', 'There was nobody on the shore.'],
        ['波', 'なみ', 'nami', 'wave', '波の音だけが聞こえた。', 'なみのおとだけがきこえた。', 'All we could hear were the waves.'],
        ['光', 'ひかり', 'hikari', 'light', '水の上に小さな光が一つ浮かんだ。', 'みずのうえにちいさなひかりがひとつうかんだ。', 'A tiny light hovered over the water.'],
        ['無数', 'むすう', 'musuu', 'countless', 'やがて無数の蛍が空を舞った。', 'やがてむすうのほたるがそらをまった。', 'Soon countless fireflies danced in the sky.'],
      ],
    },
    {
      title: 'An unexpected reunion',
      lines: [
        ['故郷', 'ふるさと', 'furusato', 'hometown', '十年ぶりに故郷へ帰った。', 'じゅうねんぶりにふるさとへかえった。', 'I returned to my hometown for the first time in ten years.'],
        ['商店街', 'しょうてんがい', 'shoutengai', 'shopping street', '商店街を歩いていると、名前を呼ばれた。', 'しょうてんがいをあるいていると、なまえをよばれた。', 'As I walked down the shopping street, someone called my name.'],
        ['同級生', 'どうきゅうせい', 'doukyuusei', 'classmate', '小学校の同級生のユイだった。', 'しょうがっこうのどうきゅうせいのユイだった。', 'It was Yui, a classmate from elementary school.'],
        ['思い出', 'おもいで', 'omoide', 'memory', '二人で昔の思い出を語り合った。', 'ふたりでむかしのおもいでをかたりあった。', 'We traded memories of the old days.'],
        ['夢中', 'むちゅう', 'muchuu', 'absorbed', '話に夢中で、終電を逃した。', 'はなしにむちゅうで、しゅうでんをのがした。', 'I got so caught up in our conversation that I missed the last train.'],
      ],
    },
    {
      title: 'Morning on the mountain',
      lines: [
        ['頂上', 'ちょうじょう', 'choujou', 'summit', '日の出の前に頂上を目指した。', 'ひのでのまえにちょうじょうをめざした。', 'We headed for the summit before sunrise.'],
        ['霧', 'きり', 'kiri', 'fog', '霧で前が見えない。', 'きりでまえがみえない。', 'We can’t see ahead through the fog.'],
        ['方向', 'ほうこう', 'houkou', 'direction', '地図で方向を確かめた。', 'ちずでほうこうをたしかめた。', 'We checked our bearings on the map.'],
        ['突然', 'とつぜん', 'totsuzen', 'suddenly', '突然、風が霧を吹き飛ばした。', 'とつぜん、かぜがきりをふきとばした。', 'Suddenly, the wind blew the fog away.'],
        ['景色', 'けしき', 'keshiki', 'scenery', '目の前には夢のような景色が広がっていた。', 'めのまえにはゆめのようなけしきがひろがっていた。', 'A dreamlike view stretched out before us.'],
      ],
    },
  ],
  2: [
    {
      title: 'A message from the tide',
      lines: [
        ['潮', 'しお', 'shio', 'tide', '潮が引いた浜を散歩していた。', 'しおがひいたはまをさんぽしていた。', 'I was walking along the beach at low tide.'],
        ['足跡', 'あしあと', 'ashiato', 'footprints', '奇妙な足跡が岩まで続いていた。', 'きみょうなあしあとがいわまでつづいていた。', 'Strange footprints led to a rock.'],
        ['覗く', 'のぞく', 'nozoku', 'to peek', '岩の隙間をそっと覗く。', 'いわのすきまをそっとのぞく。', 'I quietly peek into a crack in the rock.'],
        ['一瞬', 'いっしゅん', 'isshun', 'an instant', '一瞬、何かが光った。', 'いっしゅん、なにかがひかった。', 'For an instant, something gleamed.'],
        ['正体', 'しょうたい', 'shoutai', 'true identity', '光の正体は猫の首輪についた鈴だった。', 'ひかりのしょうたいはねこのくびわについたすずだった。', 'The glint turned out to be a bell on a cat’s collar.'],
      ],
    },
    {
      title: 'The bridge in the rain',
      lines: [
        ['土砂降り', 'どしゃぶり', 'doshaburi', 'downpour', '土砂降りの中、橋を渡った。', 'どしゃぶりのなか、はしをわたった。', 'I crossed the bridge in a downpour.'],
        ['見覚え', 'みおぼえ', 'mioboe', 'recognition by sight', '向こうから見覚えのある人が歩いてきた。', 'むこうからみおぼえのあるひとがあるいてきた。', 'A familiar figure approached from the other side.'],
        ['思わず', 'おもわず', 'omowazu', 'without thinking', '思わず手を振った。', 'おもわずてをふった。', 'I waved without thinking.'],
        ['他人', 'たにん', 'tanin', 'stranger', '近くで見ると、まったくの他人だった。', 'ちかくでみると、まったくのたにんだった。', 'Up close, I saw it was a complete stranger.'],
        ['微笑む', 'ほほえむ', 'hohoemu', 'to smile', 'それでも彼女は微笑む。', 'それでもかのじょはほほえむ。', 'Even so, she smiles.'],
      ],
    },
    {
      title: 'Sound check',
      lines: [
        ['本番', 'ほんばん', 'honban', 'live performance', '本番まであと十分だ。', 'ほんばんまであとじゅっぷんだ。', 'Ten minutes until we go live.'],
        ['緊張', 'きんちょう', 'kinchou', 'nervousness', '緊張で手が震えている。', 'きんちょうでてがふるえている。', 'My hands are shaking with nerves.'],
        ['深呼吸', 'しんこきゅう', 'shinkokyuu', 'deep breath', '目を閉じて深呼吸をした。', 'めをとじてしんこきゅうをした。', 'I closed my eyes and took a deep breath.'],
        ['拍手', 'はくしゅ', 'hakushu', 'applause', '幕の向こうで拍手が起こった。', 'まくのむこうではくしゅがおこった。', 'Applause broke out beyond the curtain.'],
        ['響く', 'ひびく', 'hibiku', 'to resonate', '最初の音が会場に響く。', 'さいしょのおとがかいじょうにひびく。', 'The first note rings through the hall.'],
      ],
    },
    {
      title: 'A radio at dusk',
      lines: [
        ['倉庫', 'そうこ', 'souko', 'storehouse', '祖父の倉庫に古いラジオがあった。', 'そふのそうこにふるいラジオがあった。', 'There was an old radio in Grandpa’s storehouse.'],
        ['電池', 'でんち', 'denchi', 'battery', '新しい電池を入れてみた。', 'あたらしいでんちをいれてみた。', 'I tried putting in fresh batteries.'],
        ['雑音', 'ざつおん', 'zatsuon', 'static / noise', '最初は雑音しか聞こえなかった。', 'さいしょはざつおんしかきこえなかった。', 'At first all I heard was static.'],
        ['次第に', 'しだいに', 'shidaini', 'gradually', '次第に歌声がはっきりしてきた。', 'しだいにうたごえがはっきりしてきた。', 'Gradually, a singing voice came through clearly.'],
        ['懐かしい', 'なつかしい', 'natsukashii', 'nostalgic', '祖父がよく歌っていた懐かしい曲だ。', 'そふがよくうたっていたなつかしいきょくだ。', 'That old song Grandpa used to sing brings back memories.'],
      ],
    },
  ],
  1: [
    {
      title: 'The comet watch',
      lines: [
        ['夜明け', 'よあけ', 'yoake', 'dawn', '夜明けまであと一時間。', 'よあけまであといちじかん。', 'One hour left until dawn.'],
        ['かすか', 'かすか', 'kasuka', 'faint', '東の空にかすかな光が見える。', 'ひがしのそらにかすかなひかりがみえる。', 'A faint light is visible in the eastern sky.'],
        ['彗星', 'すいせい', 'suisei', 'comet', '昨夜から待ち続けた彗星だ。', 'さくやからまちつづけたすいせいだ。', 'It’s the comet we’ve been waiting for since last night.'],
        ['息をのむ', 'いきをのむ', 'iki o nomu', 'to catch one’s breath', 'その尾の美しさに息をのむ。', 'そのおのうつくしさにいきをのむ。', 'The beauty of its tail takes my breath away.'],
        ['名残', 'なごり', 'nagori', 'lingering trace', '朝焼けの中に光の名残を探した。', 'あさやけのなかにひかりのなごりをさがした。', 'I looked for a trace of its light in the glow of dawn.'],
      ],
    },
    {
      title: 'The door to summer',
      lines: [
        ['路地', 'ろじ', 'roji', 'alley', '路地の突き当たりに青い扉があった。', 'ろじのつきあたりにあおいとびらがあった。', 'There was a blue door at the end of the alley.'],
        ['色あせる', 'いろあせる', 'iroaseru', 'to fade', '年月とともに扉の青は色あせる。', 'ねんげつとともにとびらのあおはいろあせる。', 'The blue of the door fades with the years.'],
        ['面影', 'おもかげ', 'omokage', 'trace of the past', 'それでも昔の面影は残っていた。', 'それでもむかしのおもかげはのこっていた。', 'Even so, traces of its former self remained.'],
        ['ためらう', 'ためらう', 'tamerau', 'to hesitate', '扉を開けるのを少しためらう。', 'とびらをあけるのをすこしためらう。', 'I hesitate a little before opening the door.'],
        ['よみがえる', 'よみがえる', 'yomigaeru', 'to come back to life', '潮の香りとともに、あの夏がよみがえる。', 'しおのかおりとともに、あのなつがよみがえる。', 'With the scent of the sea, that summer comes alive again.'],
      ],
    },
    {
      title: 'Snow at the old station',
      lines: [
        ['廃止', 'はいし', 'haishi', 'discontinuation', 'この路線の廃止が決まった。', 'このろせんのはいしがきまった。', 'The decision was made to close this rail line.'],
        ['無人', 'むじん', 'mujin', 'unattended / unstaffed', '無人の駅に雪が降り積もる。', 'むじんのえきにゆきがふりつもる。', 'Snow piles up at the unstaffed station.'],
        ['汽笛', 'きてき', 'kiteki', 'train whistle', '遠くで汽笛が鳴った。', 'とおくできてきがなった。', 'A train whistle sounded in the distance.'],
        ['見送る', 'みおくる', 'miokuru', 'to see off', '町の人たちが最後の列車を見送る。', 'まちのひとたちがさいごのれっしゃをみおくる。', 'The townspeople see off the very last train.'],
        ['余韻', 'よいん', 'yoin', 'lingering echo', '汽笛の余韻だけが耳に残った。', 'きてきのよいんだけがみみにのこった。', 'Only the echo of the whistle lingered in my ears.'],
      ],
    },
    {
      title: 'On the back of a letter',
      lines: [
        ['便箋', 'びんせん', 'binsen', 'letter paper', '封筒から一枚の便箋を取り出した。', 'ふうとうからいちまいのびんせんをとりだした。', 'I took a sheet of letter paper out of the envelope.'],
        ['筆跡', 'ひっせき', 'hisseki', 'handwriting', '丸い筆跡は間違いなく姉のものだ。', 'まるいひっせきはまちがいなくあねのものだ。', 'The rounded handwriting unmistakably belongs to my sister.'],
        ['裏返す', 'うらがえす', 'uragaesu', 'to turn over', '便箋を裏返すと、小さな地図があった。', 'びんせんをうらがえすと、ちいさなちずがあった。', 'When I turned the sheet over, I found a tiny map.'],
        ['目印', 'めじるし', 'mejirushi', 'landmark', '目印は海辺の白い灯台だ。', 'めじるしはうみべのしろいとうだいだ。', 'The landmark is a white lighthouse by the sea.'],
        ['再会', 'さいかい', 'saikai', 'reunion', '十年ぶりの再会の場所が決まった。', 'じゅうねんぶりのさいかいのばしょがきまった。', 'Now we had a place for our first reunion in ten years.'],
      ],
    },
  ],
};
