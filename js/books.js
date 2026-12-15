// えほんの データ。あたらしい えほんは この BOOKS に 1 さつずつ たしていく。
// text の "\n" は かいぎょう。cover は ひょうしに つかう ページの ばんごう（0 から）。
const BOOKS = (() => {
  const { SKY } = A;

  const nightGround = A.ground('#2e5a3f', 245);

  const mike = {
    id: 'mike-to-otsukisama',
    title: 'ミケと おつきさま',
    by: 'さく・え みんなの えほんだな',
    age: '2さいから',
    color: '#34437e',
    cover: 0,
    pages: [
      {
        art: A.scene(SKY.night, [A.stars(1), A.moon(320, 70, 30), nightGround, A.house(130, 250, 1), A.cat(275, 252, 0.9)]),
        text: 'よるに なりました。\nねこの ミケが そらを みあげると……\n「あ! まんまるの おつきさま!」',
      },
      {
        art: A.scene(SKY.night, [A.stars(2), A.moon(330, 60, 28), nightGround, A.tree(190, 252, 1.05), A.cat(190, 190, 0.55)]),
        text: '「おつきさまに さわって みたいな」\nミケは たかい きに のぼりました。',
      },
      {
        art: A.scene(SKY.night, [A.stars(3), A.moon(335, 50, 26), nightGround, A.tree(190, 252, 1.05), A.cat(200, 80, 0.55, { reach: true })]),
        text: 'うーんと てを のばしても……\nおつきさまには とどきません。',
      },
      {
        art: A.scene(SKY.night, [A.stars(4), A.moon(335, 48, 24), nightGround, A.house(190, 255, 1.3), A.cat(190, 92, 0.55, { reach: true })]),
        text: 'こんどは やねの うえ。\nもっと もっと のびーる!\nそれでも やっぱり とどきません。',
      },
      {
        art: A.scene(SKY.night, [A.stars(5), A.moon(340, 55, 22), nightGround, A.puddle(240, 262, 1, { moon: true }), A.cat(95, 255, 0.85)]),
        text: 'ミケは しょんぼり。\nすると あしもとの みずたまりに……\n「あれ? おつきさまが ここにも いる!」',
      },
      {
        art: A.scene(SKY.night, [A.stars(6), nightGround, A.puddle(220, 262, 1.3, { moon: true, ripple: true }), A.cat(85, 258, 0.85, { reach: true })]),
        text: 'そっと てを いれると、\nおつきさまは ゆら ゆら ゆら。\nまるで わらって いる みたい。',
      },
      {
        art: A.scene(SKY.night, [A.stars(7, 20), A.moon(80, 70, 30), nightGround, A.catCurl(210, 250, 1.4), A.zzz(250, 160)]),
        text: '「おつきさま、 また あした あそぼうね」\nミケは まあるく なって、\nぐっすり ねむりました。',
      },
    ],
  };

  const dayGround = A.ground('#7bc96f', 252);
  const tufts = A.grass([[40, 262], [120, 258], [300, 260], [370, 266]]);

  const mokumoku = {
    id: 'mokumoku-kumo',
    title: 'もくもく くも',
    by: 'さく・え みんなの えほんだな',
    age: '2さいから',
    color: '#4ea8de',
    cover: 1,
    pages: [
      {
        art: A.scene(SKY.day, [A.sun(70, 65), A.cloudFace(260, 115, 0.8), dayGround, tufts]),
        text: 'あおい そらに、\nちいさな くもが ひとつ。\nなまえは もくもく。',
      },
      {
        art: A.scene(SKY.day, [A.sun(60, 60, 24), A.rabbitCloud(220, 130, 1.25), dayGround, tufts]),
        text: 'もくもくは ぐーんと のびて……\nうさぎに へんしん!\nぴょん ぴょん。',
      },
      {
        art: A.scene(SKY.day, [A.sun(60, 60, 24), A.fishCloud(215, 125, 1.2), A.bubbles([[100, 110, 8], [80, 85, 5], [70, 130, 4]]), dayGround, tufts]),
        text: 'こんどは さかなに へんしん。\nすい すい、 そらを およぐよ。',
      },
      {
        art: A.scene(SKY.rain, [A.cloud(80, 90, 1, '#b9c3cf'), A.cloud(320, 85, 1, '#b9c3cf'), A.cloudFace(200, 115, 1.5, '#dfe5ec'), A.ground('#6aa860', 252)]),
        text: 'ともだちの くもが あつまって きた。\nみんなで くっついて、\nおおきな おおきな くもに なったよ。',
      },
      {
        art: A.scene(SKY.rain, [A.rain(3, 45), A.cloud(80, 70, 1.1, '#9aa6b2'), A.cloud(320, 65, 1.1, '#9aa6b2'), A.cloud(200, 80, 1.6, '#aeb8c4'),
          A.ground('#6aa860', 252), A.smallFlower(90, 262, '#ff8fab'), A.smallFlower(150, 258, '#ffcf33'), A.smallFlower(300, 260, '#b39ddb'), A.tree(350, 262, 0.55)]),
        text: 'ざあ ざあ ざあ。\nあめが ふって きた。\nはなも きも、 ごくごく のんで うれしそう。',
      },
      {
        art: A.scene(SKY.day, [A.rainbow(200, 262, 165), A.sun(345, 55, 22), A.cloudFace(90, 80, 0.6), dayGround,
          A.smallFlower(90, 262, '#ff8fab'), A.smallFlower(150, 258, '#ffcf33'), A.smallFlower(300, 260, '#b39ddb')]),
        text: 'あめが やんだら……\nそらに おおきな にじが\nかかりました!',
      },
      {
        art: A.scene(SKY.sunset, [A.sun(300, 215, 34), A.cloudFace(150, 110, 0.6, '#fff4f0'), A.ground('#5d8f55', 240)]),
        text: 'もくもくは また ちいさな くもに もどって、\nゆうひと いっしょに\n「おやすみなさい」。',
      },
    ],
  };

  const S = 200; // つちの たかさ
  const tane = {
    id: 'chiisana-tane',
    title: 'ちいさな たね',
    by: 'さく・え みんなの えほんだな',
    age: '3さいから',
    color: '#5cb85c',
    cover: 4,
    pages: [
      {
        art: A.scene(SKY.day, [A.cloud(300, 70, 0.7), A.soil(S), A.seed(200, 250, 1.3)]),
        text: 'つちの なかで、\nちいさな たねが ねむって いました。',
      },
      {
        art: A.scene(SKY.rain, [A.cloud(120, 55, 1, '#9aa6b2'), A.cloud(290, 50, 1.1, '#9aa6b2'), A.rain(9, 30, 0, 400, 80, 190), A.soil(S), A.seed(200, 250, 1.3, { awake: true })]),
        text: 'ぽつ ぽつ ぽつ。\nあめが ふって きました。\nたねは 「おいしい おみず」と ごくり。',
      },
      {
        art: A.scene(SKY.day, [A.sun(80, 65), A.soil(S), A.sprout(200, S, 22), A.seed(200, 245, 1.3, { awake: true })]),
        text: 'おひさまが ぽかぽか。\nたねから ちいさな めが\nぴょこん!',
      },
      {
        art: A.scene(SKY.day, [A.sun(80, 65), A.cloud(310, 70, 0.6), A.soil(S), A.sprout(200, S, 95, 3)]),
        text: 'まいにち すこしずつ、 すこしずつ。\nはっぱが いちまい、 にまい、 さんまい。',
      },
      {
        art: A.scene(SKY.day, [A.sun(70, 60), A.cloud(320, 60, 0.6), A.soil(S), A.flower(200, S, 120)]),
        text: 'ある あさ…… ぱあっ!\nきいろい はなが さきました。',
      },
      {
        art: A.scene(SKY.day, [A.sun(55, 50, 22), A.soil(S), A.flower(200, S, 120), A.bee(285, 80, 1.3), A.butterfly(105, 105, 1.3)]),
        text: 'みつばちが ぶーん。\nちょうちょが ひらひら。\n「いい におい! こんにちは」',
      },
      {
        art: A.scene(SKY.sunset, [A.soil(S), A.flower(150, S, 110, '#f2b84b', { face: false }), A.wind(180, 70), A.wind(220, 130),
          A.fluff(230, 95, 1.3, 15), A.fluff(280, 60, 1.2, -10), A.fluff(320, 110, 1.4, 20), A.fluff(360, 75, 1.1, 5), A.fluff(260, 150, 1.2, -15)]),
        text: 'やがて はなは たくさんの たねを つくりました。\nたねたちは かぜに のって ふわり ふわり。\nどこで めを だすのかな?',
      },
    ],
  };

  return [mike, mokumoku, tane];
})();
