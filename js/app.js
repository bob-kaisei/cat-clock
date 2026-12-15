{
  // ================================================================
  // みんなの えほんだな
  // データ: books/<id>        こうかいちゅうの えほん（かんりしゃだけが かく）
  //         subs/<userId>     ひとりずつの とうこう { items: [...] }
  // がぞう: assets（id を pages[].img に ほぞん）
  // ================================================================
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const AGE = { baby: '0〜2さい', small: '3〜5さい', big: '6さい〜' };
  const MAX_PAGES = 40;
  const READS_KEY = 'ehondana-reads-v2';
  const NEW_DAYS = 14;

  const blobUrl = (id) => (typeof id === 'string' && /^[\w.~:@+-]{1,200}$/.test(id) ? '/_blob/' + id : '');
  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fmtDate = (ms) => (typeof ms === 'number' ? new Date(ms).toLocaleDateString('ja-JP') : '');

  // ---- じょうたい ----
  let db = null, user = null, assets = null, tts = null;
  let uid = null, isAdmin = false, canWrite = null;
  let books = [];          // ほんだなの えほん（かくしたものも ふくむ）
  let booksReady = false;
  let subs = [];           // かんりしゃ: みんなの とうこう
  let mine = [];           // じぶんの とうこう
  let names = {};          // userId -> なまえ
  let ageFilter = '';
  const hasClaude = typeof window.claude === 'object' && window.claude && typeof window.claude.use === 'function';

  // ---- うけとった データを ととのえる（しんようしない） ----
  function normBook(id, raw) {
    const r = raw || {};
    const pages = (Array.isArray(r.pages) ? r.pages : [])
      .filter((p) => p && blobUrl(p.img))
      .slice(0, 80)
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
      submitter: typeof r.submitter === 'string' ? r.submitter : null,
      status: ['pending', 'approved', 'returned'].includes(r.status) ? r.status : 'pending',
      note: String(r.note || '').slice(0, 300),
    };
  }
  const coverUrl = (b) => (b.pages[b.cover] ? blobUrl(b.pages[b.cover].img) : '');

  // ---- よんだ かいすう（この たんまつ だけ） ----
  const reads = () => { try { return JSON.parse(localStorage.getItem(READS_KEY)) || {}; } catch { return {}; } };
  const markRead = (id) => {
    const r = reads();
    r[id] = (r[id] || 0) + 1;
    try { localStorage.setItem(READS_KEY, JSON.stringify(r)); } catch { /* なくても よめる */ }
  };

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
  function renderShelf() {
    const list = $('#shelf');
    const status = $('#shelf-status');
    if (!booksReady) return;
    const r = reads();
    const now = Date.now();
    const shown = books
      .filter((b) => !b.hidden && b.pages.length && (!ageFilter || b.age === ageFilter))
      .sort((a, b) => b.createdAt - a.createdAt);
    status.textContent = '';
    if (!shown.length) {
      const any = books.some((b) => !b.hidden && b.pages.length);
      list.innerHTML = `<li class="empty win"><div class="win-body">
        <p>${any ? 'この ねんれいの えほんは まだ ありません。' : 'まだ えほんが ありません。<br>さいしょの 1さつを とどけて くれませんか？'}</p>
        <a class="btn mint" href="#post">えほんを とどける</a></div></li>`;
      return;
    }
    list.innerHTML = shown.map((b) => {
      const isNew = now - b.createdAt < NEW_DAYS * 864e5;
      return `<li><button class="bookcard" data-open="${esc(b.id)}">
        ${isNew ? '<span class="chip butter flag">あたらしい</span>' : ''}
        <span class="cv"><img src="${coverUrl(b)}" alt="" loading="lazy"></span>
        ${r[b.id] ? `<span class="chip stars" aria-label="${r[b.id]}かい よんだ">⭐ ${r[b.id]}</span>` : ''}
        <span class="nm">${esc(b.title)}</span>
        ${b.author ? `<span class="by">さく・え ${esc(b.author)}</span>` : ''}
        <span class="tags"><span class="chip mint">${AGE[b.age]}</span><span class="chip">${b.pages.length}ページ</span></span>
      </button></li>`;
    }).join('');
  }

  $('#shelf').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (b) { enterFullscreen(); location.hash = 'book-' + b.dataset.open; }
  });
  document.querySelectorAll('.filters .toggle').forEach((btn) => btn.addEventListener('click', () => {
    ageFilter = btn.dataset.age;
    document.querySelectorAll('.filters .toggle').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
    renderShelf();
  }));
  document.querySelectorAll('[data-scroll]').forEach((btn) => btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.scroll).scrollIntoView({ behavior: 'smooth' });
  }));

  // ================================================================
  // ルーティング（#post, #admin, #book-<id>）
  // ================================================================
  let currentView = '';
  let pushedBook = false;

  function showView(name) {
    if (name === 'admin' && !isAdmin) name = 'shelf';
    if (name !== currentView) {
      ['shelf', 'post', 'admin'].forEach((v) => { $('#view-' + v).hidden = v !== name; });
      document.querySelectorAll('[data-nav]').forEach((a) => {
        if (a.dataset.nav === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      if (currentView) window.scrollTo(0, 0);
      currentView = name;
    }
  }

  function route() {
    const h = location.hash.slice(1);
    if (h.startsWith('book-')) {
      showView(currentView || 'shelf');
      const b = books.find((x) => x.id === h.slice(5) && !x.hidden);
      if (b) openReader(b, {});
      else if (booksReady) { closeReader(true); history.replaceState(null, '', location.pathname + location.search); showView('shelf'); }
      return;
    }
    closeReader(true);
    showView(h === 'post' ? 'post' : h === 'admin' ? 'admin' : 'shelf');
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
    lastFocus = document.activeElement;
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
    buildFlip(book, Math.min(2, Math.max(0.4, ratio)));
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
      d.append(im);
      if (p.text) {
        const t = document.createElement('p');
        t.className = 'pf-text';
        t.textContent = p.text;
        d.append(t);
      }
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
      if (!rPreview) { markRead(rb.id); renderShelf(); }
      $('#r-again').focus({ preventScroll: true });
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
    voiceBtn.textContent = on ? '⏸ とめる' : '🔊 よんで';
    if (quiet) return;
    if (on) { showMenu(false); speakVisible(); } else stopVoice();
  }
  voiceBtn.addEventListener('click', () => setNarrate(!narrate));
  function setupVoice() { voiceBtn.hidden = !(tts || canDeviceSpeak); }
  setupVoice();

  // ================================================================
  // えほんを とどける
  // ================================================================
  let draft = [];      // { key, file, url, text }
  let draftCover = 0;
  let posting = false;

  function renderGate() {
    const gate = $('#post-gate');
    const form = $('#post-form');
    let msg = '';
    if (!hasClaude) msg = 'えほんを とどけるには、この ページを Claude の アーティファクトとして ひらいてね。';
    else if (!db) msg = 'サインインすると えほんを とどけられます。';
    else if (!uid || canWrite === false) msg = 'えほんを とどけるには、かんりしゃから「Contributor（参加者）」いじょうで しょうたい してもらってね。';
    else if (!assets) msg = 'がぞうを アップロードする けんげんを かくにん しています… しばらく まっても かわらなければ、かんりしゃに 「Contributor いじょう」での しょうたいを たのんでね。';
    gate.textContent = msg;
    gate.hidden = !msg;
    form.hidden = !!msg;
    $('#post-submit').textContent = isAdmin ? 'ほんだなに ならべる' : 'おくる';
  }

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
        <label class="field"><span>よみあげる ぶん（なくても OK）</span><textarea data-text="${p.key}" maxlength="600" placeholder="この ページの ぶんしょう">${esc(p.text)}</textarea></label>
        <div class="pg-tools">
          <button type="button" class="btn small ghost ${i === draftCover ? 'cover-on' : ''}" data-pg="cover" aria-pressed="${i === draftCover}" title="ひょうしに する">⭐</button>
          <button type="button" class="btn small ghost" data-pg="up" ${i === 0 ? 'disabled' : ''} aria-label="まえへ">↑</button>
          <button type="button" class="btn small ghost" data-pg="down" ${i === draft.length - 1 ? 'disabled' : ''} aria-label="うしろへ">↓</button>
          <button type="button" class="btn small danger" data-pg="del" aria-label="けす">✕</button>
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

  // おおきすぎる がぞうを ちいさく（ながい へん 1800px・JPEG）
  async function shrink(file) {
    if (file.type === 'image/gif') return file;
    try {
      const bmp = await createImageBitmap(file);
      const s = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      if (s === 1 && file.size < 900 * 1024) return file;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s);
      c.height = Math.round(bmp.height * s);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
      return blob || file;
    } catch { return file; }
  }

  $('#post-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (posting) return;
    const title = $('#f-title').value.trim();
    const author = $('#f-author').value.trim();
    if (!title) { toast('タイトルを いれてね', true); $('#f-title').focus(); return; }
    if (!author) { toast('さく・え（ペンネーム）を いれてね', true); $('#f-author').focus(); return; }
    if (!draft.length) { toast('ページの がぞうを えらんでね', true); return; }
    if (!$('#f-rights').checked) { toast('さいごの かくにんに チェックしてね', true); return; }

    posting = true;
    const btn = $('#post-submit');
    const prog = $('#post-progress');
    btn.disabled = true;
    try {
      const pages = [];
      for (let i = 0; i < draft.length; i++) {
        prog.textContent = `がぞうを おくっています… ${i + 1} / ${draft.length}`;
        const blob = await shrink(draft[i].file);
        const res = await assets.upload(blob);
        pages.push({ img: res.id, text: draft[i].text.trim().slice(0, 600) });
      }
      prog.textContent = 'ほぞん しています…';
      const item = {
        title: title.slice(0, 60),
        author: author.slice(0, 40),
        age: AGE[$('#f-age').value] ? $('#f-age').value : 'small',
        summary: $('#f-summary').value.trim().slice(0, 200),
        pages,
        cover: draftCover,
        createdAt: Date.now(),
      };
      if (isAdmin) {
        await db.doc('books/' + newId('b')).set({ ...item, hidden: false, submitter: uid });
        toast('ほんだなに ならべました!');
      } else {
        const ref = db.doc('subs/' + uid);
        const snap = await ref.get();
        const items = snap.exists && Array.isArray(snap.data().items) ? snap.data().items.slice() : [];
        items.unshift({ id: newId('s'), ...item, status: 'pending', note: '' });
        await ref.set({ items });
        toast('おくりました! かくにんまで まってね');
      }
      draft.forEach((p) => URL.revokeObjectURL(p.url));
      draft = [];
      draftCover = 0;
      $('#post-form').reset();
      renderDraft();
    } catch (err) {
      const msg = err && err.code === 'unsupported_type' ? err.message
        : err && err.code === 'quota_exceeded' ? 'ほぞんできる りょうが いっぱいです。かんりしゃに しらせてね。'
          : 'おくれませんでした。もういちど ためしてね。';
      toast(msg, true);
    } finally {
      posting = false;
      btn.disabled = false;
      prog.textContent = '';
    }
  });

  // じぶんの とうこう
  const STATUS = {
    pending: '<span class="chip butter">かくにん まち</span>',
    approved: '<span class="chip mint">ほんだなに ならんだよ</span>',
    returned: '<span class="chip pink">もどされました</span>',
  };

  function renderMine() {
    $('#mine').hidden = !mine.length;
    $('#mine-list').innerHTML = mine.map((b) => `
      <li class="row" data-sub="${esc(b.id)}">
        <img src="${coverUrl(b)}" alt="">
        <div>
          <h3>${esc(b.title)}</h3>
          <div class="meta">${STATUS[b.status]}<span>${b.pages.length}ページ</span><span>${fmtDate(b.createdAt)}</span></div>
          ${b.status === 'returned' && b.note ? `<p class="sum">かんりしゃより：${esc(b.note)}</p>` : ''}
          <div class="acts">
            <button class="btn small sky" data-mine="preview">よんでみる</button>
            ${b.status !== 'approved' ? '<button class="btn small ghost" data-mine="withdraw">とりさげる</button>' : ''}
          </div>
        </div>
      </li>`).join('');
  }

  $('#mine-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-mine]');
    if (!btn) return;
    const id = btn.closest('[data-sub]').dataset.sub;
    const item = mine.find((x) => x.id === id);
    if (!item) return;
    if (btn.dataset.mine === 'preview') { enterFullscreen(); openReader(item, { preview: true }); return; }
    if (!confirmTwice(btn, 'ほんとうに とりさげる？')) return;
    await editSub(uid, (items) => items.filter((x) => x.id !== id), 'とりさげました');
  });

  // ボタンを 2かい おすと じっこう（confirm() の かわり）
  function confirmTwice(btn, label) {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1';
    const old = btn.textContent;
    btn.textContent = label;
    setTimeout(() => { if (document.contains(btn)) { delete btn.dataset.armed; btn.textContent = old; } }, 4000);
    return false;
  }

  // subs/<id> の items を さいしんの じょうたいから かきかえる
  async function editSub(ownerId, fn, okMsg) {
    try {
      const ref = db.doc('subs/' + ownerId);
      const snap = await ref.get();
      const items = snap.exists && Array.isArray(snap.data().items) ? snap.data().items.map((x) => ({ ...x })) : [];
      await ref.set({ items: fn(items) });
      if (okMsg) toast(okMsg);
      return true;
    } catch {
      toast('うまく いきませんでした。もういちど ためしてね。', true);
      return false;
    }
  }

  // ================================================================
  // かんりしつ
  // ================================================================
  let adminTab = 'queue';
  let editing = null;    // へんしゅうちゅうの えほん id
  let returning = null;  // もどす りゆうを かいている とうこう id
  let adminDirty = false;

  document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => {
    adminTab = t.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-pressed', String(x === t)));
    $('#admin-queue').hidden = adminTab !== 'queue';
    $('#admin-books').hidden = adminTab !== 'books';
  }));

  const queue = () => subs.flatMap((s) => s.items.filter((b) => b.status === 'pending').map((b) => ({ ...b, owner: s.uid })))
    .sort((a, b) => a.createdAt - b.createdAt);

  function typing(list) {
    const a = document.activeElement;
    return a && list.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  }

  function renderAdmin() {
    if (!isAdmin) return;
    const qList = $('#admin-queue'), bList = $('#admin-books');
    if (typing(qList) || typing(bList)) { adminDirty = true; return; }
    adminDirty = false;
    const q = queue();
    $('#q-count').textContent = q.length;
    $('#b-count').textContent = books.length;

    qList.innerHTML = q.length ? q.map((b) => `
      <li class="row" data-owner="${esc(b.owner)}" data-sub="${esc(b.id)}">
        <img src="${coverUrl(b)}" alt="">
        <div>
          <h3>${esc(b.title)}</h3>
          <div class="meta"><span>さく・え ${esc(b.author)}</span><span class="chip mint">${AGE[b.age]}</span><span>${b.pages.length}ページ</span><span>${fmtDate(b.createdAt)}</span><span>とどけた ひと：${esc(names[b.owner] || '…')}</span></div>
          ${b.summary ? `<p class="sum">${esc(b.summary)}</p>` : ''}
          <div class="acts">
            <button class="btn small sky" data-q="preview">よんでみる</button>
            <button class="btn small mint" data-q="approve">ほんだなに ならべる</button>
            <button class="btn small ghost" data-q="return">もどす</button>
          </div>
          ${returning === b.id ? `<div class="back-note">
            <label class="field"><span>もどす りゆう（とどけた ひとに みえます）</span><textarea data-note maxlength="300" placeholder="れい：ページの じゅんばんを かくにんしてね"></textarea></label>
            <div class="acts"><button class="btn small danger" data-q="return-ok">もどす</button><button class="btn small ghost" data-q="return-cancel">やめる</button></div>
          </div>` : ''}
        </div>
      </li>`).join('') : '<li class="note">かくにん まちの えほんは ありません。</li>';

    const all = books.slice().sort((a, b) => b.createdAt - a.createdAt);
    bList.innerHTML = all.length ? all.map((b) => `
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
      </li>`).join('') : '<li class="note">ほんだなには まだ えほんが ありません。</li>';
  }

  document.addEventListener('focusout', () => { setTimeout(() => { if (adminDirty) renderAdmin(); }, 0); });

  $('#admin-queue').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-q]');
    if (!btn) return;
    const row = btn.closest('[data-sub]');
    const owner = row.dataset.owner, id = row.dataset.sub;
    const item = queue().find((x) => x.id === id && x.owner === owner);
    if (!item) return;
    const act = btn.dataset.q;
    if (act === 'preview') { enterFullscreen(); return openReader(item, { preview: true }); }
    if (act === 'return') { returning = id; renderAdmin(); row.querySelector('[data-note]')?.focus(); return; }
    if (act === 'return-cancel') { returning = null; adminDirty = false; renderAdmin(); return; }
    btn.disabled = true;
    if (act === 'return-ok') {
      const note = (row.querySelector('[data-note]')?.value || '').trim().slice(0, 300);
      returning = null;
      await editSub(owner, (items) => items.map((x) => (x.id === id ? { ...x, status: 'returned', note } : x)), 'もどしました');
      return;
    }
    if (act === 'approve') {
      try {
        const bookId = newId('b');
        const { title, author, age, summary, pages, cover } = item;
        await db.doc('books/' + bookId).set({ title, author, age, summary, pages, cover, createdAt: Date.now(), hidden: false, submitter: owner });
        await editSub(owner, (items) => items.map((x) => (x.id === id ? { ...x, status: 'approved', bookId } : x)), 'ほんだなに ならべました!');
      } catch {
        toast('ならべられませんでした。もういちど ためしてね。', true);
        btn.disabled = false;
      }
    }
  });

  $('#admin-books').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-b]');
    if (!btn) return;
    const row = btn.closest('[data-book]');
    const b = books.find((x) => x.id === row.dataset.book);
    if (!b) return;
    const ref = db.doc('books/' + b.id);
    const act = btn.dataset.b;
    try {
      if (act === 'read') { enterFullscreen(); return openReader(b, { preview: b.hidden }); }
      if (act === 'edit') { editing = b.id; renderAdmin(); return; }
      if (act === 'cancel') { editing = null; adminDirty = false; renderAdmin(); return; }
      if (act === 'save') {
        const val = (k) => row.querySelector(`[data-e="${k}"]`).value.trim();
        const age = val('age');
        editing = null;
        adminDirty = false;
        await ref.update({ title: val('title').slice(0, 60) || b.title, author: val('author').slice(0, 40), age: AGE[age] ? age : b.age, summary: val('summary').slice(0, 200) });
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

  async function loadNames(ids) {
    if (!user || !ids.length) return;
    try {
      const ps = await user.profiles(ids);
      ids.forEach((id) => { names[id] = (ps && ps[id] && ps[id].name) || 'だれか'; });
      renderAdmin();
    } catch { /* なまえが なくても だいじょうぶ */ }
  }

  // ================================================================
  // はじまり
  // ================================================================
  async function start() {
    route();
    renderGate();
    if (!hasClaude) {
      $('#shelf-status').textContent = 'この ページを Claude の アーティファクトとして ひらくと、えほんが よめます。';
      return;
    }
    const slow = setTimeout(() => { $('#shelf-status').textContent = 'つながるまで もうすこし まってね…'; }, 10000);

    [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db) {
      clearTimeout(slow);
      $('#shelf-status').textContent = 'サインインすると、えほんが よめます。';
      renderGate();
      return;
    }

    db.collection('books').onSnapshot((snap) => {
      if (!snap.metadata.fromCache || snap.size) clearTimeout(slow);
      books = snap.docs.map((d) => normBook(d.id, d.data()));
      if (!snap.metadata.fromCache || snap.size) booksReady = true;
      renderShelf();
      renderAdmin();
      if (location.hash.startsWith('#book-')) route();
    }, () => {
      clearTimeout(slow);
      $('#shelf-status').textContent = 'えほんを よみこめませんでした。あとで もういちど ひらいてね。';
    });

    if (user) {
      [uid, isAdmin, canWrite] = await Promise.all([
        user.id().catch(() => null),
        user.canEdit().catch(() => false),
        user.can('data.write').catch(() => null),
      ]);
    }
    $('#nav-admin').hidden = !isAdmin;
    renderGate();
    route();

    claude.use('assets').then((a) => { assets = a; renderGate(); });
    claude.use('tts').then((t) => { tts = t; setupVoice(); });

    if (uid) {
      db.doc('subs/' + uid).onSnapshot((snap) => {
        const items = snap.exists && Array.isArray(snap.data().items) ? snap.data().items : [];
        mine = items.map((x) => normBook(String(x.id || ''), x));
        renderMine();
      }, () => {});
    }

    if (isAdmin) {
      db.collection('subs').onSnapshot((snap) => {
        subs = snap.docs.map((d) => ({
          uid: d.id,
          items: (Array.isArray(d.data().items) ? d.data().items : []).map((x) => normBook(String(x.id || ''), x)),
        }));
        renderAdmin();
        loadNames(subs.map((s) => s.uid).filter((id) => !names[id]));
      }, () => {});
    }
  }

  start();
}
