{
  // ================================================================
  // みんなの えほんだな
  // データ: books/<id>  ほんだなの えほん（うんえい だけが かく）
  // がぞう: assets（id を pages[].img に ほぞん）
  // こどもが みるのは ほんだな と よむ がめん だけ。#admin は うんえい よう。
  // ================================================================
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const AGE = { baby: '0〜2さい', small: '3〜5さい', big: '6さい〜' };
  const MAX_PAGES = 60;
  const READS_KEY = 'ehondana-reads-v2';
  const NEW_DAYS = 14;

  const blobUrl = (id) => (typeof id === 'string' && /^[\w.~:@+-]{1,200}$/.test(id) ? '/_blob/' + id : '');
  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fmtDate = (ms) => (typeof ms === 'number' && ms ? new Date(ms).toLocaleDateString('ja-JP') : '');

  // ---- じょうたい ----
  let db = null, user = null, assets = null, tts = null;
  let isAdmin = false;
  let books = [];
  let booksReady = false;
  const hasClaude = typeof window.claude === 'object' && window.claude && typeof window.claude.use === 'function';

  // ---- うけとった データを ととのえる（しんようしない） ----
  function normBook(id, raw) {
    const r = raw || {};
    const pages = (Array.isArray(r.pages) ? r.pages : [])
      .filter((p) => p && blobUrl(p.img))
      .slice(0, 120)
      .map((p) => ({ img: p.img, text: typeof p.text === 'string' ? p.text.slice(0, 600) : '' }));
    const cover = Number.isInteger(r.cover) && r.cover >= 0 && r.cover < pages.length ? r.cover : 0;
    return {
      id,
      title: String(r.title || 'むだい').slice(0, 60),
      author: String(r.author || '').slice(0, 40),
      age: AGE[r.age] ? r.age : 'small',
      summary: String(r.summary || '').slice(0, 200),
      pages,
      cover,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
      hidden: !!r.hidden,
    };
  }
  const coverUrl = (b) => (b.pages[b.cover] ? blobUrl(b.pages[b.cover].img) : '');

  // ---- よんだ しるし（この たんまつ だけ） ----
  const reads = () => { try { return JSON.parse(localStorage.getItem(READS_KEY)) || {}; } catch { return {}; } };
  const markRead = (id) => {
    const r = reads();
    r[id] = (r[id] || 0) + 1;
    try { localStorage.setItem(READS_KEY, JSON.stringify(r)); } catch { /* なくても よめる */ }
  };

  // ---- どこまで よんだか（この たんまつ だけ） ----
  const POS_KEY = 'ehondana-pos-v1';
  const posAll = () => { try { return JSON.parse(localStorage.getItem(POS_KEY)) || {}; } catch { return {}; } };
  const savePos = (id, i) => {
    const m = posAll();
    if (i > 0) m[id] = i; else delete m[id];
    try { localStorage.setItem(POS_KEY, JSON.stringify(m)); } catch { /* なくても よめる */ }
  };

  // ---- ねんれいで しぼる ----
  const AGE_KEY = 'ehondana-age-v1';
  let ageFilter = (() => { try { return localStorage.getItem(AGE_KEY) || 'all'; } catch { return 'all'; } })();

  let toastTimer = null;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('err', !!err);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3600);
  }

  // ================================================================
  // ほんだな
  // ================================================================
  // ---- すきな えほん（この たんまつ だけ） ----
  const FAV_KEY = 'ehondana-fav-v1';
  const favs = () => { try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; } catch { return []; } };
  const toggleFav = (id) => {
    const f = favs();
    const i = f.indexOf(id);
    if (i < 0) f.unshift(id); else f.splice(i, 1);
    try { localStorage.setItem(FAV_KEY, JSON.stringify(f)); } catch { /* なくても よめる */ }
    return i < 0;
  };

  // ---- ねる まえの 5さつ ----
  const NIGHT_KEY = 'ehondana-night-v1';
  const NIGHT_MAX = 3;
  let picking = null; // えらんでいる とちゅう: [id, …]（じぶんの ほんだな だけ）
  let night = null;   // よんでいる とちゅう: { ids, i }
  const lastNight = () => { try { return JSON.parse(localStorage.getItem(NIGHT_KEY)) || []; } catch { return []; } };

  function card(b, ctx) {
    const { r, pos, fresh, fav } = ctx;
    const sel = ctx.mine ? picking : null;
    const pick = sel ? sel.indexOf(b.id) : -1;
    const isFav = fav.includes(b.id);
    return `
      <li class="${pick >= 0 ? 'picked' : ''}"><button class="book" data-open="${esc(b.id)}" aria-label="${esc(b.title)}"${sel ? ` aria-pressed="${pick >= 0}"` : ''}>
        <span class="cv">
          <img src="${coverUrl(b)}" alt="" loading="lazy">
          ${sel ? (pick >= 0 ? `<span class="pick-no">${pick + 1}</span>` : '')
            : pos[b.id] ? '<span class="new cont">つづきから</span>' : fresh.has(b.id) && !r[b.id] ? '<span class="new">あたらしい</span>' : ''}
          ${!sel && r[b.id] ? '<span class="done">よんだ</span>' : ''}
        </span>
        <span class="nm">${esc(b.title)}</span>
      </button>${sel ? '' : `<button type="button" class="fav" data-fav="${esc(b.id)}" aria-pressed="${isFav}" aria-label="すき">${isFav ? '♥' : '♡'}</button>`}</li>`;
  }

  const shelfBooks = () => books.filter((b) => !b.hidden && b.pages.length).sort((a, b) => b.createdAt - a.createdAt);

  function renderShelf() {
    if (!booksReady) return;
    const now = Date.now();
    const all = shelfBooks();
    const fav = favs().filter((id) => all.some((b) => b.id === id));
    const ctx = {
      r: reads(), pos: posAll(), fav,
      // あたらしい しるしは、2しゅうかん いないの あたらしい 3さつ だけ
      fresh: new Set(all.filter((b) => now - b.createdAt < NEW_DAYS * 864e5).slice(0, 3).map((b) => b.id)),
    };
    // じぶんの ほんだな（♡ を おした えほん）
    if (picking) picking = picking.filter((id) => fav.includes(id));
    if (picking && !fav.length) picking = null;
    document.body.classList.toggle('picking', !!picking);
    $('#mine-msg').textContent = picking ? `よみたい えほんを ${NIGHT_MAX}さつ まで えらんでね` : 'すきな えほんが ならんでいるよ';
    $('#night-cta').hidden = !!picking || !fav.length;
    $('#mine-empty').hidden = !!fav.length;
    renderPickBar();
    $('#fav-shelf').innerHTML = fav.map((id) => card(all.find((b) => b.id === id), { ...ctx, mine: true })).join('');

    renderAgeChips(all);
    const shown = all.filter((b) => ageFilter === 'all' || b.age === ageFilter);
    $('#shelf-status').textContent = '';
    if (!shown.length) {
      $('#shelf').innerHTML = '<li class="empty">えほんは もうすぐ とどくよ。<br>たのしみに まっててね。</li>';
      return;
    }
    $('#shelf').innerHTML = shown.map((b) => card(b, ctx)).join('');
  }

  function renderAgeChips(all) {
    const el = $('#ages');
    const have = Object.keys(AGE).filter((k) => all.some((b) => b.age === k));
    if (have.length < 2) { el.hidden = true; ageFilter = 'all'; return; }
    if (ageFilter !== 'all' && !have.includes(ageFilter)) ageFilter = 'all';
    el.hidden = false;
    el.innerHTML = [['all', 'ぜんぶ'], ...have.map((k) => [k, AGE[k]])].map(([k, label]) =>
      `<button type="button" class="chip-btn" data-age="${k}" aria-pressed="${ageFilter === k}">${label}</button>`).join('');
  }
  $('#ages').addEventListener('click', (e) => {
    const b = e.target.closest('[data-age]');
    if (!b) return;
    ageFilter = b.dataset.age;
    try { localStorage.setItem(AGE_KEY, ageFilter); } catch { /* なくても いい */ }
    renderShelf();
  });

  // ---- えらぶ ばめん ----
  function renderPickBar() {
    const bar = $('#pick-bar');
    bar.hidden = !picking;
    if (!picking) return;
    const n = picking.length;
    $('#pick-msg').textContent = n ? `${n} / ${NIGHT_MAX} さつ` : 'えほんを タップしてね';
    $('#pick-go').disabled = !n;
    $('#pick-go').textContent = n ? `${n}さつ よむ` : 'よむ';
  }
  function startPick() {
    const ok = new Set(shelfBooks().map((b) => b.id));
    const fav = favs().filter((id) => ok.has(id));
    picking = lastNight().filter((id) => fav.includes(id)).slice(0, NIGHT_MAX); // まえと おなじ えほんを えらんで おく
    if (!picking.length && fav.length <= NIGHT_MAX) picking = fav.slice(); // すくなければ ぜんぶ
    renderShelf();
  }
  function stopPick() { picking = null; renderShelf(); }
  function pickAuto() {
    const ok = new Set(shelfBooks().map((b) => b.id));
    const all = favs().filter((id) => ok.has(id));
    if (picking.length >= Math.min(NIGHT_MAX, all.length)) picking = [];
    const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    picking = [...picking, ...shuffle(all.filter((id) => !picking.includes(id)))].slice(0, NIGHT_MAX);
    renderShelf();
  }
  function startNight() {
    if (!picking || !picking.length) return;
    try { localStorage.setItem(NIGHT_KEY, JSON.stringify(picking)); } catch { /* なくても よめる */ }
    night = { ids: picking.slice(), i: 0 };
    picking = null;
    renderShelf();
    enterFullscreen();
    location.hash = 'book-' + night.ids[0];
  }
  $('#night-go').addEventListener('click', startPick);
  $('#pick-cancel').addEventListener('click', stopPick);
  $('#pick-auto').addEventListener('click', pickAuto);
  $('#pick-go').addEventListener('click', startNight);

  // ひょうしが しかくに ちかい ときは いっぱいに ひろげる（よこながや たてながは ぜんぶ みせる）
  const fitCover = (e) => {
    const im = e.target;
    if (im.tagName !== 'IMG' || !im.naturalWidth) return;
    const r = im.naturalHeight / im.naturalWidth;
    im.classList.toggle('fill', r > 0.8 && r < 1.3);
  };
  $('#shelf').addEventListener('load', fitCover, true);
  $('#fav-shelf').addEventListener('load', fitCover, true);

  function onShelfClick(e) {
    const f = e.target.closest('[data-fav]');
    if (f) {
      const on = toggleFav(f.dataset.fav);
      renderShelf();
      if (on) toast('すきな えほんに いれたよ');
      return;
    }
    const b = e.target.closest('[data-open]');
    if (!b) return;
    const id = b.dataset.open;
    if (picking && e.currentTarget.id === 'fav-shelf') {
      const i = picking.indexOf(id);
      if (i >= 0) picking.splice(i, 1);
      else if (picking.length >= NIGHT_MAX) { toast(`${NIGHT_MAX}さつ まで だよ`); return; }
      else picking.push(id);
      renderShelf();
      return;
    }
    night = null;
    enterFullscreen();
    location.hash = 'book-' + id;
  }
  $('#shelf').addEventListener('click', onShelfClick);
  $('#fav-shelf').addEventListener('click', onShelfClick);


  // ================================================================
  // ルーティング（#admin, #book-<id>）
  // ================================================================
  let pushedBook = false;

  let curView = 'shelf';
  function showView(name) {
    if (name !== curView) window.scrollTo(0, 0);
    curView = name;
    $('#view-shelf').hidden = name !== 'shelf';
    $('#view-mine').hidden = name !== 'mine';
    $('#topnav').hidden = name === 'admin';
    document.querySelectorAll('#topnav a').forEach((a) => {
      if (a.dataset.nav === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $('#view-admin').hidden = name !== 'admin';
  }

  function route() {
    const h = location.hash.slice(1);
    if (h.startsWith('book-')) {
      if (!$('#view-admin').hidden) showView('shelf'); // ほんを とじたら もとの たなに もどる
      const b = books.find((x) => x.id === h.slice(5) && !x.hidden);
      if (night && night.ids[night.i] !== (b && b.id)) night = null; // もどる・すすむで ほかの ほんに いったら おわり
      if (b) openReader(b, {});
      else if (booksReady) { closeReader(true); history.replaceState(null, '', location.pathname + location.search); }
      return;
    }
    closeReader(true);
    if (h !== 'mine' && picking) { picking = null; renderShelf(); }
    showView(h === 'admin' || h === 'mine' ? h : 'shelf');
    if (h === 'admin') renderAdminGate();
  }
  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#book-')) pushedBook = true;
    route();
  });

  // ================================================================
  // よむ がめん（ぜんがめん・みひらき・ひだり/みぎ タップで めくる）
  // ================================================================
  const reader = $('#reader');
  const host = $('#book-host');
  const menu = $('#r-menu');
  const endEl = $('#r-end');
  let rb = null, flip = null, rPreview = false, lastFocus = null, endShown = false;
  let narrate = false, voiceToken = 0, voiceTimer = null, menuTimer = null;

  // ぜんがめん（タップの なかで よぶ）
  function enterFullscreen() {
    const el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}))
      .catch(() => {});
  }
  function exitFullscreen() {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  const imgRatio = (url) => new Promise((res) => {
    const im = new Image();
    const t = setTimeout(() => res(0.75), 5000);
    im.onload = () => { clearTimeout(t); res(im.naturalWidth ? im.naturalHeight / im.naturalWidth : 0.75); };
    im.onerror = () => { clearTimeout(t); res(0.75); };
    im.src = url;
  });

  async function openReader(book, { preview = false } = {}) {
    if (rb && rb.id === book.id && !reader.hidden) return;
    if (reader.hidden) lastFocus = document.activeElement;
    stopVoice();
    rb = book;
    rPreview = preview;
    endShown = false;
    endEl.hidden = true;
    menu.hidden = true;
    $('#r-title').textContent = book.title + (preview ? '（したみ）' : '');
    $('#r-end-by').textContent = book.author ? 'さく・え ' + book.author : '';
    host.replaceChildren();
    reader.hidden = false;
    document.body.classList.add('reading');
    $('#z-next').focus({ preventScroll: true });
    const ratio = await imgRatio(blobUrl(book.pages[0].img));
    if (rb !== book) return;
    // ぶんが ある ほんは、えの したに もじの ばしょを ぶん たかく する
    const hasText = book.pages.some((p) => p.text);
    const inNight = night && night.ids[night.i] === book.id; // ねる まえは いつも はじめから
    const saved = preview || inNight ? 0 : (posAll()[book.id] || 0);
    const start = saved > 0 && saved < book.pages.length - 1 ? saved : 0;
    buildFlip(book, Math.min(2.4, Math.max(0.4, ratio) + (hasText ? 0.34 : 0)), start);
    showHints();
  }

  let pageRatio = 0.75;

  // がめんに ぴったり はいる おおきさを けいさん（よこなら みひらき、たてなら 1ページ）
  function layout() {
    const w = host.clientWidth, h = host.clientHeight;
    const spread = w > h;
    const pw = Math.floor(Math.min(spread ? w / 2 : w, h / pageRatio));
    return { spread, pw, ph: Math.floor(pw * pageRatio) };
  }

  function buildFlip(book, ratio, startPage = 0) {
    destroyFlip();
    pageRatio = ratio;
    const { spread, pw, ph } = layout();
    const el = document.createElement('div');
    el.className = 'pf';
    el.style.width = (spread ? pw * 2 : pw) + 'px';
    el.style.height = ph + 'px';
    host.replaceChildren(el);
    const pages = book.pages.map((p, i) => {
      const d = document.createElement('div');
      d.className = 'pf-page';
      if (i === 0) d.dataset.density = 'hard';
      const im = document.createElement('img');
      im.src = blobUrl(p.img);
      im.alt = `${i + 1}ページめ`;
      im.draggable = false;
      const inner = document.createElement('div');
      inner.className = 'pf-in';
      inner.append(im);
      if (p.text) {
        const t = document.createElement('p');
        t.className = 'pf-text';
        t.textContent = p.text;
        inner.append(t);
      }
      d.append(inner);
      el.append(d);
      return d;
    });
    if (window.St && window.St.PageFlip) {
      flip = new window.St.PageFlip(el, {
        width: pw, height: ph, size: 'fixed', startPage,
        showCover: true, usePortrait: !spread, autoSize: false,
        useMouseEvents: false, mobileScrollSupport: false, showPageCorners: false,
        flippingTime: 750, maxShadowOpacity: 0.35,
      });
      flip.loadFromHTML(pages);
      flip.on('flip', onFlip);
    } else {
      flip = simpleFlip(el, pages); // ライブラリが よめない ときの かんたん ひょうじ
      flip.turnToPage(startPage);
    }
    flip.spread = spread;
    flip.pw = pw;
    updateIndicator();
  }

  // まわしたり おおきさが かわったら つくりなおす（ページは そのまま）
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!rb || !flip) return;
      const { spread, pw } = layout();
      if (spread === flip.spread && Math.abs(pw - flip.pw) < 4) return;
      buildFlip(rb, pageRatio, flip.getCurrentPageIndex());
    }, 180);
  });

  function simpleFlip(el, pages) {
    let i = 0;
    el.classList.add('simple');
    const show = () => pages.forEach((p, k) => { p.hidden = k !== i; });
    show();
    return {
      flipNext() { if (i < pages.length - 1) { i++; show(); onFlip(); } },
      flipPrev() { if (i > 0) { i--; show(); onFlip(); } },
      turnToPage(k) { i = k; show(); },
      getCurrentPageIndex: () => i,
      getOrientation: () => 'portrait',
      spread: false,
      destroy() {},
    };
  }

  function destroyFlip() {
    if (flip) { try { flip.destroy(); } catch { /* もう ない */ } }
    flip = null;
  }

  // いま みえている ページの ばんごう
  function visible() {
    if (!flip || !rb) return [];
    const i = flip.getCurrentPageIndex();
    if (flip.getOrientation() === 'portrait' || i === 0) return [i];
    return [i, i + 1].filter((k) => k < rb.pages.length);
  }
  const atLast = () => visible().includes(rb.pages.length - 1);

  function updateIndicator() {
    if (!rb) return;
    const v = visible();
    $('#r-pos').textContent = v.length ? `${v.map((k) => k + 1).join('-')} / ${rb.pages.length}` : '';
  }

  function onFlip() {
    updateIndicator();
    if (rb && !rPreview && flip) savePos(rb.id, flip.getCurrentPageIndex());
    if (narrate) speakVisible();
  }

  function next() {
    if (!flip || endShown) return;
    stopVoice();
    if (atLast()) showEnd(true); else flip.flipNext();
  }
  function prev() {
    if (!flip) return;
    stopVoice();
    if (endShown) { showEnd(false); return; }
    flip.flipPrev();
  }

  function showEnd(on) {
    endShown = on;
    endEl.hidden = !on;
    if (on) {
      if (!rPreview) { markRead(rb.id); savePos(rb.id, 0); renderShelf(); }
      const n = night && night.ids[night.i] === rb.id ? night : null;
      const more = n && n.i < n.ids.length - 1;
      const last = n && !more;
      const bye = last && n.ids.length > 1;
      $('#r-end-title').textContent = bye ? 'おやすみなさい' : 'おしまい';
      $('#r-end-title').classList.toggle('long', bye);
      $('#r-end-night').hidden = !n || n.ids.length < 2;
      if (n) $('#r-end-night').innerHTML = n.ids.map((_, k) => `<span class="${k <= n.i ? 'on' : ''}"></span>`).join('')
        + `<b>${n.i + 1} / ${n.ids.length}</b>`;
      $('#r-again').hidden = !!more || bye; // さいごは しずかに おわる
      $('#r-next').hidden = !more;
      $('#r-back').textContent = more ? 'ここで おしまい' : last ? 'ほんだなに もどる' : 'ほかの えほんを よむ';
      $(more ? '#r-next' : bye ? '#r-back' : '#r-again').focus({ preventScroll: true });
      if (narrate) { say('おしまい').catch(() => {}); setNarrate(false, true); }
    }
  }

  function closeReader(fromRoute) {
    if (reader.hidden) return;
    stopVoice();
    setNarrate(false, true);
    destroyFlip();
    host.replaceChildren();
    reader.hidden = true;
    document.body.classList.remove('reading');
    exitFullscreen();
    rb = null;
    night = null;
    renderShelf(); // 「つづきから」を すぐ だす
    if (!fromRoute && location.hash.startsWith('#book-')) {
      if (pushedBook) history.back();
      else history.replaceState(null, '', location.pathname + location.search);
    }
    pushedBook = false;
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }

  // ---- ひだり/みぎ タップ・スワイプ ----
  let px = null, swiped = false;
  [['#z-prev', prev], ['#z-next', next]].forEach(([sel, fn]) => {
    const z = $(sel);
    z.addEventListener('pointerdown', (e) => { px = e.clientX; swiped = false; });
    z.addEventListener('pointerup', (e) => {
      if (px === null) return;
      const dx = e.clientX - px;
      px = null;
      if (Math.abs(dx) > 40) { swiped = true; if (dx < 0) next(); else prev(); }
    });
    z.addEventListener('click', () => { if (swiped) { swiped = false; return; } fn(); });
  });
  document.addEventListener('keydown', (e) => {
    if (reader.hidden) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') prev();
    else if (e.key === 'Escape' && !document.fullscreenElement) closeReader(false);
  });

  // ---- かくれ メニュー（うえの まんなかを タップ） ----
  function showMenu(on) {
    clearTimeout(menuTimer);
    menu.hidden = !on;
    if (on) { updateIndicator(); menuTimer = setTimeout(() => showMenu(false), 5000); }
  }
  $('#r-handle').addEventListener('click', () => showMenu(menu.hidden));
  menu.addEventListener('pointerdown', () => showMenu(true));
  $('#r-close').addEventListener('click', () => closeReader(false));
  $('#r-full').addEventListener('click', () => (document.fullscreenElement ? exitFullscreen() : enterFullscreen()));
  $('#r-back').addEventListener('click', () => closeReader(false));
  $('#r-next').addEventListener('click', () => {
    if (!night) return;
    night.i++;
    const b = books.find((x) => x.id === night.ids[night.i] && !x.hidden);
    if (!b) { closeReader(false); return; }
    history.replaceState(null, '', '#book-' + b.id);
    openReader(b, {});
  });
  $('#r-again').addEventListener('click', () => { showEnd(false); if (flip) flip.turnToPage(0); updateIndicator(); });

  // さいしょの あんない（タップの ばしょ・よこむき）
  function showHints() {
    const h = $('#r-hint');
    let seen = false;
    try { seen = !!localStorage.getItem('ehondana-hint'); localStorage.setItem('ehondana-hint', '1'); } catch { /* なくても よい */ }
    const portrait = matchMedia('(orientation: portrait) and (max-width: 900px)').matches;
    h.classList.toggle('taps', !seen);
    h.classList.toggle('rotate', portrait);
    h.hidden = seen && !portrait;
    setTimeout(() => { h.hidden = true; }, 3200);
  }

  // ---- よみきかせ: Claude の こえ（tts）、なければ たんまつの よみあげ ----
  const canDeviceSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const voiceBtn = $('#r-voice');

  function say(text) {
    if (tts) return tts.speak(text, { rate: 0.9 });
    if (!canDeviceSpeak) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = 0.9;
      const ja = speechSynthesis.getVoices().find((v) => /^ja/i.test(v.lang));
      if (ja) u.voice = ja;
      u.onend = resolve;
      u.onerror = reject;
      speechSynthesis.speak(u);
    });
  }

  function stopVoice() {
    voiceToken++;
    clearTimeout(voiceTimer);
    try { if (tts) tts.stop(); } catch { /* しずかに */ }
    if (canDeviceSpeak) speechSynthesis.cancel();
  }

  async function speakVisible() {
    const token = ++voiceToken;
    if (!rb || !flip) return;
    const text = visible().map((k) => rb.pages[k].text.replace(/[「」『』]/g, '').trim()).filter(Boolean).join('\n');
    if (text) {
      try { await say(text); } catch (e) {
        if (e && e.code === 'not_granted') { tts = null; setupVoice(); }
      }
    }
    if (token !== voiceToken || !narrate) return;
    voiceTimer = setTimeout(() => { if (token === voiceToken && narrate) next(); }, text ? 1300 : 4500);
  }

  function setNarrate(on, quiet) {
    narrate = on;
    voiceBtn.setAttribute('aria-pressed', String(on));
    voiceBtn.textContent = on ? 'とめる' : 'よんで';
    if (quiet) return;
    if (on) { showMenu(false); speakVisible(); } else stopVoice();
  }
  voiceBtn.addEventListener('click', () => setNarrate(!narrate));
  function setupVoice() { voiceBtn.hidden = !(tts || canDeviceSpeak); }
  setupVoice();

  // ================================================================
  // かんりしつ（うんえい だけ）
  // ================================================================
  let adminTab = 'books';
  let editing = null;
  let adminDirty = false;
  let draft = [];      // { key, file, url, text }
  let draftCover = 0;
  let posting = false;

  function renderAdminGate() {
    const ok = !!(db && isAdmin);
    $('#admin-gate').hidden = ok;
    $('#admin-main').hidden = !ok;
    if (ok && !assets) $('#post-progress').textContent = 'アップロードの じゅんびちゅう…';
    else if (ok) $('#post-progress').textContent = '';
  }

  document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => {
    adminTab = t.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-pressed', String(x === t)));
    $('#admin-books').hidden = adminTab !== 'books';
    $('#post-form').hidden = adminTab !== 'add';
  }));

  // ---- えほんを ついか ----
  function addFiles(files) {
    const ok = [...files].filter((f) => /^image\/(png|jpeg|webp|gif)$/.test(f.type))
      .sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }));
    if (ok.length < files.length) toast('がぞう（PNG・JPEG・WebP・GIF）だけ えらべます', true);
    const room = MAX_PAGES - draft.length;
    if (ok.length > room) toast(`ページは ${MAX_PAGES}まいまでです`, true);
    ok.slice(0, Math.max(0, room)).forEach((file) => draft.push({ key: newId('p'), file, url: URL.createObjectURL(file), text: '' }));
    renderDraft();
  }

  function renderDraft() {
    $('#pages').innerHTML = draft.map((p, i) => `
      <li class="pg" data-key="${p.key}">
        <div class="pg-img"><img src="${p.url}" alt="${i + 1}ページめ"></div>
        <label class="field"><span>よみあげる ぶん（なくても OK）</span><textarea data-text="${p.key}" maxlength="600">${esc(p.text)}</textarea></label>
        <div class="pg-tools">
          <button type="button" class="btn small ghost ${i === draftCover ? 'on' : ''}" data-pg="cover" aria-pressed="${i === draftCover}">ひょうし</button>
          <button type="button" class="btn small ghost" data-pg="up" ${i === 0 ? 'disabled' : ''}>まえへ</button>
          <button type="button" class="btn small ghost" data-pg="down" ${i === draft.length - 1 ? 'disabled' : ''}>うしろへ</button>
          <button type="button" class="btn small danger" data-pg="del">けす</button>
        </div>
      </li>`).join('');
  }

  $('#pages').addEventListener('input', (e) => {
    const k = e.target.dataset.text;
    const p = k && draft.find((x) => x.key === k);
    if (p) p.text = e.target.value;
  });
  $('#pages').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pg]');
    if (!btn) return;
    const i = draft.findIndex((x) => x.key === btn.closest('.pg').dataset.key);
    const coverKey = draft[draftCover] && draft[draftCover].key;
    const act = btn.dataset.pg;
    if (act === 'cover') { draftCover = i; renderDraft(); return; }
    if (act === 'up' && i > 0) [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]];
    if (act === 'down' && i < draft.length - 1) [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]];
    if (act === 'del') { URL.revokeObjectURL(draft[i].url); draft.splice(i, 1); }
    draftCover = Math.max(0, draft.findIndex((x) => x.key === coverKey));
    renderDraft();
  });

  const drop = $('#drop');
  $('#f-files').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });

  // おおきすぎる がぞうを ちいさく（ながい へん 2000px・JPEG）
  async function shrink(file) {
    if (file.type === 'image/gif') return file;
    try {
      const bmp = await createImageBitmap(file);
      const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
      if (s === 1 && file.size < 1200 * 1024) return file;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s);
      c.height = Math.round(bmp.height * s);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
      return blob || file;
    } catch { return file; }
  }

  $('#post-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (posting) return;
    const title = $('#f-title').value.trim();
    const author = $('#f-author').value.trim();
    if (!title) { toast('タイトルを いれてね', true); $('#f-title').focus(); return; }
    if (!author) { toast('さく・え を いれてね', true); $('#f-author').focus(); return; }
    if (!draft.length) { toast('ページの がぞうを えらんでね', true); return; }
    if (!$('#f-rights').checked) { toast('きょかの かくにんに チェックしてね', true); return; }
    if (!assets) { toast('アップロードの じゅんびが まだです。すこし まってね', true); return; }

    posting = true;
    const btn = $('#post-submit');
    const prog = $('#post-progress');
    btn.disabled = true;
    try {
      const pages = [];
      for (let i = 0; i < draft.length; i++) {
        prog.textContent = `がぞうを おくっています… ${i + 1} / ${draft.length}`;
        const res = await assets.upload(await shrink(draft[i].file));
        pages.push({ img: res.id, text: draft[i].text.trim().slice(0, 600) });
      }
      prog.textContent = 'ほぞん しています…';
      const age = $('#f-age').value;
      await db.doc('books/' + newId('b')).set({
        title: title.slice(0, 60),
        author: author.slice(0, 40),
        age: AGE[age] ? age : 'small',
        summary: $('#f-summary').value.trim().slice(0, 200),
        pages,
        cover: draftCover,
        createdAt: Date.now(),
        hidden: false,
      });
      toast('ほんだなに ならべました');
      draft.forEach((p) => URL.revokeObjectURL(p.url));
      draft = [];
      draftCover = 0;
      $('#post-form').reset();
      renderDraft();
      document.querySelector('[data-tab="books"]').click();
    } catch (err) {
      const msg = err && err.code === 'unsupported_type' ? err.message
        : err && err.code === 'quota_exceeded' ? 'ほぞんできる りょうが いっぱいです。'
          : 'ならべられませんでした。もういちど ためしてね。';
      toast(msg, true);
    } finally {
      posting = false;
      btn.disabled = false;
      prog.textContent = '';
    }
  });

  // ---- ほんだなの えほん ----
  function typing(list) {
    const a = document.activeElement;
    return a && list.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  }

  function renderAdmin() {
    if (!isAdmin) return;
    const list = $('#admin-books');
    if (typing(list)) { adminDirty = true; return; }
    adminDirty = false;
    $('#b-count').textContent = books.length;
    const all = books.slice().sort((a, b) => b.createdAt - a.createdAt);
    list.innerHTML = all.length ? all.map((b) => `
      <li class="row${b.hidden ? ' dim' : ''}" data-book="${esc(b.id)}">
        <img src="${coverUrl(b)}" alt="">
        <div>
          <h3>${esc(b.title)}</h3>
          <div class="meta"><span>さく・え ${esc(b.author)}</span><span class="chip mint">${AGE[b.age]}</span><span>${b.pages.length}ページ</span><span>${fmtDate(b.createdAt)}</span>${b.hidden ? '<span class="chip pink">かくしています</span>' : ''}</div>
          <div class="acts">
            <button class="btn small sky" data-b="read">よむ</button>
            <button class="btn small ghost" data-b="edit">へんしゅう</button>
            <button class="btn small ghost" data-b="hide">${b.hidden ? 'ほんだなに だす' : 'かくす'}</button>
            <button class="btn small danger" data-b="del">けす</button>
          </div>
          ${editing === b.id ? `<div class="edit">
            <label class="field span2"><span>タイトル</span><input data-e="title" maxlength="60" value="${esc(b.title)}"></label>
            <label class="field"><span>さく・え</span><input data-e="author" maxlength="40" value="${esc(b.author)}"></label>
            <label class="field"><span>ねんれい</span><select data-e="age">${Object.entries(AGE).map(([k, v]) => `<option value="${k}"${k === b.age ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
            <label class="field span2"><span>しょうかい</span><textarea data-e="summary" maxlength="200">${esc(b.summary)}</textarea></label>
            <div class="acts span2"><button class="btn small mint" data-b="save">ほぞん</button><button class="btn small ghost" data-b="cancel">やめる</button></div>
          </div>` : ''}
        </div>
      </li>`).join('') : '<li class="note">まだ えほんが ありません。「えほんを ついか」から ならべてね。</li>';
  }
  document.addEventListener('focusout', () => { setTimeout(() => { if (adminDirty) renderAdmin(); }, 0); });

  // ボタンを 2かい おすと じっこう（confirm() の かわり）
  function confirmTwice(btn, label) {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1';
    const old = btn.textContent;
    btn.textContent = label;
    setTimeout(() => { if (document.contains(btn)) { delete btn.dataset.armed; btn.textContent = old; } }, 4000);
    return false;
  }

  $('#admin-books').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-b]');
    if (!btn) return;
    const row = btn.closest('[data-book]');
    const b = books.find((x) => x.id === row.dataset.book);
    if (!b) return;
    const ref = db.doc('books/' + b.id);
    const act = btn.dataset.b;
    try {
      if (act === 'read') { enterFullscreen(); openReader(b, { preview: true }); return; }
      if (act === 'edit') { editing = b.id; renderAdmin(); return; }
      if (act === 'cancel') { editing = null; adminDirty = false; renderAdmin(); return; }
      if (act === 'save') {
        const val = (k) => row.querySelector(`[data-e="${k}"]`).value.trim();
        const age = val('age');
        const patch = { title: val('title').slice(0, 60) || b.title, author: val('author').slice(0, 40), age: AGE[age] ? age : b.age, summary: val('summary').slice(0, 200) };
        editing = null;
        adminDirty = false;
        await ref.update(patch);
        toast('ほぞん しました');
      }
      if (act === 'hide') { btn.disabled = true; await ref.update({ hidden: !b.hidden }); toast(b.hidden ? 'ほんだなに だしました' : 'かくしました'); }
      if (act === 'del') {
        if (!confirmTwice(btn, 'ほんとうに けす？')) return;
        btn.disabled = true;
        await ref.delete();
        toast('けしました');
      }
    } catch {
      toast('うまく いきませんでした。もういちど ためしてね。', true);
      btn.disabled = false;
    }
  });

  // ================================================================
  // はじまり
  // ================================================================
  async function start() {
    route();
    if (!hasClaude) {
      $('#shelf-status').textContent = 'この ページを Claude の アーティファクトとして ひらくと、えほんが よめます。';
      renderAdminGate();
      return;
    }
    const slow = setTimeout(() => { $('#shelf-status').textContent = 'もうすこし まってね…'; }, 10000);

    [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db) {
      clearTimeout(slow);
      $('#shelf-status').textContent = 'サインインすると、えほんが よめます。';
      renderAdminGate();
      return;
    }

    db.collection('books').onSnapshot((snap) => {
      if (!snap.metadata.fromCache || snap.size) { clearTimeout(slow); booksReady = true; }
      books = snap.docs.map((d) => normBook(d.id, d.data()));
      renderShelf();
      renderAdmin();
      if (location.hash.startsWith('#book-')) route();
    }, () => {
      clearTimeout(slow);
      $('#shelf-status').textContent = 'えほんを よみこめませんでした。あとで また ひらいてね。';
    });

    if (user) isAdmin = await user.canEdit().catch(() => false);
    renderAdminGate();
    renderAdmin();
    claude.use('tts').then((t) => { tts = t; setupVoice(); });
    if (isAdmin) claude.use('assets').then((a) => { assets = a; renderAdminGate(); });
  }

  start();
}
