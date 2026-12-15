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
  const MAX_PAGES = 80;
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
      source: String(r.source || '').slice(0, 200),
      license: ['pd', 'perm', 'ccby', 'other'].includes(r.license) ? r.license : '',
      pages,
      cover,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
      hidden: !!r.hidden,
    };
  }
  const pageUrl = (p) => (p.url && /^(blob:|\/_blob\/)/.test(p.url) ? p.url : blobUrl(p.img)); // プレビューは まだ おくっていない がぞうも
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
    const ratio = await imgRatio(pageUrl(book.pages[0]));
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
      im.src = pageUrl(p);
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
  // 管理室（運営だけ。本棚からは リンクしない: #admin）
  // ================================================================
  const LICENSE = { pd: 'パブリックドメイン', perm: '作者の許可あり', ccby: 'CC BY', other: 'その他' };
  let ed = null;          // へんしゅう ちゅうの えほん
  let edDirty = false;
  let replaceKey = null;
  let posting = false;
  const admQ = $('#adm-q');
  const admF = $('#adm-f');

  function renderAdminGate() {
    const ok = !!(db && isAdmin);
    $('#admin-gate').hidden = ok;
    $('#admin-main').hidden = !ok;
  }

  // 確認が必要な点
  function warnings(b) {
    const w = [];
    if (!b.license) w.push('権利 未設定');
    if (!b.source) w.push('出典なし');
    if (!b.pages.some((p) => p.text)) w.push('本文なし');
    return w;
  }

  function renderAdmin() {
    if (!isAdmin) return;
    const all = books.slice().sort((a, b) => b.createdAt - a.createdAt);
    const pub = all.filter((b) => !b.hidden);
    $('#adm-stats').innerHTML = [
      ['公開中', pub.length + '冊'], ['非公開', (all.length - pub.length) + '冊'],
      ['ページ', all.reduce((n, b) => n + b.pages.length, 0) + '枚'],
      ['要確認', all.filter((b) => warnings(b).length).length + '冊'],
    ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    const q = admQ.value.trim().toLowerCase();
    const f = admF.value;
    const shown = all.filter((b) => (!q || [b.title, b.author, b.source].join(' ').toLowerCase().includes(q))
      && (f === 'all' || (f === 'pub' && !b.hidden) || (f === 'hid' && b.hidden) || (f === 'warn' && warnings(b).length)));
    $('#admin-books').innerHTML = shown.length ? shown.map((b) => {
      const w = warnings(b);
      return `
      <li class="row${b.hidden ? ' dim' : ''}" data-book="${esc(b.id)}">
        <img src="${coverUrl(b)}" alt="">
        <div>
          <h3><button type="button" class="linkish" data-b="edit">${esc(b.title)}</button></h3>
          <div class="meta"><span>作・絵 ${esc(b.author)}</span><span class="chip mint">${AGE[b.age]}</span><span>${b.pages.length}ページ</span><span>${fmtDate(b.createdAt)}</span>
            ${b.hidden ? '<span class="chip pink">非公開</span>' : ''}${b.license ? `<span>${LICENSE[b.license]}</span>` : ''}</div>
          ${w.length ? `<div class="warn">${w.map((x) => `<span class="chip butter">${x}</span>`).join('')}</div>` : ''}
          <div class="acts">
            <button class="btn small" data-b="edit">編集</button>
            <button class="btn small sky" data-b="read">プレビュー</button>
            <button class="btn small ghost" data-b="hide">${b.hidden ? '公開する' : '非公開にする'}</button>
            <button class="btn small danger" data-b="del">削除</button>
          </div>
        </div>
      </li>`;
    }).join('') : `<li class="note">${all.length ? '該当する絵本はありません。' : 'まだ絵本がありません。「絵本を追加」から登録してください。'}</li>`;
  }
  admQ.addEventListener('input', renderAdmin);
  admF.addEventListener('change', renderAdmin);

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
    const b = books.find((x) => x.id === btn.closest('[data-book]').dataset.book);
    if (!b) return;
    const ref = db.doc('books/' + b.id);
    const act = btn.dataset.b;
    try {
      if (act === 'read') { enterFullscreen(); openReader(b, { preview: true }); return; }
      if (act === 'edit') { openEditor(b); return; }
      if (act === 'hide') { btn.disabled = true; await ref.update({ hidden: !b.hidden }); toast(b.hidden ? '公開しました' : '非公開にしました'); }
      if (act === 'del') {
        if (!confirmTwice(btn, 'もう一度押すと削除')) return;
        btn.disabled = true;
        await ref.delete();
        toast('削除しました');
      }
    } catch {
      toast('うまくいきませんでした。もう一度試してください。', true);
      btn.disabled = false;
    }
  });

  // ---- へんしゅう がめん ----
  function showEditor(on) {
    $('#adm-list').hidden = on;
    $('#adm-edit').hidden = !on;
    window.scrollTo(0, 0);
  }

  function openEditor(b) {
    ed = b ? {
      id: b.id, createdAt: b.createdAt, cover: b.cover,
      pages: b.pages.map((p) => ({ key: newId('p'), img: p.img, file: null, url: blobUrl(p.img), text: p.text })),
    } : { id: null, createdAt: 0, cover: 0, pages: [] };
    edDirty = false;
    $('#ed-h').textContent = b ? '絵本を編集' : '新しい絵本';
    $('#f-title').value = b ? b.title : '';
    $('#f-author').value = b ? b.author : '';
    $('#f-age').value = b ? b.age : 'small';
    $('#f-license').value = b ? b.license : '';
    $('#f-source').value = b ? b.source : '';
    $('#f-summary').value = b ? b.summary : '';
    $('#f-public').checked = b ? !b.hidden : true;
    $('#f-rights').checked = !!b;
    $('#rights-wrap').hidden = !!b;
    $('#bulk-apply').closest('details').open = false;
    $('#post-progress').textContent = assets ? '' : 'アップロードの準備中…';
    renderPages();
    showEditor(true);
    $('#f-title').focus({ preventScroll: true });
  }

  function closeEditor() {
    if (ed) ed.pages.forEach((p) => { if (p.file) URL.revokeObjectURL(p.url); });
    ed = null;
    edDirty = false;
    showEditor(false);
    renderAdmin();
  }

  function renderPages() {
    $('#ed-count').textContent = ed.pages.length;
    $('#f-bulk').value = ed.pages.map((p) => p.text).join('\n---\n');
    $('#pages').innerHTML = ed.pages.map((p, i) => `
      <li class="pg${i === ed.cover ? ' is-cover' : ''}" data-key="${p.key}">
        <div class="pg-img"><img src="${esc(p.url)}" alt="${i + 1}ページ目">${p.file ? '<span class="pg-new">未保存</span>' : ''}</div>
        <label class="field"><span>${i + 1}ページ目の文（読み上げにも使います）</span><textarea data-text="${p.key}" maxlength="600">${esc(p.text)}</textarea></label>
        <div class="pg-tools">
          <button type="button" class="btn small ghost ${i === ed.cover ? 'on' : ''}" data-pg="cover" aria-pressed="${i === ed.cover}">${i === ed.cover ? '表紙' : '表紙にする'}</button>
          <button type="button" class="btn small ghost" data-pg="up" ${i === 0 ? 'disabled' : ''} aria-label="前へ">↑ 前へ</button>
          <button type="button" class="btn small ghost" data-pg="down" ${i === ed.pages.length - 1 ? 'disabled' : ''} aria-label="後ろへ">↓ 後ろへ</button>
          <button type="button" class="btn small ghost" data-pg="replace">画像を差し替え</button>
          <button type="button" class="btn small danger" data-pg="del">削除</button>
        </div>
      </li>`).join('');
  }

  $('#adm-new').addEventListener('click', () => openEditor(null));
  $('#ed-back').addEventListener('click', (e) => {
    if (edDirty && !confirmTwice(e.currentTarget, '保存せずに戻る')) return;
    closeEditor();
  });
  $('#adm-edit').addEventListener('input', (e) => {
    edDirty = true;
    const k = e.target.dataset.text;
    const p = k && ed.pages.find((x) => x.key === k);
    if (p) { p.text = e.target.value; $('#f-bulk').value = ed.pages.map((x) => x.text).join('\n---\n'); }
  });

  $('#pages').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pg]');
    if (!btn) return;
    const i = ed.pages.findIndex((x) => x.key === btn.closest('.pg').dataset.key);
    const coverKey = ed.pages[ed.cover] && ed.pages[ed.cover].key;
    const act = btn.dataset.pg;
    if (act === 'replace') { replaceKey = ed.pages[i].key; $('#f-replace').click(); return; }
    if (act === 'del' && !confirmTwice(btn, 'もう一度で削除')) return;
    edDirty = true;
    if (act === 'cover') { ed.cover = i; renderPages(); return; }
    if (act === 'up' && i > 0) [ed.pages[i - 1], ed.pages[i]] = [ed.pages[i], ed.pages[i - 1]];
    if (act === 'down' && i < ed.pages.length - 1) [ed.pages[i + 1], ed.pages[i]] = [ed.pages[i], ed.pages[i + 1]];
    if (act === 'del') { if (ed.pages[i].file) URL.revokeObjectURL(ed.pages[i].url); ed.pages.splice(i, 1); }
    ed.cover = Math.max(0, ed.pages.findIndex((x) => x.key === coverKey));
    renderPages();
    const moved = $(`.pg[data-key="${btn.closest('.pg') ? btn.closest('.pg').dataset.key : ''}"]`);
    if (moved && act !== 'del') moved.scrollIntoView({ block: 'nearest' });
  });

  const isImg = (f) => /^image\/(png|jpeg|webp|gif)$/.test(f.type);
  function addFiles(files) {
    const ok = [...files].filter(isImg).sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }));
    if (ok.length < files.length) toast('画像（PNG・JPEG・WebP・GIF）だけ追加できます', true);
    const room = MAX_PAGES - ed.pages.length;
    if (ok.length > room) toast(`ページは ${MAX_PAGES}枚までです`, true);
    ok.slice(0, Math.max(0, room)).forEach((file) => ed.pages.push({ key: newId('p'), img: null, file, url: URL.createObjectURL(file), text: '' }));
    if (ok.length) edDirty = true;
    renderPages();
  }
  const drop = $('#drop');
  $('#f-files').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });
  $('#f-replace').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    const p = ed && ed.pages.find((x) => x.key === replaceKey);
    if (!f || !p) return;
    if (!isImg(f)) { toast('画像（PNG・JPEG・WebP・GIF）を選んでください', true); return; }
    if (p.file) URL.revokeObjectURL(p.url);
    Object.assign(p, { file: f, url: URL.createObjectURL(f) });
    edDirty = true;
    renderPages();
  });

  $('#bulk-apply').addEventListener('click', () => {
    const parts = $('#f-bulk').value.split(/\n[ \t]*---[ \t]*\n/).map((t) => t.trim());
    if (parts.length > ed.pages.length) toast(`ページ数（${ed.pages.length}）より多い分は入りません（${parts.length}区切り）`, true);
    ed.pages.forEach((p, i) => { p.text = (parts[i] || '').slice(0, 600); });
    edDirty = true;
    renderPages();
    toast('ページに反映しました（まだ保存していません）');
  });

  function edBook() {
    return {
      id: ed.id || 'preview',
      title: $('#f-title').value.trim() || 'むだい',
      author: $('#f-author').value.trim(),
      pages: ed.pages.map((p) => ({ img: p.img, url: p.url, text: p.text.trim() })),
      cover: ed.cover,
    };
  }
  $('#ed-preview').addEventListener('click', () => {
    if (!ed.pages.length) { toast('ページの画像を追加してください', true); return; }
    enterFullscreen();
    openReader(edBook(), { preview: true });
  });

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

  $('#adm-edit').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (posting || !ed) return;
    const title = $('#f-title').value.trim();
    const author = $('#f-author').value.trim();
    if (!title) { toast('タイトルを入力してください', true); $('#f-title').focus(); return; }
    if (!author) { toast('作・絵を入力してください', true); $('#f-author').focus(); return; }
    if (!ed.pages.length) { toast('ページの画像を追加してください', true); return; }
    if (!$('#f-rights').checked) { toast('公開してよい作品かの確認にチェックしてください', true); return; }
    const toUpload = ed.pages.filter((p) => p.file);
    if (toUpload.length && !assets) { toast('アップロードの準備がまだです。少し待ってください', true); return; }

    posting = true;
    const btn = $('#post-submit');
    const prog = $('#post-progress');
    btn.disabled = true;
    try {
      for (let i = 0; i < toUpload.length; i++) {
        prog.textContent = `画像を送信中… ${i + 1} / ${toUpload.length}`;
        const p = toUpload[i];
        const res = await assets.upload(await shrink(p.file));
        URL.revokeObjectURL(p.url);
        Object.assign(p, { img: res.id, file: null, url: blobUrl(res.id) });
      }
      prog.textContent = '保存中…';
      const age = $('#f-age').value;
      const lic = $('#f-license').value;
      const doc = {
        title: title.slice(0, 60),
        author: author.slice(0, 40),
        age: AGE[age] ? age : 'small',
        summary: $('#f-summary').value.trim().slice(0, 200),
        source: $('#f-source').value.trim().slice(0, 200),
        license: LICENSE[lic] ? lic : '',
        pages: ed.pages.map((p) => ({ img: p.img, text: p.text.trim().slice(0, 600) })),
        cover: ed.cover,
        hidden: !$('#f-public').checked,
        updatedAt: Date.now(),
      };
      if (ed.id) await db.doc('books/' + ed.id).update(doc);
      else await db.doc('books/' + newId('b')).set({ ...doc, createdAt: Date.now() });
      toast(doc.hidden ? '保存しました（非公開）' : '保存しました。本棚に並んでいます');
      closeEditor();
    } catch (err) {
      const msg = err && err.code === 'unsupported_type' ? err.message
        : err && err.code === 'quota_exceeded' ? '保存できる容量がいっぱいです。'
          : '保存できませんでした。もう一度試してください。';
      toast(msg, true);
      renderPages(); // アップロード できた ぶんは のこす
    } finally {
      posting = false;
      btn.disabled = false;
      prog.textContent = '';
    }
  });
  window.addEventListener('beforeunload', (e) => { if (edDirty) e.preventDefault(); });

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
    if (isAdmin) claude.use('assets').then((a) => { assets = a; if (ed) $('#post-progress').textContent = ''; });
  }

  start();
}
