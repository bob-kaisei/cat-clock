// 絵本のイラストを組み立てるための小さな部品（すべて SVG）。
// 画面は 400 x 300。各部品は (x, y) に置かれ、s で大きさを変えられる。
const A = (() => {
  const LINE = '#5a4636';
  const g = (x, y, s, inner) => `<g transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;
  let uid = 0;

  // そら（2色ならグラデーション）と部品をまとめて 1 まいの絵にする
  function scene(bg, parts) {
    const id = 'sky' + uid++;
    const [top, bottom] = Array.isArray(bg) ? bg : [bg, bg];
    return `<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
      `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>` +
      `<rect width="400" height="300" fill="url(#${id})"/>${parts.join('')}</svg>`;
  }

  // 決まった並びの「ばらばら」な数（毎回おなじ絵になるように）
  function rand(seed) {
    let v = seed;
    return () => (v = (v * 9301 + 49297) % 233280) / 233280;
  }

  const SKY = {
    night: ['#17224a', '#34437e'],
    day: ['#7cc8ff', '#d9f1ff'],
    rain: ['#8d9bad', '#cad3dd'],
    sunset: ['#ff9a76', '#ffe2a8'],
  };

  const ground = (color, y = 240) =>
    `<path d="M0 ${y} Q100 ${y - 16} 200 ${y} T400 ${y} V300 H0Z" fill="${color}"/>`;

  function soil(y = 200) {
    const r = rand(7);
    let stones = '';
    for (let i = 0; i < 14; i++) {
      stones += `<ellipse cx="${(r() * 400).toFixed(0)}" cy="${(y + 25 + r() * 70).toFixed(0)}" rx="${(3 + r() * 5).toFixed(1)}" ry="${(2 + r() * 3).toFixed(1)}" fill="#6e4529" opacity=".55"/>`;
    }
    return `<rect x="0" y="${y}" width="400" height="${300 - y}" fill="#8a5a3b"/>${stones}<rect x="0" y="${y - 6}" width="400" height="10" rx="4" fill="#6bbf59"/>`;
  }

  function grass(list, color = '#3f8f4f') {
    return list.map(([x, y]) =>
      `<path d="M${x} ${y} l-5 -12 M${x} ${y} l0 -15 M${x} ${y} l5 -12" stroke="${color}" stroke-width="3" stroke-linecap="round" fill="none"/>`
    ).join('');
  }

  function sun(x, y, r = 28) {
    let rays = '';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
      rays += `<line x1="${(c * (r + 8)).toFixed(1)}" y1="${(s * (r + 8)).toFixed(1)}" x2="${(c * (r + 20)).toFixed(1)}" y2="${(s * (r + 20)).toFixed(1)}"/>`;
    }
    return g(x, y, 1,
      `<g stroke="#f4a300" stroke-width="5" stroke-linecap="round">${rays}</g>` +
      `<circle r="${r}" fill="#ffc93c"/>` +
      `<circle cx="-8" cy="-4" r="3" fill="#7a4b00"/><circle cx="8" cy="-4" r="3" fill="#7a4b00"/>` +
      `<path d="M-9 6 q9 8 18 0" stroke="#7a4b00" stroke-width="2.5" fill="none" stroke-linecap="round"/>`);
  }

  function moon(x, y, r = 30) {
    return g(x, y, 1,
      `<circle r="${r * 1.9}" fill="#fff6c4" opacity=".12"/><circle r="${r * 1.4}" fill="#fff6c4" opacity=".2"/>` +
      `<circle r="${r}" fill="#fff1a0"/>` +
      `<circle cx="${-r * 0.3}" cy="${-r * 0.2}" r="${r * 0.18}" fill="#efd97a"/><circle cx="${r * 0.28}" cy="${r * 0.3}" r="${r * 0.12}" fill="#efd97a"/>`);
  }

  const star = (x, y, s = 1, color = '#fff3a8') =>
    g(x, y, s, `<polygon points="0,-10 2.9,-3.1 9.5,-3.1 4.1,1.2 5.9,8.1 0,4 -5.9,8.1 -4.1,1.2 -9.5,-3.1 -2.9,-3.1" fill="${color}"/>`);

  function stars(seed = 1, n = 14, maxY = 170) {
    const r = rand(seed);
    let out = '';
    for (let i = 0; i < n; i++) out += star((r() * 400).toFixed(0), (10 + r() * maxY).toFixed(0), 0.4 + r() * 0.6);
    return out;
  }

  const cloudShape = (color) =>
    `<g fill="${color}"><circle cx="-28" cy="0" r="18"/><circle cx="0" cy="-10" r="26"/><circle cx="28" cy="0" r="18"/><rect x="-46" y="0" width="92" height="18" rx="9"/></g>`;

  const cloud = (x, y, s = 1, color = '#ffffff') => g(x, y, s, cloudShape(color));

  const face = (cx, cy, color = '#7b8ca0') =>
    `<circle cx="${cx - 9}" cy="${cy}" r="3" fill="${color}"/><circle cx="${cx + 9}" cy="${cy}" r="3" fill="${color}"/>` +
    `<path d="M${cx - 6} ${cy + 7} q6 6 12 0" stroke="${color}" stroke-width="2.5" fill="none" stroke-linecap="round"/>` +
    `<circle cx="${cx - 16}" cy="${cy + 6}" r="4" fill="#ffc4cf" opacity=".8"/><circle cx="${cx + 16}" cy="${cy + 6}" r="4" fill="#ffc4cf" opacity=".8"/>`;

  // にこにこ顔の くも
  const cloudFace = (x, y, s = 1, color = '#ffffff') => g(x, y, s, cloudShape(color) + face(0, -2));

  function rabbitCloud(x, y, s = 1) {
    return g(x, y, s,
      `<g fill="#fff"><ellipse cx="-14" cy="-44" rx="9" ry="26" transform="rotate(-12 -14 -44)"/><ellipse cx="14" cy="-46" rx="9" ry="26" transform="rotate(10 14 -46)"/></g>` +
      `<g fill="#ffd9e0"><ellipse cx="-14" cy="-44" rx="4" ry="16" transform="rotate(-12 -14 -44)"/><ellipse cx="14" cy="-46" rx="4" ry="16" transform="rotate(10 14 -46)"/></g>` +
      cloudShape('#fff') + `<circle cx="50" cy="12" r="10" fill="#fff"/>` + face(0, -2));
  }

  function fishCloud(x, y, s = 1) {
    return g(x, y, s,
      `<g fill="#fff"><ellipse cx="0" cy="0" rx="48" ry="26"/><polygon points="40,0 74,-24 74,24"/><polygon points="-6,-22 14,-40 20,-20"/></g>` +
      `<circle cx="-26" cy="-6" r="4" fill="#7b8ca0"/><path d="M-44 6 q6 4 10 0" stroke="#7b8ca0" stroke-width="2.5" fill="none" stroke-linecap="round"/>` +
      `<path d="M-4 -14 q8 14 0 28 M10 -16 q8 16 0 32" stroke="#dce9f5" stroke-width="3" fill="none"/>`);
  }

  function bubbles(list) {
    return list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-width="2.5" opacity=".9"/>`).join('');
  }

  function rain(seed = 3, n = 40, x0 = 0, x1 = 400, y0 = 110, y1 = 260) {
    const r = rand(seed);
    let out = '<g stroke="#4f8fd0" stroke-width="3" stroke-linecap="round">';
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0);
      out += `<line x1="${x.toFixed(0)}" y1="${y.toFixed(0)}" x2="${(x - 4).toFixed(0)}" y2="${(y + 12).toFixed(0)}"/>`;
    }
    return out + '</g>';
  }

  function rainbow(cx, cy, r) {
    const colors = ['#e63946', '#f4a261', '#f6d743', '#6bbf59', '#4ea8de', '#5e60ce', '#9d4edd'];
    return colors.map((c, i) => {
      const rr = r - i * 9;
      return `<path d="M${cx - rr} ${cy} A${rr} ${rr} 0 0 1 ${cx + rr} ${cy}" stroke="${c}" stroke-width="9" fill="none"/>`;
    }).join('');
  }

  function tree(x, y, s = 1) {
    return g(x, y, s,
      `<rect x="-11" y="-95" width="22" height="95" rx="5" fill="#8b5a2b"/>` +
      `<g fill="#3f8f4f"><circle cx="0" cy="-125" r="46"/><circle cx="-38" cy="-98" r="32"/><circle cx="38" cy="-98" r="32"/></g>` +
      `<g fill="#57a865"><circle cx="-12" cy="-138" r="16"/><circle cx="22" cy="-110" r="12"/></g>`);
  }

  function house(x, y, s = 1, lit = true) {
    return g(x, y, s,
      `<rect x="-50" y="-80" width="100" height="80" fill="#e9c46a" stroke="${LINE}" stroke-width="2.5"/>` +
      `<polygon points="-64,-78 0,-130 64,-78" fill="#c0504d" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>` +
      `<rect x="-34" y="-62" width="28" height="26" fill="${lit ? '#ffe08a' : '#9fd3ff'}" stroke="${LINE}" stroke-width="2.5"/>` +
      `<path d="M-20 -62 V-36 M-34 -49 H-6" stroke="${LINE}" stroke-width="2"/>` +
      `<rect x="10" y="-50" width="24" height="50" rx="3" fill="#8b5a2b" stroke="${LINE}" stroke-width="2.5"/>` +
      `<circle cx="28" cy="-24" r="2.5" fill="#f6d743"/>`);
  }

  // ミケ（すわっている ねこ）。o.sleep で目をとじる、o.reach で手をのばす
  function cat(x, y, s = 1, o = {}) {
    const W = '#fffaf2', O = '#f4a261', K = '#3a3a3a';
    const st = `stroke="${LINE}" stroke-width="2.5"`;
    const eyes = o.sleep
      ? `<path d="M-12 -68 q4 4 8 0 M4 -68 q4 4 8 0" stroke="${LINE}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`
      : `<circle cx="-8" cy="-68" r="3.6" fill="${K}"/><circle cx="8" cy="-68" r="3.6" fill="${K}"/><circle cx="-7" cy="-69.5" r="1.2" fill="#fff"/><circle cx="9" cy="-69.5" r="1.2" fill="#fff"/>`;
    const arm = o.reach
      ? `<path d="M14 -42 L36 -94" stroke="${LINE}" stroke-width="12" stroke-linecap="round"/><path d="M14 -42 L36 -94" stroke="${W}" stroke-width="7.5" stroke-linecap="round"/>`
      : '';
    return g(x, y, s,
      `<path d="M20 -10 C52 -10 54 -48 38 -58" stroke="${LINE}" stroke-width="11" fill="none" stroke-linecap="round"/>` +
      `<path d="M20 -10 C52 -10 54 -48 38 -58" stroke="${O}" stroke-width="6.5" fill="none" stroke-linecap="round"/>` +
      `<ellipse cx="0" cy="-28" rx="26" ry="28" fill="${W}" ${st}/>` +
      `<ellipse cx="10" cy="-34" rx="10" ry="8" fill="${K}"/>` +
      `<ellipse cx="-11" cy="-2" rx="8" ry="4.5" fill="${W}" ${st}/><ellipse cx="11" cy="-2" rx="8" ry="4.5" fill="${W}" ${st}/>` +
      arm +
      `<polygon points="-20,-76 -16,-99 -3,-86" fill="${O}" ${st} stroke-linejoin="round"/>` +
      `<polygon points="20,-76 16,-99 3,-86" fill="${W}" ${st} stroke-linejoin="round"/>` +
      `<circle cx="0" cy="-66" r="22" fill="${W}" ${st}/>` +
      `<circle cx="-8" cy="-74" r="8" fill="${O}"/>` +
      eyes +
      `<polygon points="-3,-61 3,-61 0,-57.5" fill="#e76f51"/>` +
      `<path d="M0 -57.5 q-3 4 -7 2 M0 -57.5 q3 4 7 2" stroke="${LINE}" stroke-width="1.8" fill="none" stroke-linecap="round"/>` +
      `<path d="M-12 -60 h-14 M-12 -57 l-13 4 M12 -60 h14 M12 -57 l13 4" stroke="${LINE}" stroke-width="1.4" stroke-linecap="round"/>`);
  }

  // まるくなって ねむる ミケ
  function catCurl(x, y, s = 1) {
    const W = '#fffaf2', O = '#f4a261', K = '#3a3a3a';
    const st = `stroke="${LINE}" stroke-width="2.5"`;
    return g(x, y, s,
      `<ellipse cx="4" cy="-20" rx="44" ry="21" fill="${W}" ${st}/>` +
      `<ellipse cx="18" cy="-27" rx="12" ry="7" fill="${K}"/>` +
      `<polygon points="-46,-28 -48,-50 -36,-40" fill="${O}" ${st} stroke-linejoin="round"/>` +
      `<polygon points="-26,-40 -16,-54 -14,-36" fill="${W}" ${st} stroke-linejoin="round"/>` +
      `<circle cx="-30" cy="-24" r="18" fill="${W}" ${st}/>` +
      `<circle cx="-37" cy="-31" r="7" fill="${O}"/>` +
      `<path d="M-40 -23 q3.5 3.5 7 0 M-27 -23 q3.5 3.5 7 0" stroke="${LINE}" stroke-width="2.2" fill="none" stroke-linecap="round"/>` +
      `<polygon points="-32,-17 -28,-17 -30,-14.5" fill="#e76f51"/>` +
      `<path d="M46 -14 C40 8 -18 8 -42 -4" stroke="${LINE}" stroke-width="11" fill="none" stroke-linecap="round"/>` +
      `<path d="M46 -14 C40 8 -18 8 -42 -4" stroke="${O}" stroke-width="6.5" fill="none" stroke-linecap="round"/>`);
  }

  const zzz = (x, y) =>
    `<g fill="#fff3a8" font-family="sans-serif" font-weight="bold"><text x="${x}" y="${y}" font-size="16">z</text><text x="${x + 12}" y="${y - 14}" font-size="21">z</text><text x="${x + 28}" y="${y - 32}" font-size="27">Z</text></g>`;

  function puddle(x, y, s = 1, o = {}) {
    return g(x, y, s,
      `<ellipse rx="80" ry="20" fill="#3d5a8a" stroke="#6f8fc0" stroke-width="3"/>` +
      (o.moon ? `<ellipse cx="12" cy="0" rx="16" ry="8" fill="#fff1a0"/>` : '') +
      (o.ripple ? `<ellipse cx="12" cy="0" rx="30" ry="11" fill="none" stroke="#bcd0ef" stroke-width="2"/><ellipse cx="12" cy="0" rx="48" ry="15" fill="none" stroke="#bcd0ef" stroke-width="1.6" opacity=".6"/>` : ''));
  }

  function seed(x, y, s = 1, o = {}) {
    const eyes = o.awake
      ? `<circle cx="-4" cy="-1" r="1.8" fill="#3b2412"/><circle cx="4" cy="-1" r="1.8" fill="#3b2412"/>`
      : `<path d="M-6 -1 q2 2 4 0 M2 -1 q2 2 4 0" stroke="#3b2412" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
    return g(x, y, s,
      `<ellipse rx="14" ry="18" fill="#b07a45" stroke="#6b4423" stroke-width="2.5"/>` +
      `<ellipse cx="-5" cy="-8" rx="3" ry="5" fill="#d9a46b"/>` + eyes +
      `<path d="M-3 5 q3 3 6 0" stroke="#3b2412" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
  }

  const leaf = (x, y, dir) =>
    `<ellipse cx="${x + dir * 13}" cy="${y}" rx="14" ry="6" fill="#5cb85c" stroke="#2f7a3a" stroke-width="2" transform="rotate(${dir * -25} ${x + dir * 13} ${y})"/>`;

  // め・くき。n はくきに つく はっぱの かず
  function sprout(x, y, h, n = 0) {
    let leaves = '';
    for (let i = 0; i < n; i++) leaves += leaf(0, -h * (0.3 + 0.22 * i), i % 2 ? 1 : -1);
    return g(x, y, 1,
      `<path d="M0 0 V${-h}" stroke="#3f8f4f" stroke-width="5" stroke-linecap="round"/>` + leaves +
      `<ellipse cx="-9" cy="${-h - 4}" rx="10" ry="5" fill="#7ed37e" stroke="#2f7a3a" stroke-width="2" transform="rotate(-25 -9 ${-h - 4})"/>` +
      `<ellipse cx="9" cy="${-h - 4}" rx="10" ry="5" fill="#7ed37e" stroke="#2f7a3a" stroke-width="2" transform="rotate(25 9 ${-h - 4})"/>`);
  }

  function flower(x, y, h, color = '#ffcf33', o = {}) {
    let petals = '';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      petals += `<ellipse cx="${(Math.cos(a) * 16).toFixed(1)}" cy="${(-h + Math.sin(a) * 16).toFixed(1)}" rx="11" ry="11" fill="${color}" stroke="#d89a00" stroke-width="2"/>`;
    }
    const center = `<circle cx="0" cy="${-h}" r="12" fill="#8b5a2b"/>` +
      (o.face !== false ? `<circle cx="-4" cy="${-h - 2}" r="1.8" fill="#fff"/><circle cx="4" cy="${-h - 2}" r="1.8" fill="#fff"/><path d="M-4 ${-h + 4} q4 3 8 0" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>` : '');
    return g(x, y, 1,
      `<path d="M0 0 V${-h}" stroke="#3f8f4f" stroke-width="6" stroke-linecap="round"/>` +
      leaf(0, -h * 0.35, -1) + leaf(0, -h * 0.55, 1) + petals + center);
  }

  const smallFlower = (x, y, color) =>
    g(x, y, 1, `<path d="M0 0 V-16" stroke="#3f8f4f" stroke-width="3"/>` +
      [0, 72, 144, 216, 288].map((d) => `<circle cx="${(Math.cos((d * Math.PI) / 180) * 6).toFixed(1)}" cy="${(-18 + Math.sin((d * Math.PI) / 180) * 6).toFixed(1)}" r="5" fill="${color}"/>`).join('') +
      `<circle cx="0" cy="-18" r="3.5" fill="#ffe066"/>`);

  function bee(x, y, s = 1) {
    return g(x, y, s,
      `<ellipse cx="-4" cy="-14" rx="8" ry="12" fill="#e8f6ff" opacity=".9" stroke="#9bb" stroke-width="1.5"/>` +
      `<ellipse cx="6" cy="-13" rx="7" ry="10" fill="#e8f6ff" opacity=".9" stroke="#9bb" stroke-width="1.5"/>` +
      `<ellipse rx="16" ry="11" fill="#ffd23f" stroke="${LINE}" stroke-width="2"/>` +
      `<path d="M-4 -10 V10 M5 -10 V10" stroke="#333" stroke-width="4"/>` +
      `<circle cx="11" cy="-2" r="2" fill="#333"/><polygon points="-16,0 -22,-2 -22,2" fill="#333"/>`);
  }

  function butterfly(x, y, s = 1, color = '#ff8fab') {
    return g(x, y, s,
      `<g fill="${color}" stroke="${LINE}" stroke-width="2">` +
      `<ellipse cx="-11" cy="-8" rx="11" ry="13" transform="rotate(-20 -11 -8)"/><ellipse cx="11" cy="-8" rx="11" ry="13" transform="rotate(20 11 -8)"/>` +
      `<ellipse cx="-8" cy="9" rx="7" ry="8"/><ellipse cx="8" cy="9" rx="7" ry="8"/></g>` +
      `<circle cx="-11" cy="-9" r="3.5" fill="#fff" opacity=".8"/><circle cx="11" cy="-9" r="3.5" fill="#fff" opacity=".8"/>` +
      `<ellipse rx="3" ry="14" fill="#333"/><path d="M-1 -12 q-4 -10 -9 -12 M1 -12 q4 -10 9 -12" stroke="#333" stroke-width="1.6" fill="none"/>`);
  }

  // わたげの ついた たね
  function fluff(x, y, s = 1, rot = 0) {
    let hairs = '';
    for (let i = -3; i <= 3; i++) {
      const a = ((-90 + i * 22) * Math.PI) / 180;
      hairs += `<line x1="0" y1="-14" x2="${(Math.cos(a) * 11).toFixed(1)}" y2="${(-14 + Math.sin(a) * 11).toFixed(1)}"/>`;
    }
    return g(x, y, s, `<g transform="rotate(${rot})"><g stroke="#fff" stroke-width="1.6" stroke-linecap="round">${hairs}<line x1="0" y1="0" x2="0" y2="-14"/></g><ellipse rx="2.5" ry="4" fill="#8b5a2b"/></g>`);
  }

  const wind = (x, y) =>
    `<path d="M${x} ${y} q30 -12 60 0 t60 0" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>`;

  return {
    SKY, scene, ground, soil, grass, sun, moon, star, stars, cloud, cloudFace, rabbitCloud, fishCloud, bubbles,
    rain, rainbow, tree, house, cat, catCurl, zzz, puddle, seed, sprout, flower, smallFlower, bee, butterfly, fluff, wind,
  };
})();
