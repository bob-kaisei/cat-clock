(() => {
  const $ = (s) => document.querySelector(s);
  const shelf = $('#shelf');
  const reader = $('#reader');
  const pageEl = $('#page');
  const artEl = $('#art');
  const textEl = $('#text');
  const dotsEl = $('#dots');
  const titleEl = $('#book-title');
  const prevBtn = $('#prev');
  const nextBtn = $('#next');
  const voiceBtn = $('#voice');

  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  let book = null;
  let page = 0;
  let narrate = false;
  let timer = null;
  let speakToken = 0;
  let lastFocus = null;
  let pushed = false; // ひらいた ときに れきしを ふやしたか

  // よんだ かいすう（この たんまつ だけに ほぞん）
  const KEY = 'ehondana-reads-v1';
  const reads = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  };
  const markRead = (id) => {
    const r = reads();
    r[id] = (r[id] || 0) + 1;
    try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* ほぞん できなくても よめる */ }
  };

  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderShelf() {
    const r = reads();
    shelf.innerHTML = BOOKS.map((b) => `
      <li>
        <button class="book" style="--c:${b.color}" data-id="${b.id}">
          <span class="cover">${b.pages[b.cover || 0].art}</span>
          <span class="meta">
            <span class="title">${esc(b.title)}</span>
            <span class="sub">${esc(b.age)} ・ ${b.pages.length}ページ</span>
          </span>
          ${r[b.id] ? `<span class="badge" aria-label="${r[b.id]}かい よんだ">⭐ ${r[b.id]}</span>` : ''}
        </button>
      </li>`).join('');
  }

  // よみきかせ（たんまつの おんせい よみあげ）
  function stopSpeech() {
    speakToken++;
    clearTimeout(timer);
    if (canSpeak) speechSynthesis.cancel();
  }

  function speak(text, onDone) {
    if (!canSpeak) return;
    const token = ++speakToken;
    const u = new SpeechSynthesisUtterance(text.replace(/[「」]/g, '').replace(/\n/g, '、'));
    u.lang = 'ja-JP';
    u.rate = 0.85;
    u.pitch = 1.1;
    const ja = speechSynthesis.getVoices().find((v) => /^ja/i.test(v.lang));
    if (ja) u.voice = ja;
    u.onend = () => { if (token === speakToken && onDone) onDone(); };
    speechSynthesis.speak(u);
  }

  function setNarrate(on) {
    narrate = on;
    voiceBtn.setAttribute('aria-pressed', String(on));
    voiceBtn.textContent = on ? '⏸ とめる' : '🔊 よんで';
    if (on) speakCurrent(); else stopSpeech();
  }

  function speakCurrent() {
    if (!book) return;
    if (page >= book.pages.length) { speak('おしまい'); return; }
    speak(book.pages[page].text, () => {
      timer = setTimeout(() => go(1), 1500);
    });
  }

  function render() {
    stopSpeech();
    const n = book.pages.length;
    const atEnd = page >= n;
    reader.classList.toggle('is-end', atEnd);

    if (!atEnd) {
      const p = book.pages[page];
      artEl.innerHTML = p.art;
      textEl.innerHTML = p.text.split('\n').map(esc).join('<br>');
    }
    pageEl.classList.remove('turn');
    void pageEl.offsetWidth; // アニメーションを やりなおす
    pageEl.classList.add('turn');

    dotsEl.innerHTML = Array.from({ length: n + 1 }, (_, i) =>
      `<span class="dot${i === page ? ' on' : ''}${i === n ? ' last' : ''}"></span>`).join('');

    prevBtn.disabled = page === 0;
    nextBtn.disabled = atEnd;

    if (atEnd) {
      markRead(book.id);
      renderShelf();
    }
    if (narrate) speakCurrent();
  }

  function go(d) {
    if (!book) return;
    const next = page + d;
    if (next < 0 || next > book.pages.length) return;
    page = next;
    render();
  }

  function open(id) {
    book = BOOKS.find((b) => b.id === id);
    if (!book) return;
    lastFocus = document.activeElement;
    page = 0;
    titleEl.textContent = book.title;
    reader.style.setProperty('--c', book.color);
    reader.hidden = false;
    document.body.classList.add('reading');
    if (location.hash !== '#' + id) { history.pushState({ book: id }, '', '#' + id); pushed = true; }
    render();
    nextBtn.focus();
  }

  function close(fromHistory) {
    if (!book) return;
    stopSpeech();
    book = null;
    reader.hidden = true;
    document.body.classList.remove('reading');
    if (!fromHistory && location.hash) {
      if (pushed) history.back();
      else history.replaceState(null, '', location.pathname + location.search);
    }
    pushed = false;
    if (lastFocus) lastFocus.focus();
  }

  shelf.addEventListener('click', (e) => {
    const b = e.target.closest('.book');
    if (b) open(b.dataset.id);
  });
  prevBtn.addEventListener('click', () => go(-1));
  nextBtn.addEventListener('click', () => go(1));
  $('#close').addEventListener('click', () => close(false));
  $('#again').addEventListener('click', () => { page = 0; render(); });
  $('#back').addEventListener('click', () => close(false));

  if (canSpeak) {
    voiceBtn.addEventListener('click', () => setNarrate(!narrate));
    speechSynthesis.getVoices(); // こえの いちらんを よみこんで おく
  } else {
    voiceBtn.hidden = true;
  }

  document.addEventListener('keydown', (e) => {
    if (!book) return;
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'Escape') close(false);
  });

  // ゆびで スワイプして ページを めくる
  let sx = null, sy = null;
  pageEl.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
  pageEl.addEventListener('pointerup', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  });

  // ブラウザの「もどる」で ほんだなに もどれるように
  window.addEventListener('popstate', () => {
    const id = location.hash.slice(1);
    if (id && BOOKS.some((b) => b.id === id)) open(id);
    else close(true);
  });

  renderShelf();
  const first = location.hash.slice(1);
  if (first && BOOKS.some((b) => b.id === first)) open(first);
})();
