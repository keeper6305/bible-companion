/* 바이블 컴패니언 — 앱 로직 (vanilla, 단일 파일) */
(function () {
  'use strict';

  var BC = window.BC || {};
  var SIT = BC.situations || [];
  var BGS = BC.background || [];
  var WDS = BC.words || [];
  var CHS = BC.characters || [];
  var DAILY = BC.daily || [];
  var BOOKS = BC.books || [];
  var VRS = BC.verses || [];
  var GUIDE = BC.bookGuide || {};
  var VMAP = BC.vmap || {};
  var byBook = {}, byVerse = {}, bookIdx = {};
  BOOKS.forEach(function (b, i) { byBook[b.id] = b; bookIdx[b.id] = i; b.guide = GUIDE[b.id] || null; });
  VRS.forEach(function (v) { byVerse[v.id] = v; });

  var byId = { sit: {}, bg: {}, word: {}, per: {} };
  function bindById() {
    byId = { sit: {}, bg: {}, word: {}, per: {} };
    SIT.forEach(function (x) { byId.sit[x.id] = x; });
    BGS.forEach(function (x) { byId.bg[x.id] = x; });
    WDS.forEach(function (x) { byId.word[x.id] = x; });
    CHS.forEach(function (x) { byId.per[x.id] = x; });
  }
  bindById();

  /* ---------- 지연 로딩 (v11.1) ----------
     인물·배경·원어 데이터 602KB(첫 화면 데이터의 70%)는 각 탭에 들어갈 때 받는다.
     예전에는 27개 <script>가 모두 블로킹으로 실려 첫 화면(전송 337KB)을 늦췄다. */
  var LAZY_SRC = {
    bg: ['data/b1.js', 'data/b2.js'],
    word: ['data/words.js', 'data/w2.js', 'data/w3.js', 'data/w4.js'],
    per: ['data/c1.js', 'data/c2.js', 'data/c3.js', 'data/c4.js', 'data/c5.js', 'data/c6.js',
      'data/c7.js', 'data/c8.js', 'data/c9.js', 'data/c10.js', 'data/c11.js', 'data/c12.js'],
    v12bg: ['data/v12bg.js'],
    v12harm: ['data/harmony.js'],
    v12quiz: ['data/quiz.js'],
    v13atlas: ['data/atlas.js'],
    v13ko: ['data/strongs_ko.js'],
    v13atlasall: ['data/atlas_all.js']
  };
  var LAZY_AT = {}, LAZY_P = {};
  function lazyOne(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = './' + src;
      s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('load fail: ' + src)); };
      document.head.appendChild(s);
    });
  }
  function lazyGroup(g) {
    var list = LAZY_SRC[g] || [];
    return list.reduce(function (p, src) {
      return p.then(function () { return lazyOne(src); });
    }, Promise.resolve());
  }
  function bindLazy() {
    BGS = BC.background || [];
    WDS = BC.words || [];
    CHS = BC.characters || [];
    bindById();
    IDX = null;      /* 색인을 다시 만든다 — 지연 로딩 전에 만든 색인이 남으면 검색에서 빠진다 */
  }
  function needGroup(g) {
    if (!LAZY_SRC[g] || LAZY_AT[g]) return Promise.resolve();
    if (LAZY_P[g]) return LAZY_P[g];
    LAZY_P[g] = lazyGroup(g).then(function () { LAZY_AT[g] = 1; bindLazy(); }, function (e) {
      LAZY_P[g] = null;
      throw e;
    });
    return LAZY_P[g];
  }

  /* 점검 모드(?qa=1) — 검증 하네스가 실제 학습 데이터를 건드리지 않도록 저장 키를 분리하고 서비스워커를 끈다 */
  var QA_MODE = /(^|[?&])qa=1(&|$)/.test(location.search);
  var LS_KEY = QA_MODE ? 'bc.state.v1:qa' : 'bc.state.v1';
  var TH_KEY = QA_MODE ? 'bc.theme.v1:qa' : 'bc.theme.v1';
  BC.stateKey = LS_KEY; /* 점검 하네스가 저장 분리를 확인할 수 있게 키 이름만 노출 */

  /* ---------- utils ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function uid() { return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function fmtDate(d) {
    d = d || new Date();
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + days[d.getDay()] + '요일';
  }
  function fmtShort(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 1900);
  }

  /* ---------- state ---------- */
  function blankState() {
    return { bookmarks: [], notes: [], read: {}, days: {}, hl: [], pref: {}, last: null, plan: null };
  }
  function loadState() {
    var st = blankState();
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          st.bookmarks = Array.isArray(o.bookmarks) ? o.bookmarks : [];
          st.notes = Array.isArray(o.notes) ? o.notes : [];
          st.read = (o.read && typeof o.read === 'object' && !Array.isArray(o.read)) ? o.read : {};
          st.days = (o.days && typeof o.days === 'object' && !Array.isArray(o.days)) ? o.days : {};
          st.hl = Array.isArray(o.hl) ? o.hl.filter(function (h) { return h && h.ref; }) : [];
          st.pref = (o.pref && typeof o.pref === 'object' && !Array.isArray(o.pref)) ? o.pref : {};
          st.last = (o.last && typeof o.last === 'object' && o.last.b && byBook[o.last.b]) ? o.last : null;
          /* v7.0: 통독 코스 — 예전 저장소에는 없는 항목이라 없으면 그대로 null */
          st.plan = (o.plan && typeof o.plan === 'object' && typeof o.plan.id === 'string' && o.plan.id)
            ? { id: o.plan.id, start: (/^\d{4}-\d{2}-\d{2}$/.test(String(o.plan.start || '')) ? o.plan.start : dayKey()), at: o.plan.at || null }
            : null;
        }
      }
    } catch (e) { /* silent */ }
    return st;
  }
  var S = loadState();
  function saveState() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { /* silent */ }
  }

  /* ---------- 통독 진도 · 연속 읽기 · 형광펜 · 읽기 설정 (v5.0) ---------- */
  var TOTAL_CH = BOOKS.reduce(function (n, b) { return n + (b.ch || 0); }, 0);
  var HL_COLORS = { y: '노랑', g: '초록', b: '파랑', p: '분홍' };
  var PREF_FS = [14.5, 16, 17.5, 19];
  var PREF_LH = [1.7, 1.86, 2.05];

  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function readCount() {
    var n = 0;
    for (var k in S.read) { if (S.read[k]) n++; }
    return n;
  }
  function bookReadCount(b) {
    if (!b) return 0;
    var n = 0;
    for (var i = 1; i <= b.ch; i++) { if (S.read[b.id + ':' + i]) n++; }
    return n;
  }
  function isRead(bid, ch) { return !!S.read[bid + ':' + ch]; }

  /* 연속 읽기 — 오늘 읽지 않았어도 어제까지 이어졌다면 끊긴 것으로 보지 않는다 */
  function streakInfo() {
    var keys = Object.keys(S.days).filter(function (k) { return S.days[k] > 0; }).sort();
    var longest = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      var t = new Date(k + 'T00:00:00');
      if (isNaN(t.getTime())) return;
      if (prev && Math.round((t - prev) / 86400000) === 1) run++; else run = 1;
      if (run > longest) longest = run;
      prev = t;
    });
    var cur = 0, d = new Date();
    if (!(S.days[dayKey(d)] > 0)) d.setDate(d.getDate() - 1);
    while (S.days[dayKey(d)] > 0) { cur++; d.setDate(d.getDate() - 1); }
    return { cur: cur, longest: longest };
  }
  function todayRead() { return S.days[dayKey()] || 0; }

  /* 이번 주 달성 7칸 (v9.0) — 월~일.
     새 저장 필드를 만들지 않는다. 이미 있는 S.days(그날 읽은 장 수)만 보면 그날 읽었는지 알 수 있고,
     S.days 는 장을 읽음으로 표시할 때 그날 칸에 더해지므로 주간 달성과 통독 진도가 어긋날 일이 없다. */
  var WEEK_LBL = ['월', '화', '수', '목', '금', '토', '일'];
  function weekCells() {
    var now = new Date();
    var wd = (now.getDay() + 6) % 7; /* 월=0 … 일=6 */
    var out = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - wd + i);
      var k = dayKey(d), n = S.days[k] || 0;
      out.push({ k: k, l: WEEK_LBL[i], n: n, done: n > 0, today: i === wd, future: i > wd });
    }
    return out;
  }
  function weekBarHtml() {
    var cs = weekCells(), done = 0;
    cs.forEach(function (c) { if (c.done) done++; });
    return '<div class="wbar" aria-label="이번 주 달성 ' + done + '/7일">' +
      '<span class="wbl">이번 주 <b>' + done + '/7</b></span>' +
      '<div class="wcs">' + cs.map(function (c) {
        return '<span class="wc' + (c.done ? ' on' : '') + (c.today ? ' today' : '') + (c.future ? ' fut' : '') + '"' +
          ' title="' + c.l + '요일' + (c.done ? ' · ' + c.n + '장' : (c.future ? ' · 아직' : ' · 읽지 않음')) + '">' +
          '<i>' + c.l + '</i>' + (c.done ? '✓' : (c.future ? '·' : '○')) + '</span>';
      }).join('') + '</div></div>';
  }
  /* 진도 퍼센트 — 1% 미만이라도 읽은 것이 있으면 1%로 보여 준다(0% 표기가 끊긴 것처럼 보이지 않게) */
  function pctOf(n, total) {
    if (!total || n <= 0) return 0;
    return Math.min(100, Math.max(1, Math.round(n / total * 100)));
  }
  function readMetaText() {
    var n = readCount(), st = streakInfo(), parts = [];
    parts.push('통독 ' + n.toLocaleString() + '/' + TOTAL_CH.toLocaleString() + '장');
    if (todayRead()) parts.push('오늘 ' + todayRead() + '장');
    if (st.cur > 1) parts.push(st.cur + '일 연속');
    return parts.join(' · ');
  }

  function markRead(b, ch, on) {
    var key = b.id + ':' + ch, day = dayKey();
    if (on) {
      if (!S.read[key]) {
        S.read[key] = new Date().toISOString();
        S.days[day] = (S.days[day] || 0) + 1;
      }
    } else if (S.read[key]) {
      delete S.read[key];
      if (S.days[day]) S.days[day] = Math.max(0, S.days[day] - 1);
    }
    S.last = { b: b.id, ch: ch, at: new Date().toISOString() };
    saveState();
  }
  function touchLast(b, ch) {
    if (S.last && S.last.b === b.id && S.last.ch === ch) return;
    S.last = { b: b.id, ch: ch, at: new Date().toISOString() };
    saveState();
  }

  function hlOf(ref) {
    for (var i = 0; i < S.hl.length; i++) { if (S.hl[i].ref === ref) return S.hl[i]; }
    return null;
  }
  function setHl(ref, c, text) {
    var cur = hlOf(ref);
    if (!c) {
      S.hl = S.hl.filter(function (h) { return h.ref !== ref; });
      saveState();
      return null;
    }
    if (cur) { cur.c = c; cur.t = text || cur.t; cur.at = new Date().toISOString(); }
    else S.hl.unshift({ ref: ref, c: c, t: text || '', at: new Date().toISOString() });
    saveState();
    return hlOf(ref);
  }
  /* 형광펜 절 한 줄 메모 (v6.0) — 색만으로는 ‘왜 표시했는지’가 남지 않는다 */
  function setHlNote(ref, note) {
    var cur = hlOf(ref);
    if (!cur) return null;
    cur.n = String(note == null ? '' : note).replace(/\s+/g, ' ').trim().slice(0, 80);
    cur.at = new Date().toISOString();
    saveState();
    return cur;
  }
  function paintHl(ref, c) {
    var blk = document.querySelector('.vblock[data-ref="' + ref + '"]');
    if (!blk) return;
    Object.keys(HL_COLORS).forEach(function (k) { blk.classList.remove('hl-' + k); });
    if (c) blk.classList.add('hl-' + c);
  }

  function pref() {
    return {
      fs: (typeof S.pref.fs === 'number' && PREF_FS[S.pref.fs] != null) ? S.pref.fs : 1,
      lh: (typeof S.pref.lh === 'number' && PREF_LH[S.pref.lh] != null) ? S.pref.lh : 1,
      ls: (typeof S.pref.ls === 'number' && PREF_LS[S.pref.ls] != null) ? S.pref.ls : 0,
      ff: (S.pref.ff === 'sans' || S.pref.ff === 'round') ? S.pref.ff : 'serif'
    };
  }
  function applyPref() {
    var p = pref(), el = document.documentElement;
    el.style.setProperty('--rd-fs', PREF_FS[p.fs] + 'px');
    el.style.setProperty('--rd-lh', String(PREF_LH[p.lh]));
    el.style.setProperty('--rd-ls', PREF_LS[p.ls]);
    el.style.setProperty('--rd-ff', PREF_FF[p.ff] || PREF_FF.serif);
    if (document.body) document.body.classList.toggle('quietread', !!V.quiet);
  }

  /* ---------- 하루 목표 장수 (v6.0) ---------- */
  var GOALS = [1, 2, 3, 5];
  function dayGoal() {
    var g = S.pref.goal;
    return (typeof g === 'number' && GOALS.indexOf(g) >= 0) ? g : 0;
  }
  function setGoal(n) {
    if (GOALS.indexOf(n) >= 0) S.pref.goal = (S.pref.goal === n) ? 0 : n;
    saveState();
  }
  function dayPct() {
    var g = dayGoal();
    return g ? Math.min(100, Math.round(todayRead() / g * 100)) : 0;
  }

  /* ---------- 통독 코스(읽기 플랜) · 오늘로 당겨오기 (v7.0) ----------
     하루 N장 목표만으로는 '무엇을 읽어야 하는지'가 남지 않는다. 코스를 고르면
     시작일로부터 오늘 몫을 계산해 주고, 밀린 날은 오늘로 당겨 한 번에 정리한다.
     진행률은 별도 저장 없이 이미 있는 읽음 기록(S.read)에서 그대로 계산한다. */
  var COURSES = [
    { id: 'gospel30', name: '복음서 집중 30일', short: '복음서 30일', days: 30, books: ['mat', 'mrk', 'luk', 'jhn'], note: '예수님의 생애를 네 복음서로' },
    { id: 'nt90', name: '신약 90일', short: '신약 90일', days: 90, test: 'NT', note: '신약 27권, 하루 3장 남짓', soft: 1 },
    { id: 'nt50', name: '신약 50일', short: '신약 50일', days: 50, test: 'NT', note: '신약 27권을 처음부터 끝까지' },
    { id: 'pspro30', name: '시편·잠언 30일', short: '시편·잠언 30일', days: 30, books: ['psa', 'pro'], note: '기도와 지혜의 책을 매일' },
    { id: 'psalm150', name: '시편 150일', short: '시편 150일', days: 150, books: ['psa'], note: '하루 한 편씩, 기도로', soft: 1 },
    { id: 'wisdom30', name: '지혜서 30일', short: '지혜서 30일', days: 30, books: ['job', 'pro', 'ecc', 'sng'], note: '욥·잠언·전도서·아가', soft: 1 },
    { id: 'year', name: '성경 1년 통독', short: '1년 통독', days: 365, test: 'ALL', note: '66권 1,189장을 365일로' }
  ];
  var PLAN_CACHE = {};
  function courseById(id) {
    for (var i = 0; i < COURSES.length; i++) { if (COURSES[i].id === id) return COURSES[i]; }
    if (id === 'custom' && V.custom) {
      return { id: 'custom', name: V.custom.name || '맞춤 코스', short: V.custom.name || '맞춤 코스', days: V.custom.days,
        books: V.custom.books.slice(), note: '내가 만든 맞춤 코스', soft: 1 };
    }
    return null;
  }
  function courseChapters(c) {
    if (c.id === 'custom') {
      var outc = [];
      (c.books || []).forEach(function (bid) { var bc = byBook[bid]; if (bc) for (var j = 1; j <= bc.ch; j++) outc.push(bid + ':' + j); });
      return outc;
    }
    if (PLAN_CACHE[c.id + ':list']) return PLAN_CACHE[c.id + ':list'];
    var out = [];
    if (c.order) {
      c.order.forEach(function (bid) { var bo = byBook[bid]; if (bo) for (var j = 1; j <= bo.ch; j++) out.push(bid + ':' + j); });
      return (PLAN_CACHE[c.id + ':list'] = out);
    }
    BOOKS.forEach(function (b) {
      if (c.books && c.books.indexOf(b.id) < 0) return;
      if (c.test && c.test !== 'ALL' && b.t !== c.test) return;
      for (var i = 1; i <= b.ch; i++) out.push(b.id + ':' + i);
    });
    return (PLAN_CACHE[c.id + ':list'] = out);
  }
  /* 장 목록을 N일로 고르게 나눈다 — 나머지는 앞쪽 날에 하나씩 더 붙여 마지막 날이 비지 않게 */
  function courseDays(c) {
    if (c.fixed) {
      /* 고정 일정표(맥체인 1842): 하루하루의 본문이 정해져 있다 — data/plans.js */
      if (PLAN_CACHE[c.id + ':days']) return PLAN_CACHE[c.id + ':days'];
      var fx = (BC.v12plans && BC.v12plans[c.id]) || [];
      return (PLAN_CACHE[c.id + ':days'] = fx);
    }
    if (c.id === 'custom') {
      var cl = courseChapters(c), cb = Math.floor(cl.length / c.days), cr = cl.length % c.days;
      var cd = [], ck = 0;
      for (var dd = 0; dd < c.days; dd++) { var cn = cb + (dd < cr ? 1 : 0); cd.push(cl.slice(ck, ck + cn)); ck += cn; }
      return cd;
    }
    if (PLAN_CACHE[c.id + ':days']) return PLAN_CACHE[c.id + ':days'];
    var list = courseChapters(c);
    var base = Math.floor(list.length / c.days), rem = list.length % c.days;
    var days = [], k = 0;
    for (var d = 0; d < c.days; d++) {
      var n = base + (d < rem ? 1 : 0);
      days.push(list.slice(k, k + n));
      k += n;
    }
    return (PLAN_CACHE[c.id + ':days'] = days);
  }
  function planDayNo(key) { return Math.round(new Date(String(key) + 'T00:00:00').getTime() / 86400000); }
  function planCur() {
    var p = S.plan;
    if (!p || !p.id) return null;
    var c = courseById(p.id);
    if (!c) return null;
    var start = /^\d{4}-\d{2}-\d{2}$/.test(String(p.start || '')) ? p.start : dayKey();
    return { c: c, start: start, days: courseDays(c), chapters: courseChapters(c) };
  }
  function planDayIdx(p) {
    var d = planDayNo(dayKey()) - planDayNo(p.start);
    if (d < 0) d = 0;
    return Math.min(d, p.days.length - 1);
  }
  function planKeyRead(k) {
    var p = String(k).split(':');
    return isRead(p[0], parseInt(p[1], 10) || 0);
  }
  function planDayDone(p, i) {
    var arr = p.days[i] || [];
    if (!arr.length) return false;
    for (var j = 0; j < arr.length; j++) { if (!planKeyRead(arr[j])) return false; }
    return true;
  }
  /* 그 날 배정의 첫 미완료 장(없으면 첫 장) — 날짜 칸을 누르면 바로 그 장으로 */
  function planDayTarget(p, i) {
    var arr = p.days[i] || [];
    for (var j = 0; j < arr.length; j++) { if (!planKeyRead(arr[j])) return arr[j]; }
    return arr[0] || null;
  }
  function planInfo() {
    var p = planCur();
    if (!p) return null;
    var idx = planDayIdx(p), today = p.days[idx] || [];
    var readCh = 0, daysDone = 0, todayDone = 0, first = -1;
    for (var i = 0; i < p.chapters.length; i++) { if (planKeyRead(p.chapters[i])) readCh++; }
    for (var d = 0; d < p.days.length; d++) {
      if (planDayDone(p, d)) daysDone++;
      else if (first < 0) first = d;
    }
    for (var t = 0; t < today.length; t++) { if (planKeyRead(today[t])) todayDone++; }
    var behind = 0;
    for (var b = 0; b < idx; b++) { if (!planDayDone(p, b)) behind++; }
    var ahead = 0;
    for (var a = idx + 1; a < p.days.length; a++) { if (planDayDone(p, a)) ahead++; else break; }
    /* 오늘 안에서 아직 안 읽은 첫 장 → 없으면 가장 앞선 미완료 날의 첫 장 */
    var next = null;
    for (var n = 0; n < today.length; n++) { if (!planKeyRead(today[n])) { next = today[n]; break; } }
    if (!next && first >= 0) {
      var arr = p.days[first];
      for (var q = 0; q < arr.length; q++) { if (!planKeyRead(arr[q])) { next = arr[q]; break; } }
    }
    return {
      p: p, idx: idx, today: today, todayDone: todayDone,
      readCh: readCh, totalCh: p.chapters.length, pct: pctOf(readCh, p.chapters.length),
      daysDone: daysDone, behind: behind, ahead: ahead,
      firstOpen: first, finished: first < 0, next: next
    };
  }
  function planStatus(st) {
    if (st.finished) return { t: '코스 완료', cls: 'ok' };
    if (st.behind > 0) return { t: st.behind + '일 밀림', cls: 'late' };
    if (st.todayDone >= st.today.length) return { t: '오늘 분량 완료', cls: 'ok' };
    if (st.ahead > 0) return { t: st.ahead + '일 앞섬', cls: 'ahead' };
    return { t: '정상 진행', cls: 'ok' };
  }
  /* 코스 달성 연속 일수 (v8.0)
     날마다의 달성 여부는 저장하지 않는다 — 이미 있는 읽음 기록(S.read)으로 그날 배정을 다 읽었는지
     계산할 수 있어서, 별도 카운터와 실제 진도가 어긋날 일이 없다.
     오늘 배정을 아직 다 읽지 않았으면 어제까지의 연속을 이어서 보여 준다(아침에 0으로 초기화되지 않게). */
  function planStreak(st) {
    if (!st) return { cur: 0, best: 0, today: false };
    var done = [], d;
    for (d = 0; d < st.p.days.length; d++) done[d] = planDayDone(st.p, d);
    var todayDone = st.today.length > 0 && st.todayDone >= st.today.length;
    var cur = 0, i = st.idx;
    if (!done[i]) i--;
    while (i >= 0 && done[i]) { cur++; i--; }
    var best = 0, run = 0;
    for (d = 0; d < done.length; d++) {
      if (done[d]) { run++; if (run > best) best = run; } else run = 0;
    }
    return { cur: cur, best: best, today: todayDone };
  }
  /* 오늘 배정의 마지막 장을 읽은 순간에만 돌려 주는 축하 문구 (읽음 표시를 지울 때는 빈 문자열) */
  function planDoneMsg(beforeDone) {
    var st = planInfo();
    if (!st || !st.today.length) return '';
    if (beforeDone || st.todayDone < st.today.length) return '';
    var ps = planStreak(st);
    if (st.finished) return '🎉 코스 완주! ' + st.p.c.short + (ps.cur > 1 ? ' · ' + ps.cur + '일 연속' : '');
    return '🎉 ' + (st.idx + 1) + '일째 완료! ' + st.p.c.short + (ps.cur > 1 ? ' · ' + ps.cur + '일 연속' : '');
  }
  /* 축하 줄 — 오늘 분량을 마쳤으면 축하, 아니면 이어 오는 연속 일수만 조용하게 */
  function planStreakHtml(st) {
    var ps = planStreak(st);
    if (ps.today) {
      return '<div class="pcele"><span class="pce">🎉</span><span>' +
        (st.finished ? '코스 완주! ' : (st.idx + 1) + '일째 완료! ') +
        (ps.cur > 1 ? '<b>' + ps.cur + '일 연속</b> 달성' : '오늘 분량을 다 읽었어요') +
        (ps.best > ps.cur ? ' · 최장 ' + ps.best + '일' : '') +
        '</span></div>';
    }
    if (ps.cur > 1) {
      /* 오늘 남은 장수는 위줄(오늘 n / m장)과 하루 목표 카드가 이미 말한다 — 여기선 연속만 */
      return '<div class="pstreak"><span>🔥</span><span><b>' + ps.cur + '일 연속</b> 달성 중</span></div>';
    }
    return '';
  }
  /* 최근 2주 페이스 → 코스 추천 (v9.0)
     장마다의 읽은 날은 S.read(처음 읽은 시각)과 S.days 중 큰 쪽으로 센다 — 예전 기록은 시각이 없을 수 있다.
     추천에만 쓰고 저장하지 않는다(코스를 고르는 순간에만 기존 S.plan 이 바뀐다). */
  function paceInfo(span) {
    span = span || 14;
    var dayMap = {}, list = [], now = new Date();
    for (var i = 0; i < span; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var k = dayKey(d);
      dayMap[k] = 0; list.push(k);
    }
    for (var rk in S.read) {
      if (!S.read[rk]) continue;
      var t = new Date(S.read[rk]);
      if (isNaN(t.getTime())) continue;
      var tk = dayKey(t);
      if (tk in dayMap) dayMap[tk]++;
    }
    list.forEach(function (k) { if ((S.days[k] || 0) > dayMap[k]) dayMap[k] = S.days[k]; });
    var total = 0, days = 0;
    list.forEach(function (k) { if (dayMap[k] > 0) { total += dayMap[k]; days++; } });
    return { span: span, total: total, days: days, perDay: total / span, perRead: days ? total / days : 0 };
  }
  function coursePerDay(c) { return courseChapters(c).length / c.days; }
  /* 지금 페이스보다 하루 분량이 무겁지 않은 코스 중 가장 알찬 것 — '무리한 분량이 하루를 포기하게 만든다'는 기준 */
  function pacePick(pace) {
    var best = null;
    COURSES.forEach(function (c) {
      var pd = coursePerDay(c);
      if (pd <= pace + 0.05 && (!best || pd > best.pd)) best = { c: c, pd: pd };
    });
    if (!best) { var g = courseById('psalm150'); best = { c: g, pd: coursePerDay(g) }; }
    return best;
  }
  function paceNum(v) { return String(Math.round(v * 10) / 10); }
  function paceLineHtml() {
    var pc = paceInfo(14), pick = pacePick(pc.perDay);
    var cur = S.plan && S.plan.id;
    var head, sub;
    if (pc.total > 0) {
      head = '최근 2주 하루 <b>' + paceNum(pc.perDay) + '장</b> · <b>' + esc(pick.c.short) + '</b> 추천';
      sub = pc.days + '일 읽고 ' + pc.total + '장 · 하루 ' + paceNum(pick.pd) + '장 코스로 무리 없이';
    } else {
      head = '최근 2주 기록 없음 · 가장 완만한 <b>' + esc(pick.c.short) + '</b>부터';
      sub = '하루 ' + paceNum(pick.pd) + '장 · 며칠 읽으면 이 페이스에 맞춰 다시 골라 드립니다';
    }
    var tail = cur === pick.c.id
      ? '<span class="pfok">지금 코스와 잘 맞아요</span>'
      : '<button class="pfacebtn" data-act="setcourse" data-c="' + pick.c.id + '">이 코스로</button>';
    return '<div class="pface"><div class="pfmain"><span class="pfi">🧭</span>' +
      '<span>' + head + '<i class="pfsub">' + esc(sub) + '</i></span></div>' + tail + '</div>';
  }
  /* 홈 코스 카드의 페이스 요약 (v10.0)
     최근 2주의 실제 페이스와 코스가 요구하는 하루 분량을 한 줄에 놓고, 이 페이스라면 언제 끝나는지 적는다.
     Olive Tree 읽기 플랜이 남은 분량으로 '예상 완료일'을 계산해 보여 주는 구조를 우리 계산으로 옮긴 것이며,
     새로 저장하는 값은 없다(모두 S.read·S.days·코스 정의에서 매번 계산). */
  function finishLabel(days) {
    var d = new Date();
    d.setDate(d.getDate() + Math.max(1, Math.ceil(days)));
    var y = d.getFullYear(), thisY = new Date().getFullYear();
    return (y === thisY ? '' : y + '년 ') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function finishDateFull(days) {
    var d = new Date();
    d.setDate(d.getDate() + Math.max(1, Math.ceil(days)));
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  /* 완주 전망 문구 (v11.0)
     Olive Tree는 완료 목표를 정하지 않으면 '남은 분량으로 계산한 예상일'을 보여 주고, 목표를 정하면 그 목표일을 대신 보여 준다.
     우리는 목표일을 따로 정하지 않으므로, 지금 페이스로 계산한 날짜가 유일한 전망이다.
     다만 2년을 넘는 날짜('2030년 2월')는 사실이어도 오늘 읽는 사람에게는 청구서처럼 읽힌다.
     그때는 날짜 대신 '약 N일'로 낮추고, 날짜 자체는 툴팁(title)에만 남긴다 — 정보는 잃지 않고 부담만 덜어 낸다. */
  function finishPhrase(days) {
    days = Math.max(1, Math.ceil(days));
    if (days <= 730) return '이 페이스면 <b>' + finishLabel(days) + '</b> 완주';
    if (days <= 3650) return '완주까지 <b>약 ' + days.toLocaleString() + '일</b>';
    return '완주까지 <b>10년 이상</b>';
  }
  function paceHomeHtml(st) {
    var pc = paceInfo(14), pick = pacePick(pc.perDay);
    var head, sub;
    if (!st) {
      if (pc.total > 0) {
        head = '최근 2주 하루 <b>' + paceNum(pc.perDay) + '장</b> · <b>' + esc(pick.c.short) + '</b> 추천';
        sub = '하루 ' + paceNum(pick.pd) + '장 · 지금 페이스에 가장 알찬 코스';
      } else {
        head = '아직 기록이 없어요 · <b>' + esc(pick.c.short) + '</b>부터';
        sub = '하루 ' + paceNum(pick.pd) + '장 · 가장 완만한 코스';
      }
      return '<div class="pfh new"><button class="pfhmain" data-act="plansheet" aria-label="코스와 페이스 자세히">' +
        '<span class="pfhi">🧭</span><span class="pfht">' + head + '<i class="pfhs">' + esc(sub) + '</i></span></button>' +
        '<button class="pfhbtn" data-act="setcourse" data-c="' + pick.c.id + '">이 코스로</button></div>';
    }
    var need = coursePerDay(st.p.c), remain = st.totalCh - st.readCh;
    var tip = '';
    if (st.finished) {
      head = '코스를 모두 읽었어요';
      sub = '최근 2주 하루 ' + paceNum(pc.perDay) + '장 · 다음 코스를 골라도 됩니다';
    } else if (pc.total === 0 || pc.perDay < 0.1) {
      head = '코스는 하루 <b>' + paceNum(need) + '장</b> 필요';
      sub = '최근 2주 기록 없음 · 며칠 읽으면 실제 페이스에 맞춰 다시 골라 드려요';
    } else {
      var days = Math.ceil(remain / pc.perDay);
      head = '최근 2주 하루 <b>' + paceNum(pc.perDay) + '장</b>' +
        (remain > 0 ? ' · ' + finishPhrase(days) : '');
      sub = '코스 필요 하루 ' + paceNum(need) + '장' +
        (pc.perDay + 0.05 < need ? (pc.perDay < need * 0.8 ? ' · 완만한 코스도 있어요' : '') : ' · 지금 페이스와 맞아요');
      if (remain > 0 && days > 730) tip = '지금 페이스로는 ' + finishDateFull(days) + ' 완주 · 남은 ' + remain.toLocaleString() + '장';
    }
    return '<button class="pfh" data-act="plansheet" aria-label="코스와 페이스 자세히"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' +
      '<span class="pfhi">🧭</span><span class="pfht">' + head + '<i class="pfhs">' + esc(sub) + '</i></span>' +
      '<span class="pfha">›</span></button>';
  }
  function chRef(k) {
    var p = String(k).split(':'), b = byBook[p[0]];
    return { book: p[0], ch: parseInt(p[1], 10) || 1, abbr: b ? b.abbr : '', name: b ? b.name : '', href: '#/bible/' + p[0] + '/' + (parseInt(p[1], 10) || 1) };
  }
  function chLabel(k) { var r = chRef(k); return (r.abbr || r.book) + ' ' + r.ch + '장'; }
  function chLong(k) { var r = chRef(k); return (r.name || r.book) + ' ' + r.ch + '장'; }
  function setCourse(id) {
    var c = courseById(id);
    if (!c) return null;
    S.plan = { id: id, start: dayKey(), at: new Date().toISOString() };
    saveState();
    return c;
  }
  function clearCourse() {
    S.plan = null;
    saveState();
  }
  /* 오늘로 당겨오기 — 밀린 날을 읽은 것으로 치지 않고 '오늘'만 첫 미완료 날로 옮긴다 */
  function catchUpPlan() {
    var st = planInfo();
    if (!st) return { ok: false, msg: '코스가 없습니다' };
    if (st.finished) return { ok: false, msg: '이미 코스를 모두 읽었어요' };
    if (st.firstOpen >= st.idx) return { ok: false, msg: '밀린 날이 없습니다' };
    var skipped = st.idx - st.firstOpen;
    var target = st.p.days[st.firstOpen][0] || '';
    S.plan.start = dayKeyWith(-st.firstOpen);
    if (S.plan.at == null) S.plan.at = new Date().toISOString();
    saveState();
    return { ok: true, skipped: skipped, msg: '밀린 ' + skipped + '일을 건너뛰고 ' + chLong(target) + '부터 이어갑니다' };
  }
  function dayKeyWith(offset) {
    var d = new Date();
    d.setDate(d.getDate() + (offset || 0));
    return dayKey(d);
  }
  function planChipHtml(k) {
    var on = planKeyRead(k), r = chRef(k);
    return '<button class="pch' + (on ? ' on' : '') + '" data-go="' + r.href + '" title="' + esc(chLong(k)) + (on ? ' · 읽음' : '') + '">' +
      '<i>' + (on ? '✓' : '○') + '</i>' + esc(chLabel(k)) + '</button>';
  }
  function planCardHtml() {
    var st = planInfo();
    if (!st) {
      return '<section class="card plancard" id="plancard">' +
        '<div class="phd"><span class="plbl">📅 통독 코스</span>' +
        '<button class="pchg" data-act="plansheet">자세히</button></div>' +
        '<p class="pnone">코스를 고르면 오늘 읽을 장을 앱이 정해 드립니다. 하루 1~3장의 <b>완만한 코스</b>도 있으니 부담 없는 쪽으로 시작해도 됩니다. 밀린 날은 <b>오늘로 당겨오기</b>로 정리합니다.</p>' +
        paceHomeHtml(null) +
        '<div class="pccs">' + COURSES.map(function (c) {
          var n = courseChapters(c).length;
          return '<button class="pcc' + (c.id === 'year' ? ' wide' : '') + '" data-act="setcourse" data-c="' + c.id + '">' +
            '<b>' + esc(c.short) + (c.soft ? ' <i class="psoft">완만</i>' : '') + '</b>' +
            '<span>' + n.toLocaleString() + '장 · 하루 ' + (Math.round(n / c.days * 10) / 10) + '장</span></button>';
        }).join('') + '<button class="pcc wide" data-act="v12custom"><b>➕ 맞춤 코스</b><span>권과 기간을 내가 정하기</span></button></div></section>';
    }
    var p = st.p, s = planStatus(st);
    return '<section class="card plancard on" id="plancard">' +
      '<div class="phd"><span class="plbl">📅 ' + esc(p.c.short) + '</span>' +
      '<span class="ppill ' + s.cls + '">' + esc(s.t) + '</span>' +
      '<button class="pchg" data-act="plansheet">바꾸기</button></div>' +
      '<div class="pday"><b>' + (st.idx + 1) + '일째</b><span>/ ' + p.days.length + '일 · 오늘 ' + st.todayDone + ' / ' + st.today.length + '장</span></div>' +
      '<div class="planbar"><i style="width:' + st.pct + '%"></i></div>' +
      '<div class="pmeta"><span>코스 ' + st.readCh.toLocaleString() + ' / ' + st.totalCh.toLocaleString() + '장 · ' + st.pct + '%</span>' +
      (st.finished ? '<span class="pok">코스를 모두 읽었어요</span>' : '') + '</div>' +
      paceHomeHtml(st) +
      planStreakHtml(st) +
      '<div class="pchs">' + st.today.map(planChipHtml).join('') + '</div>' +
      (st.behind > 0 ? '<div class="pbehind"><span>밀린 날 ' + st.behind + '일</span>' +
        '<button class="pbtn" data-act="catchup">오늘로 당겨오기</button></div>' : '') +
      '</section>';
  }
  /* 성경 탭용 한 줄 코스 띠 */
  function planStripHtml() {
    var st = planInfo();
    if (!st) {
      return '<div class="planstrip" id="planstrip"><button class="psh" data-act="plansheet">' +
        '<b>📅 통독 코스</b><span>' + COURSES.length + '종 · 맥체인·역사순·주제별</span></button></div>';
    }
    var s = planStatus(st), ps = planStreak(st);
    return '<div class="planstrip" id="planstrip">' +
      '<button class="psh" data-act="plansheet"><b>📅 ' + esc(st.p.c.short) + '</b>' +
      '<span>' + (st.idx + 1) + '일째 · ' + esc(s.t) + (ps.cur > 1 ? ' · ' + ps.cur + '연속' : '') + '</span></button>' +
      '<div class="pchs">' + st.today.map(planChipHtml).join('') + '</div>' +
      (st.behind > 0 ? '<button class="pbtn tiny" data-act="catchup">오늘로 당겨오기 · ' + st.behind + '일</button>' : '') +
      '</div>';
  }
  /* 하단 고정 바의 코스 줄 — 지금 장이 오늘 배정인지, 다음 배정 장이 어디인지 */
  function planBarHtml(b, ch) {
    var st = planInfo();
    if (!st) return '';
    if (st.finished) {
      var pf = planStreak(st);
      return '<button class="rbmplan done" data-act="plansheet">📅 코스 완료' + (pf.cur > 1 ? ' · ' + pf.cur + '연속' : '') + '</button>';
    }
    var key = b.id + ':' + ch;
    var inToday = st.today.indexOf(key) >= 0;
    var ps = planStreak(st);
    var nxt = st.next;
    var doneToday = st.today.length > 0 && st.todayDone >= st.today.length;
    var txt;
    if (doneToday) {
      /* 오늘 배정을 다 읽은 뒤에는 '몇 장 남음'이 아니라 축하와 연속 일수를 보여 준다 */
      txt = '🎉 오늘 완료 ✓' + (ps.cur > 1 ? ' ' + ps.cur + '연속' : '');
    } else {
      txt = (inToday ? '📅 오늘 코스 ' : '📅 ' + (st.idx + 1) + '일째 ') + st.todayDone + '/' + st.today.length + '장';
      if (nxt && nxt !== key) txt += ' › ' + chLabel(nxt);
    }
    return '<button class="rbmplan' + (doneToday ? ' done' : '') + '" data-act="planjump" data-k="' + esc(nxt && nxt !== key ? nxt : '') + '"' +
      (nxt && nxt !== key ? ' title="' + esc(chLong(nxt) + '로 이동') + '"' : ' title="통독 코스 열기"') + '>' + esc(txt) + '</button>';
  }
  function openPlanSheet() {
    var st = planInfo();
    var cur = st ? st.p.c.id : '';
    var rec = pacePick(paceInfo(14).perDay);
    var strip = '';
    if (st) {
      var from = Math.max(0, st.idx - 3), to = Math.min(st.p.days.length - 1, st.idx + 3);
      strip = '<div class="pweek">' + (from > 0 ? '<span class="pwmore">…</span>' : '');
      for (var i = from; i <= to; i++) {
        var dn = planDayDone(st.p, i);
        var tgt = planDayTarget(st.p, i);
        strip += '<button class="pwcell' + (i === st.idx ? ' today' : '') + (dn ? ' done' : (i < st.idx ? ' miss' : '')) + '"' + (tgt ? ' data-go="' + chRef(tgt).href + '"' : '') + ' data-i="' + i + '"' +
          ' aria-label="' + (i + 1) + '일째' + (dn ? ' · 완료' : '') + '"><span class="pwn">' + (i + 1) + '</span>' +
          '<span class="pwm">' + (dn ? '✓' : '') + '</span></button>';
      }
      strip += (to < st.p.days.length - 1 ? '<span class="pwmore">…</span>' : '') + '</div>';
    }
    var status = st ? '<div class="sblock" style="margin-bottom:10px">' + esc(planStatus(st).t) + ' · 코스 ' +
      st.readCh.toLocaleString() + ' / ' + st.totalCh.toLocaleString() + '장 (' + st.pct + '%)' +
      (st.behind > 0 ? ' · 밀린 날 ' + st.behind + '일' : '') +
      (function () {
        var ps = planStreak(st);
        if (!ps.cur && !ps.best) return '';
        return ' · ' + (ps.cur > 1 ? ps.cur + '일 연속' : '연속 0일') + (ps.best > ps.cur ? ' (최장 ' + ps.best + '일)' : '');
      })() + '</div>' + planStreakHtml(st) : '';
    var acts = st ? '<div class="sacts" style="margin:10px 0 4px">' +
      (st.behind > 0 ? '<button class="btn primary" data-act="catchup">오늘로 당겨오기</button>' : '') +
      (st.next ? '<button class="btn" data-go="' + chRef(st.next).href + '">오늘 분량 이어 읽기</button>' : '') +
      '<button class="btn" data-act="planclear">코스 그만두기</button></div>' : '';
    var rows = '<div class="slabel">코스 고르기 · ' + COURSES.length + '종</div>' + COURSES.map(function (c) {
      var n = courseChapters(c).length;
      return '<button class="prow' + (cur === c.id ? ' on' : '') + '" data-act="setcourse" data-c="' + c.id + '">' +
        '<span class="pmain"><b>' + esc(c.name) + (c.soft ? ' <i class="psoft">완만</i>' : '') +
        (c.id === rec.c.id && cur !== c.id ? ' <i class="prec">추천</i>' : '') + (cur === c.id ? ' ✓' : '') + '</b><span>' + esc(c.note) + '</span></span>' +
        '<span class="pmeta2">' + n.toLocaleString() + '장 · ' + c.days + '일<br>하루 ' + (Math.round(n / c.days * 10) / 10) + '장</span></button>';
    }).join('') + v12CustomRowHtml(cur);
    var body = strip + status + paceLineHtml() + acts +
      '<p class="sblock sub" style="margin-bottom:12px">오늘 배정은 시작일로 계산합니다. 밀린 날은 ‘오늘로 당겨오기’로 오늘로 옮기며, 건너뛴 장은 읽은 것으로 치지 않습니다.</p>' +
      rows;
    openSheetRaw(sheetShell('통독 코스', '읽기 플랜', body));
  }

  function isBm(ref) { return S.bookmarks.some(function (b) { return b.ref === ref; }); }
  function toggleBm(ref) {
    if (isBm(ref)) {
      S.bookmarks = S.bookmarks.filter(function (b) { return b.ref !== ref; });
      saveState();
      toast('북마크를 해제했어요');
      return false;
    }
    S.bookmarks.unshift({ ref: ref, at: new Date().toISOString() });
    saveState();
    toast('북마크에 담았어요');
    return true;
  }

  function refInfo(ref) {
    var p = String(ref).split(':');
    var type = p[0], id = p[1];
    if (type === 'bv' && p.length >= 4) {
      var bb = byBook[p[1]];
      if (!bb) return null;
      return {
        type: 'verse', id: p[1] + '-' + p[2] + '-' + p[3],
        title: bb.name + ' ' + p[2] + ':' + p[3], emoji: '📖', label: '본문',
        href: '#/bible/' + p[1] + '/' + p[2] + '?v=' + p[3]
      };
    }
    if (type === 'verse') {
      var vv = byVerse[id];
      if (!vv) return null;
      return { type: type, id: id, item: vv, title: vv.ref, emoji: '📖', label: '구절', href: '#/verse/' + id };
    }
    var it = byId[type] && byId[type][id];
    if (!it) return null;
    var title = it.title || it.name || it.word || id;
    var emoji = it.emoji || (type === 'word' ? '🔤' : '•');
    var label = { sit: '상황', bg: '배경', word: '원어', per: '인물' }[type] || '';
    var href = '#/' + ({ sit: 'sit', bg: 'bg', word: 'word', per: 'per' }[type]) + '/' + id;
    return { type: type, id: id, item: it, title: title, emoji: emoji, label: label, href: href };
  }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#131110' : '#f6f2ea');
    var btn = document.getElementById('themeBtn');
    if (btn) btn.textContent = t === 'dark' ? '☀' : '☾';
  }
  (function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(TH_KEY); } catch (e) { }
    if (!saved) {
      saved = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    applyTheme(saved);
  })();

  /* ---------- search index ---------- */
  var IDX = null;
  function flatText(v, out) {
    out = out || [];
    if (v == null) return out;
    if (typeof v === 'string' || typeof v === 'number') out.push(String(v));
    else if (Array.isArray(v)) v.forEach(function (x) { flatText(x, out); });
    else if (typeof v === 'object') Object.keys(v).forEach(function (k) { flatText(v[k], out); });
    return out;
  }
  function buildIdx() {
    if (IDX) return IDX;
    function mk(list, headFields) {
      return list.map(function (it) {
        var head = headFields.map(function (f) { return it[f] || ''; }).join(' ');
        return {
          it: it,
          head: norm(head + ' ' + (it.tags || []).join(' ') + ' ' + (it.keywords || []).join(' ')),
          body: norm(flatText(it, []).join(' '))
        };
      });
    }
    IDX = {
      sit: mk(SIT, ['title', 'sub']),
      bg: mk(BGS, ['title', 'era', 'summary']),
      word: mk(WDS, ['word', 'translit', 'gloss', 'lang']),
      per: mk(CHS, ['name', 'oneLine']),
      verse: VRS.map(function (v) {
        var bk = byBook[v.b] || {};
        var short = (bk.abbr || '') + v.ch + ':' + v.v;
        return {
          it: v,
          head: norm(v.ref + ' ' + (bk.name || '') + ' ' + (bk.abbr || '') + ' ' + short + ' ' +
            String(v.ch) + ':' + String(v.v) + ' ' + (bk.g || '') + ' ' + (v.tags || []).join(' ')),
          body: norm(flatText({ gist: v.gist, background: v.background, message: v.message, src: v.src }, []).join(' '))
        };
      })
    };
    return IDX;
  }
  function searchAll(qraw) {
    var q = norm(qraw);
    var out = [];
    if (!q) return out;
    var idx = buildIdx();
    var refLike = q.indexOf(':') >= 0;
    function run(key, type) {
      var hits = [];
      idx[key].forEach(function (row) {
        var sc = 0;
        if (row.head.indexOf(q) >= 0) sc = 9;
        else if (row.body.indexOf(q) >= 0) sc = 2;
        if (sc && type === 'verse' && refLike && sc === 9) sc = 12;
        if (sc) hits.push({ item: row.it, score: sc });
      });
      hits.sort(function (a, b) { return b.score - a.score; });
      if (hits.length) out.push({ type: type, hits: hits });
    }
    run('sit', 'sit'); run('verse', 'verse'); run('bg', 'bg'); run('per', 'per'); run('word', 'word');
    var ORDER = ['sit', 'verse', 'bg', 'per', 'word'];
    out.sort(function (a, b) {
      return (b.hits[0].score - a.hits[0].score) || (ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
    });
    return out;
  }

  /* ---------- 성경 본문 (권별 JSON · 지연 로드 + 메모리 캐시) ---------- */
  var BB = { cache: {}, done: {}, idx: null, idxReq: null, kv: null };
  var AFTER = [];

  function bookFile(b) {
    var n = (bookIdx[b.id] || 0) + 1;
    return './data/bible/' + (n < 10 ? '0' + n : String(n)) + '_' + b.id + '.json';
  }
  function loadBook(b) {
    if (BB.cache[b.id]) return BB.cache[b.id];
    var p = fetch(bookFile(b), { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
    p.then(function (d) { BB.cache[b.id] = p; BB.done[b.id] = d; }, function () { delete BB.cache[b.id]; delete BB.done[b.id]; });
    BB.cache[b.id] = p;
    return p;
  }
  function keyVerseMap() {
    if (BB.kv) return BB.kv;
    var m = {};
    VRS.forEach(function (v) { m[v.b + ':' + v.ch + ':' + v.v] = v.id; });
    return (BB.kv = m);
  }
  function keyVersesOf(bookId, ch) {
    return VRS.filter(function (v) { return v.b === bookId && (!ch || v.ch === ch); });
  }

  /* ---------- 책 개관 · 장 배경 (지연 로드) ---------- */
  var INTRO = { cache: {}, done: {}, req: {} };
  function introFile(b) {
    var n = (bookIdx[b.id] || 0) + 1;
    return './data/intro/' + (n < 10 ? '0' + n : String(n)) + '_' + b.id + '.json';
  }
  function loadIntro(b) {
    if (INTRO.done[b.id]) return Promise.resolve(INTRO.done[b.id]);
    if (INTRO.req[b.id]) return INTRO.req[b.id];
    var p = fetch(introFile(b), { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) { INTRO.done[b.id] = d; return d; }, function (e) { delete INTRO.req[b.id]; throw e; });
    INTRO.req[b.id] = p;
    return p;
  }
  function introOf(b, ch) {
    var d = INTRO.done[b.id];
    if (!d || !d.ch) return null;
    var e = d.ch[ch - 1];
    if (!e) return null;
    if (Array.isArray(e)) return { s: e[0] || '', g: e[1] || '', p: e[2] || '' };
    return { s: e.s || '', g: e.g || '', p: e.p || '' };
  }

  var UI = { bookOpen: {}, chapOpen: {}, hlFilter: '', hlEdit: '', noteSort: 'recent', noteQ: '', noteB: '', noteCh: '' };
  var SHEET_OPEN = false;
  var SHEET_PUSHED = false;
  var SHEET_CLOSING = false;
  var AFTER_SHEET_NAV = null;

  function guideSection(title, body) {
    if (!body) return '';
    return '<div class="gi"><div class="gl">' + esc(title) + '</div><div class="gb">' + body + '</div></div>';
  }

  function bookGuideHtml(b, open) {
    var g = b.guide;
    if (!g) return '';
    var structure = (g.structure || []).map(function (r) {
      return '<div class="gst"><span class="gsr">' + esc(r[0]) + '</span><span class="gsd">' + esc(r[1]) + '</span></div>';
    }).join('');
    var themes = (g.themes || []).map(function (t) { return '<span class="tagpill">' + esc(t) + '</span>'; }).join('');
    var people = (g.people || []).map(function (p) { return '<span class="tagpill p">' + esc(p) + '</span>'; }).join('');
    var words = (g.words || []).map(function (id) {
      var w = byId.word[id];
      return w ? '<button class="rchip" data-go="#/word/' + w.id + '">' + esc(w.word) + ' ' + esc(w.gloss) + '</button>' : '';
    }).join('');
    var body = '' +
      '<div class="gbox">' +
      '<div class="gintro"><p>' + esc(g.purpose || '') + '</p></div>' +
      '<div class="grow"><span class="gkey">시대</span><span class="gval">' + esc(g.era || '') + '</span></div>' +
      '<div class="grow"><span class="gkey">저자·연대</span><span class="gval">' + esc(g.author || '') + (g.date ? ' · ' + esc(g.date) : '') + '</span></div>' +
      guideSection('핵심 신학', esc(g.theology || '')) +
      (structure ? guideSection('전체 구조', '<div class="gstbox">' + structure + '</div>') : '') +
      (themes ? guideSection('핵심 주제', '<div class="tagwrap">' + themes + '</div>') : '') +
      (people ? guideSection('관련 인물', '<div class="tagwrap">' + people + '</div>') : '') +
      (words ? guideSection('핵심 원어', '<div class="related">' + words + '</div>') : '') +
      (g.debate ? '<div class="caution"><b>해석 주의</b>' + esc(g.debate) + '</div>' : '') +
      srcLine(g.sources) +
      '</div>';
    return '<div class="guide ' + (open ? 'on' : '') + '" data-guide="' + b.id + '">' +
      '<button class="ghead" data-act="gtoggle" data-b="' + b.id + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="ge">📜</span><span class="gt"><b>' + esc(b.name) + ' 개관</b>' +
      '<span class="gs">' + esc((g.era || '').split('(')[0]) + ' · ' + esc((g.author || '').split('.')[0]) + '</span></span>' +
      '<span class="gchev">' + (open ? '▴' : '▾') + '</span></button>' +
      '<div class="gcollapse">' + body + '</div></div>';
  }

  function chapterIntroHtml(b, ch) {
    var it = introOf(b, ch);
    if (!it) {
      return '<div class="chapintro" id="chapintro"><div class="skel"><span class="spin"></span> 이 장의 배경을 불러오는 중…</div></div>';
    }
    var open = UI.chapOpen[b.id + ':' + ch] === true;
    return '<div class="chapintro' + (open ? ' wide' : '') + '" id="chapintro">' +
      '<button class="cihead" data-act="citoggle" data-b="' + b.id + '" data-ch="' + ch + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="cie">🗺️</span><span class="cit"><b>' + ch + '장 한눈에</b><span class="cis">' + esc(it.s) + '</span></span><span class="gchev">' + (open ? '▴' : '▾') + '</span></button>' +
      '<div class="cibody">' +
      '<div class="ciline"><b>주요 내용</b>' + esc(it.s) + '</div>' +
      '<div class="ciline"><b>시대·지리·문화 배경</b>' + esc(it.g) + '</div>' +
      '<div class="ciline point"><b>읽기 포인트</b>' + esc(it.p) + '</div>' +
      '</div></div>';
  }

  function fillChapterIntro(b, ch) {
    var box = document.getElementById('chapintro');
    if (!box) return;
    box.outerHTML = chapterIntroHtml(b, ch);
  }

  /* ---------- 구절 원어 시트 ---------- */
  var VM_KEYS = {};
  function verseKey(b, ch, v) { return b + ':' + ch + ':' + v; }
  function verseMap(b, ch, v) { return VMAP[verseKey(b, ch, v)] || null; }
  function wordRow(w, i) {
    return '<div class="wcard" data-wrow="' + w.id + '">' +
      '<button class="whead" data-act="wmore" data-w="' + i + '">' +
      '<span class="ww serif">' + esc(w.word) + '</span>' +
      '<span class="wt"><b>' + esc(w.translit) + '</b><span>' + esc(w.gloss) + '</span></span>' +
      '<span class="gchev">▾</span></button>' +
      '<p class="wsum">' + esc(w.summary) + '</p>' +
      '<div class="wmore">' +
      '<p class="wbody">' + esc(w.body) + '</p>' +
      (w.caution ? '<div class="caution"><b>해석 주의</b>' + esc(w.caution) + '</div>' : '') +
      (w.apply ? '<div class="ciline point"><b>묵상 적용</b>' + esc(w.apply) + '</div>' : '') +
      (w.refs && w.refs.length ? '<div class="wrefs">' + w.refs.map(function (r) { return '<span>' + esc(r) + '</span>'; }).join('') + '</div>' : '') +
      '<button class="btn sm" data-go="#/word/' + w.id + '">원어 사전에서 자세히</button>' +
      '</div></div>';
  }
  function sheetShell(title, kicker, bodyHtml) {
    return '<div class="sheetbg" data-act="sheetclose"></div>' +
      '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="sgrab"></div>' +
      '<div class="shead"><div>' + (kicker ? '<div class="sk">' + esc(kicker) + '</div>' : '') +
      '<h2>' + esc(title) + '</h2></div>' +
      '<button class="sclose" data-act="sheetclose" aria-label="닫기">✕</button></div>' +
      '<div class="sbody">' + bodyHtml + '</div></div>';
  }
  function openSheetRaw(html) {
    var host = document.getElementById('sheetHost');
    if (!host) { host = document.createElement('div'); host.id = 'sheetHost'; document.body.appendChild(host); }
    host.innerHTML = html;
    host.classList.add('on');
    document.body.classList.add('sheetopen');
    SHEET_OPEN = true;
    /* 안드로이드 뒤로가기: 시트가 열린 동안 뒤로가기는 먼저 시트만 닫는다.
       시트를 열 때 히스토리 한 칸을 쌓아 두고, popstate에서 그 칸을 소비한다. */
    if (!SHEET_PUSHED) {
      try { history.pushState({ bcSheet: 1 }, '', location.hash || '#/home'); SHEET_PUSHED = true; } catch (e) { }
    }
    setTimeout(function () { var s = host.querySelector('.sheet'); if (s) s.classList.add('in'); }, 10);
  }
  function verseNav(b, ch, v) {
    var arr = (BB.done[b.id] && BB.done[b.id].ch && BB.done[b.id].ch[ch - 1]) || [];
    var max = arr.length || 0;
    return '<div class="snav">' +
      '<button class="svbtn" data-act="vstep" data-d="-1" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + v + '"' + (v <= 1 ? ' disabled' : '') + '>' +
      (v > 1 ? '‹ ' + (v - 1) + '절' : '‹ 이전') + '</button>' +
      '<span class="svpos">' + ch + '장 ' + v + '절' + (max ? ' / ' + max + '절' : '') + '</span>' +
      '<button class="svbtn" data-act="vstep" data-d="1" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + v + '"' + (max && v >= max ? ' disabled' : '') + '>' +
      (max && v < max ? (v + 1) + '절 ›' : '다음 ›') + '</button></div>';
  }
  function hlRow(b, ch, v) {
    var ref = 'bv:' + b.id + ':' + ch + ':' + v, cur = hlOf(ref);
    return '<div class="hrow"><span class="hlab">형광펜</span>' +
      Object.keys(HL_COLORS).map(function (c) {
        return '<button class="hlsw ' + c + (cur && cur.c === c ? ' on' : '') + '" data-act="hl" data-c="' + c +
          '" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + v + '" aria-label="' + HL_COLORS[c] + ' 형광펜" aria-pressed="' + (cur && cur.c === c ? 'true' : 'false') + '"></button>';
      }).join('') +
      '<button class="hlnone" data-act="hl" data-c="" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + v + '"' + (cur ? '' : ' disabled') + '>지우기</button></div>' +
      '<div class="hlnote"><input id="hlNote" data-ref="' + ref + '" type="text" maxlength="80" autocomplete="off" ' +
      'placeholder="' + (cur ? '한 줄 메모 · 왜 표시했는지' : '색을 고르면 한 줄 메모를 남길 수 있어요') + '" ' +
      'aria-label="형광펜 한 줄 메모" value="' + esc(cur && cur.n ? cur.n : '') + '">' +
      '<button class="hlnsave" data-act="hlnote" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + v + '">저장</button></div>';
  }
  function openVerseSheet(b, ch, v, text) {
    /* 원어 데이터는 지연 로딩 — 절 시트를 열면 받아서 칩을 채운다 */
    if (!LAZY_AT.word) {
      needGroup('word').then(function () {
        var h = document.getElementById('sheetHost');
        if (h && h.classList.contains('on')) openVerseSheet(b, ch, v, text);
      }, function () { });
    }
    var vm = verseMap(b.id, ch, v);
    var it = introOf(b, ch);
    var g = b.guide || {};
    var wordIds = (vm && vm.w ? vm.w : []).filter(function (id) { return byId.word[id]; });
    var bookWordIds = (g.words || []).filter(function (id) { return byId.word[id]; });
    if (!wordIds.length) wordIds = bookWordIds.slice(0, 3);
    var chips = wordIds.map(function (id) {
      var w = byId.word[id];
      return '<button class="wchip" data-act="wjump" data-wid="' + w.id + '"><span class="serif">' + esc(w.word) + '</span> ' + esc(w.translit.split(' (')[0]) + ' · ' + esc(w.gloss) + '</button>';
    }).join('');
    var rows = wordIds.map(function (id, i) { return wordRow(byId.word[id], i); }).join('');
    var vmText = vm ? vm.t : '';
    var context = it ? it.s : '';
    var meaning = vmText ? vmText : (g.theology || '');
    var kid = keyVerseMap()[b.id + ':' + ch + ':' + v];
    var bref = 'bv:' + b.id + ':' + ch + ':' + v;
    /* 이 절에 이미 쓴 노트 (v10.0) — YouVersion이 절 번호 표식을 누르면 노트가 열리는 것과 같은 길 */
    var mine = notesOfVerse(b.id, ch, v);
    var noteBlock = mine.length ? '<div class="slabel">이 절의 묵상 노트' + (mine.length > 1 ? ' ' + mine.length : '') + '</div>' +
      '<div class="snotes">' + mine.map(function (n) {
        return '<div class="snote"><div class="snoh"><b>' + esc(n.title || '제목 없음') + '</b>' +
          '<span>' + esc(fmtShort(n.updatedAt)) + '</span>' +
          '<button class="snoe" data-go="#/edit/' + esc(n.id) + '">수정</button></div>' +
          (n.body ? '<p class="snob">' + esc(n.body) + '</p>' : '') + '</div>';
      }).join('') + '</div>' : '';
    var body = '' +
      verseNav(b, ch, v) +
      '<blockquote class="serif stext">' + esc(text || '') + '</blockquote>' +
      hlRow(b, ch, v) +
      noteBlock +
      (chips ? '<div class="slabel">“' + esc(vm ? '이 절의 핵심 원어' : '이 책의 핵심 원어') + '”</div><div class="wchips">' + chips + '</div>' : '') +
      (meaning ? '<div class="slabel">' + (vm ? '문맥 속 참된 의미' : '이 책의 신학적 중심') + '</div><div class="sblock">' + esc(meaning) + '</div>' : '') +
      (context && !vmText ? '<div class="sblock sub">이 장의 흐름: ' + esc(context) + '</div>' : '') +
      (rows ? '<div class="slabel">단어별 원어 뜻</div>' + rows : '') +
      '<div class="sacts">' +
      '<button class="btn" data-act="copyv" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + v + '">📋 말씀 복사</button>' +
      '<button class="btn" data-act="bm" data-bm="' + bref + '">' + (isBm(bref) ? '★ 북마크됨' : '☆ 북마크') + '</button>' +
      '<button class="btn" data-act="note" data-ref="' + bref + '">📝 묵상 노트</button>' +
      '<button class="btn" data-act="v12card" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + v + '">🖼 말씀카드</button>' +
      (kid ? '<button class="btn" data-go="#/verse/' + kid + '">📖 해설</button>' : '') +
      '</div>' +
      '<div id="v12il" class="ilbox"></div>' +
      '<div class="src">원어 뜻과 용례는 BDB·HALOT·BDAG·TDNT와 표준 주석의 어휘 논의를 따랐습니다. 본문 복사 시 출처(개역한글판・퍼블릭 도메인)를 함께 넣습니다.</div>';
    openSheetRaw(sheetShell(b.name + ' ' + ch + ':' + v, b.name + ' ' + ch + '장 ' + v + '절 · 원어와 뜻', body));
    v12Interlinear(b, ch, v);
    /* 절 시트를 한 번이라도 열었다면 ‘절을 탭하면 도구가 열린다’는 안내는 할 일을 마쳤다 */
    markTipSeen();
  }
  function verseTextOf(b, ch, v) {
    var d = BB.done[b.id];
    if (!d || !d.ch || !d.ch[ch - 1]) return '';
    return d.ch[ch - 1][v - 1] || '';
  }
  function copyText(b, ch, v) {
    var t = verseTextOf(b, ch, v);
    var text = (t ? '“' + t + '”\n' : '') + b.name + ' ' + ch + ':' + v + ' (개역한글판) · 바이블 컴패니언';
    window.BC.lastCopy = text;
    var done = function () { toast('말씀을 복사했어요'); };
    var fail = function () { toast('복사하지 못했어요 · 길게 눌러 선택해 주세요'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text) ? done() : fail(); });
        return;
      }
    } catch (e) { /* fall through */ }
    if (legacyCopy(text)) done(); else fail();
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) { return false; }
  }
  function closeSheet(fromUi) {
    var host = document.getElementById('sheetHost');
    if (!host) { SHEET_OPEN = false; SHEET_PUSHED = false; return; }
    host.classList.remove('on');
    document.body.classList.remove('sheetopen');
    SHEET_OPEN = false;
    setTimeout(function () { if (!SHEET_OPEN && host) host.innerHTML = ''; }, 220);
    if (SHEET_PUSHED) {
      SHEET_PUSHED = false;
      if (fromUi) {
        /* 화면에서 닫았을 때는 시트용 히스토리 칸을 소비한다(뒤로가기 한 번을 낭비하지 않게) */
        SHEET_CLOSING = true;
        try { history.back(); } catch (e) { SHEET_CLOSING = false; }
      }
    }
  }

  function openPrefSheet() {
    var p = pref();
    function seg(k, labels, cur, act) {
      return '<div class="seg">' + labels.map(function (l, i) {
        return '<button class="' + (cur === i ? 'on' : '') + '" data-act="' + (act || 'setpref') + '" data-k="' + k + '" data-v="' + i + '" aria-pressed="' + (cur === i ? 'true' : 'false') + '">' + l + '</button>';
      }).join('') + '</div>';
    }
    var ffi = p.ff === 'sans' ? 1 : (p.ff === 'round' ? 2 : 0);
    var body = '<div class="rset">' +
      '<p class="rlead">성경 읽기 화면에 바로 적용됩니다. 설정은 이 기기에 저장됩니다.</p>' +
      '<div class="rrow"><span class="rl">글꼴</span>' + seg('ff', ['명조', '고딕', '둥근고딕'], ffi) + '</div>' +
      '<div class="rrow"><span class="rl">글자 크기</span>' + seg('fs', ['작게', '보통', '크게', '더 크게', '아주 크게', '최대'], p.fs) + '</div>' +
      '<div class="rrow"><span class="rl">자간</span>' + seg('ls', ['좁게', '보통', '넓게', '아주 넓게'], p.ls) + '</div>' +
      '<div class="rrow"><span class="rl">줄간격</span>' + seg('lh', ['좁게', '보통', '넓게', '아주 넓게'], p.lh) + '</div>' +
      '<div class="rrow"><span class="rl">읽기 모드</span><div class="seg">' +
        '<button class="' + (!V.quiet ? 'on' : '') + '" data-act="v12quiet" data-v="0" aria-pressed="' + (!V.quiet ? 'true' : 'false') + '">기본</button>' +
        '<button class="' + (V.quiet ? 'on' : '') + '" data-act="v12quiet" data-v="1" aria-pressed="' + (V.quiet ? 'true' : 'false') + '">조용한 읽기</button></div></div>' +
      '<p class="v12note">조용한 읽기는 본문만 남기고 도구·배경·안내를 감추는 <b>본문 중심 템플릿</b>입니다. 읽기 화면 위의 ‘조용히’ 버튼이나 여기서 언제든 켜고 끕니다.</p>' +
      '<div class="rprev"><div class="rlabel">미리보기</div>' +
      '<p class="vt">태초에 하나님이 천지를 창조하시니라</p>' +
      '<p class="vtdim">창세기 1:1 · 개역한글판</p></div>' +
      '<div class="sacts"><button class="btn" data-act="sheetclose">닫기</button></div></div>';
    openSheetRaw(sheetShell('읽기 설정', '본문 가독성 · 조용한 읽기', body));
  }

  /* 구절 참조 해석 — ‘롬 8:28’, ‘시 23:1’, ‘창세기 1장 1절’, ‘시편 23편’ */
  var BOOK_ALIAS = null;
  function bookAliases() {
    if (BOOK_ALIAS) return BOOK_ALIAS;
    var m = {};
    BOOKS.forEach(function (b) { m[b.name] = b.id; m[b.abbr] = b.id; });
    var extra = {
      '창세': 'gen', '출애굽': 'exo', '레위': 'lev', '민수': 'num', '신명': 'deu', '여호수아': 'jos',
      '사사': 'jdg', '룻': 'rut', '사무엘상': '1sa', '사무엘하': '2sa', '열왕기상': '1ki', '열왕기하': '2ki',
      '역대상': '1ch', '역대하': '2ch', '에스라': 'ezr', '느헤미야': 'neh', '에스더': 'est', '욥': 'job',
      '시편': 'psa', '잠언': 'pro', '전도': 'ecc', '아가': 'sng', '이사야': 'isa', '예레미야': 'jer',
      '애가': 'lam', '에스겔': 'ezk', '다니엘': 'dan', '호세아': 'hos', '요엘': 'jol', '아모스': 'amo',
      '오바댜': 'oba', '요나': 'jon', '미가': 'mic', '나훔': 'nam', '하박국': 'hab', '스바냐': 'zep',
      '학개': 'hag', '스가랴': 'zec', '말라기': 'mal', '마태': 'mat', '마가': 'mrk', '누가': 'luk',
      '요한복음': 'jhn', '사도행전': 'act', '로마': 'rom', '고린도전서': '1co', '고린도후서': '2co',
      '갈라디아': 'gal', '에베소': 'eph', '빌립보': 'php', '골로새': 'col', '데살로니가전서': '1th',
      '데살로니가후서': '2th', '디모데전서': '1ti', '디모데후서': '2ti', '디도': 'tit', '빌레몬': 'phm',
      '히브리': 'heb', '야고보': 'jas', '베드로전서': '1pe', '베드로후서': '2pe', '요한일서': '1jn',
      '요한이서': '2jn', '요한삼서': '3jn', '유다': 'jud', '요한계시록': 'rev', '계시록': 'rev'
    };
    Object.keys(extra).forEach(function (k) { if (!m[k]) m[k] = extra[k]; });
    return (BOOK_ALIAS = m);
  }
  function parseRef(raw) {
    var s = String(raw || '').replace(/[\s.,]/g, '');
    if (!s || !/\d/.test(s)) return null;
    var m = bookAliases();
    var best = null;
    Object.keys(m).forEach(function (k) {
      if (s.indexOf(k) === 0 && (!best || k.length > best.len)) best = { len: k.length, id: m[k] };
    });
    if (!best) return null;
    var rest = s.slice(best.len);
    rest = rest.replace(/[)」』]$/, '');
    var mm = rest.match(/^(\d{1,3})(?:[:장편](\d{1,3}))?(?:절)?(?:[-~]\d{1,3})?$/);
    if (!mm) return null;
    var b = byBook[best.id];
    if (!b) return null;
    var ch = parseInt(mm[1], 10);
    var v = mm[2] ? parseInt(mm[2], 10) : 0;
    if (ch < 1 || ch > b.ch) return null;
    return { book: b, ch: ch, v: v };
  }
  function refCard(r) {
    var vq = r.v ? '?v=' + r.v : '';
    return '<button class="item refcard" data-go="#/bible/' + r.book.id + '/' + r.ch + vq + '">' +
      '<span class="e">📖</span>' +
      '<span class="b"><span class="t">' + esc(r.book.name + ' ' + r.ch + '장' + (r.v ? ' ' + r.v + '절' : '')) + '</span>' +
      '<span class="s">개역한글판 본문으로 바로 이동' + (r.v ? ' · 그 절을 표시합니다' : '') + '</span>' +
      '<span class="m">본문 열기</span></span></button>';
  }

  /* 본문 키워드 검색 — 색인(search.json)은 처음 검색할 때 한 번만 받는다 */
  function loadSearchIndex() {
    if (BB.idx) return Promise.resolve(BB.idx);
    if (BB.idxReq) return BB.idxReq;
    BB.idxReq = fetch('./data/bible/search.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) { BB.idx = d; return d; });
    return BB.idxReq;
  }
  function searchText(needle, limit) {
    var raw = String(needle || '').trim();
    var q = norm(raw);
    var res = { hits: [], total: 0 };
    if (q.length < 2) return res;
    var cap = limit || 60;
    var d = BB.idx || {};
    for (var bi = 0; bi < BOOKS.length; bi++) {
      var b = BOOKS[bi], chs = d[b.id];
      if (!chs) continue;
      for (var c = 0; c < chs.length; c++) {
        var vs = chs[c];
        for (var i = 0; i < vs.length; i++) {
          var t = vs[i];
          if (!t) continue;
          if (t.indexOf(raw) >= 0 || norm(t).indexOf(q) >= 0) {
            res.total++;
            if (res.hits.length < cap) res.hits.push({ b: b, ch: c + 1, v: i + 1, t: t });
          }
        }
      }
    }
    return res;
  }
  function markText(t, needle) {
    /* v11.1: 이스케이프한 문자열에서 위치를 찾으면 &·< 가 든 절에서 하이라이트가 어긋났다
       (예: "A&B" 에서 & → A<mark>&</mark>amp;B). 원본에서 위치를 찾고 조각별로 다시 이스케이프한다. */
    var raw = String(t == null ? '' : t);
    var n = String(needle || '').trim();
    if (!n) return esc(raw);
    var i = raw.toLowerCase().indexOf(n.toLowerCase());
    if (i < 0) return esc(raw);
    return esc(raw.slice(0, i)) + '<mark>' + esc(raw.slice(i, i + n.length)) + '</mark>' + esc(raw.slice(i + n.length));
  }
  var FX_SEQ = 0;
  function textSearchBlock(q) {
    var id = 'fx' + (++FX_SEQ);
    setTimeout(function () { fillTextSearch(q, id); }, 0);
    return '<div class="fx" id="' + id + '"></div>';
  }
  function fillTextSearch(q, id) {
    var box = document.getElementById(id);
    if (!box) return;
    var needle = String(q || '').trim();
    if (norm(needle).length < 2) {
      box.innerHTML = '<p class="chipinfo">본문 키워드는 두 글자부터 찾습니다.</p>';
      return;
    }
    if (BB.idx) {
      /* 색인은 이미 있고 찾기만 남았다 → ‘찾는 중’을 먼저 그려 키 입력이 막힌 느낌을 없앤다 */
      box.innerHTML = '<div class="skel"><span class="spin"></span> 본문에서 ‘' + esc(needle.slice(0, 14)) + '’를 찾는 중…</div>';
      setTimeout(function () {
        if (!document.body.contains(box)) return;
        paintTextHits(box, needle, !!parseRef(needle));
      }, 0);
      return;
    }
    box.innerHTML = '<div class="skel"><span class="spin"></span> 본문 전체 색인을 불러오는 중… (처음 한 번만 내려받습니다)</div>';
    loadSearchIndex().then(function () { paintTextHits(box, needle, !!parseRef(needle)); }, function () {
      box.innerHTML = '<div class="empty">본문 색인을 불러오지 못했습니다. 연결을 확인해 주세요.</div>';
    });
  }
  /* 검색 결과는 한 번에 다 그리지 않는다 — 처음 60곳, 그리고 ‘더 보기’로 60곳씩 */
  var SEARCH_SHOWN = {};
  function paintTextHits(box, needle, quiet) {
    var shown = SEARCH_SHOWN[needle] || 60;
    var r = searchText(needle, shown);
    var hits = r.hits, total = r.total;
    if (!hits.length) {
      box.innerHTML = quiet ? '' : '<h2 class="sec">본문에서 찾기</h2><div class="empty">‘' + esc(needle) + '’가 나오는 절이 없습니다.</div>';
      return;
    }
    var html = '<h2 class="sec">본문에서 찾기 <span class="cnt">' +
      (total > hits.length ? hits.length.toLocaleString() + ' / ' + total.toLocaleString() : total.toLocaleString()) + '곳</span></h2><div class="list">';
    hits.forEach(function (h) {
      html += '<button class="item vhit" data-go="#/bible/' + h.b.id + '/' + h.ch + '?v=' + h.v + '">' +
        '<span class="e">' + esc(h.b.abbr) + '</span>' +
        '<span class="b"><span class="t">' + esc(h.b.name + ' ' + h.ch + ':' + h.v) + '</span>' +
        '<span class="s">' + markText(h.t, needle) + '</span></span></button>';
    });
    html += '</div>';
    if (total > hits.length) {
      html += '<button class="morehits" data-act="morehits" data-q="' + esc(needle) + '" data-box="' + esc(box.id || '') + '">' +
        '더 보기 · 남은 ' + (total - hits.length).toLocaleString() + '곳</button>';
    }
    box.innerHTML = html;
  }

  /* ---------- route ---------- */
  function parseRoute() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    var qi = raw.indexOf('?');
    var qs = qi >= 0 ? raw.slice(qi + 1) : '';
    var path = qi >= 0 ? raw.slice(0, qi) : raw;
    var parts = path.split('/').filter(Boolean);
    var q = {};
    qs.split('&').forEach(function (kv) {
      if (!kv) return;
      var p = kv.split('=');
      try { q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); }
      catch (e) { q[p[0]] = p[1] || ''; }
    });
    return { parts: parts, q: q };
  }

  /* ---------- 성경 책 검색 ---------- */
  function normName(s) { return norm(s); }
  function bookHits(qraw) {
    var q = normName(qraw);
    if (!q || q.length < 1) return [];
    var out = [];
    BOOKS.forEach(function (b) {
      var g = b.guide || {};
      var sc = 0;
      if (normName(b.name) === q) sc = 20;
      else if (normName(b.name).indexOf(q) === 0) sc = 16;
      else if (normName(b.name).indexOf(q) >= 0) sc = 12;
      else if (normName(b.abbr) === q) sc = 10;
      else if (normName(b.abbr).indexOf(q) === 0 && q.length >= 1) sc = 6;
      else if (normName((g.themes || []).join(' ')).indexOf(q) >= 0) sc = 4;
      else if (normName((g.people || []).join(' ')).indexOf(q) >= 0) sc = 3;
      else if (normName(b.g).indexOf(q) >= 0 && q.length >= 2) sc = 2;
      if (sc) out.push({ b: b, sc: sc });
    });
    out.sort(function (a, b) { return b.sc - a.sc || bookIdx[a.b.id] - bookIdx[b.b.id]; });
    return out.slice(0, 4);
  }
  function bookCard(b) {
    var g = b.guide || {};
    var themes = (g.themes || []).slice(0, 4).map(function (t) { return '<span class="tagpill">' + esc(t) + '</span>'; }).join('');
    var structure = (g.structure || []).slice(0, 3).map(function (r) {
      return '<div class="gst"><span class="gsr">' + esc(r[0]) + '</span><span class="gsd">' + esc(r[1]) + '</span></div>';
    }).join('');
    return '<div class="bookcard">' +
      '<button class="bc-head" data-go="#/bible/' + b.id + '">' +
      '<span class="bc-ab">' + esc(b.abbr) + '</span>' +
      '<span class="bc-t"><b>' + esc(b.name) + '</b><span>' + esc(b.ch) + '장 · ' + esc(b.g) + '</span></span>' +
      '<span class="bc-go">개관 보기 ›</span></button>' +
      '<div class="bc-body">' +
      '<div class="bc-era">' + esc(g.era || '') + '</div>' +
      '<p class="bc-purpose">' + esc(g.purpose || b.intro || '') + '</p>' +
      (themes ? '<div class="tagwrap">' + themes + '</div>' : '') +
      (structure ? '<div class="gstbox tight">' + structure + '</div>' : '') +
      '<div class="bc-links"><button class="btn sm" data-go="#/bible/' + b.id + '">책 상세·장 목록</button>' +
      '<button class="btn sm primary" data-go="#/bible/' + b.id + '/1">1장부터 읽기</button></div>' +
      '</div></div>';
  }

  /* ---------- shared partials ---------- */
  function srcLine(sources, refs) {
    var bits = [];
    if (refs && refs.length) bits.push('본문 ' + refs.join(' · '));
    if (sources && sources.length) bits.push(sources.join(' · '));
    if (!bits.length) return '';
    return '<div class="src"><b>참고 근거</b> ' + esc(bits.join('  |  ')) + '</div>';
  }
  function refChips(refs) {
    if (!refs || !refs.length) return '';
    return '<div class="refbox">' + refs.map(function (r) { return '<span>' + esc(r) + '</span>'; }).join('') + '</div>';
  }
  function sitChips(ids) {
    if (!ids || !ids.length) return '';
    return ids.filter(function (id) { return byId.sit[id]; }).map(function (id) {
      var s = byId.sit[id];
      return '<button class="rchip" data-go="#/sit/' + s.id + '">' + esc(s.emoji) + ' ' + esc(s.title) + '</button>';
    }).join('');
  }
  function charChips(ids) {
    if (!ids || !ids.length) return '';
    return ids.filter(function (id) { return byId.per[id]; }).map(function (id) {
      var c = byId.per[id];
      return '<button class="rchip" data-go="#/per/' + c.id + '">' + esc(c.emoji) + ' ' + esc(c.name) + '</button>';
    }).join('');
  }
  function wordChips(ids) {
    if (!ids || !ids.length) return '';
    return ids.filter(function (id) { return byId.word[id]; }).map(function (id) {
      var w = byId.word[id];
      return '<button class="rchip" data-go="#/word/' + w.id + '">' + esc(w.word) + ' ' + esc(w.gloss) + '</button>';
    }).join('');
  }
  function headBlock(opts) {
    return '' +
      '<div class="detail-head">' +
        '<button class="bk" data-go="' + opts.back + '" aria-label="뒤로">‹</button>' +
        '<div class="dh-txt">' +
          '<div class="dh-e">' + esc(opts.kicker || '') + '</div>' +
          '<h1>' + esc(opts.title) + '</h1>' +
          (opts.sub ? '<div class="dh-sub">' + esc(opts.sub) + '</div>' : '') +
        '</div>' +
        (opts.bmRef ? '<button class="bk" data-bm="' + opts.bmRef + '" aria-label="북마크">' + (isBm(opts.bmRef) ? '★' : '☆') + '</button>' : '') +
      '</div>';
  }

  /* ---------- home ---------- */
  function dailyForToday() {
    if (!DAILY.length) return null;
    var d = new Date();
    var start = new Date(d.getFullYear(), 0, 1);
    var day = Math.floor((d - start) / 86400000);
    return DAILY[day % DAILY.length];
  }

  function readCardHtml() {
    var n = readCount(), pct = pctOf(n, TOTAL_CH);
    var st = streakInfo(), today = todayRead();
    var go = '#/bible/gen/1', title = '창세기 1장부터 시작하기', sub = '구약 39권 · 신약 27권 · 1,189장';
    if (S.last && byBook[S.last.b] && S.last.ch >= 1) {
      var lb = byBook[S.last.b], ch = Math.min(S.last.ch, lb.ch);
      if (ch < lb.ch) {
        go = '#/bible/' + lb.id + '/' + (ch + 1);
        title = lb.name + ' ' + (ch + 1) + '장 이어 읽기';
        sub = '읽던 곳: ' + lb.name + ' ' + ch + '장';
      } else if (bookIdx[lb.id] < BOOKS.length - 1) {
        var nb = BOOKS[bookIdx[lb.id] + 1];
        go = '#/bible/' + nb.id + '/1';
        title = nb.name + ' 1장 이어 읽기';
        sub = lb.name + ' ' + lb.ch + '장까지 읽었어요';
      } else {
        go = '#/bible/' + lb.id + '/' + ch;
        title = lb.name + ' ' + ch + '장 다시 열기';
        sub = '성경의 마지막 장';
      }
    }
    var meta = [sub];
    if (today && !dayGoal()) meta.push('오늘 ' + today + '장');
    if (st.cur > 1) meta.push(st.cur + '일 연속');
    return '<section class="card tread" data-go="' + go + '">' +
      '<div class="lbl">성경 통독</div>' +
      '<div class="trow"><b class="tt">' + esc(title) + '</b><span class="tgo">›</span></div>' +
      '<div class="pbar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="tmeta"><span>' + n.toLocaleString() + ' / ' + TOTAL_CH.toLocaleString() + '장 · ' + pct + '%</span><span>' + esc(meta.join(' · ')) + '</span></div>' +
      weekBarHtml() +
      '</section>';
  }

  function treadBarHtml() {
    var n = readCount(), pct = pctOf(n, TOTAL_CH);
    var st = streakInfo(), today = todayRead(), meta = [], g = dayGoal();
    if (g) meta.push('오늘 ' + today + ' / ' + g + '장' + (today >= g ? ' · 목표 달성' : ''));
    else if (today) meta.push('오늘 ' + today + '장');
    if (st.cur > 1) meta.push(st.cur + '일 연속');
    if (st.longest > st.cur) meta.push('최장 ' + st.longest + '일');
    return '<div class="tread slim">' +
      '<div class="trow"><b class="tt">통독 ' + n.toLocaleString() + ' / ' + TOTAL_CH.toLocaleString() + '장</b><span class="tgo">' + pct + '%</span></div>' +
      '<div class="pbar"><i style="width:' + pct + '%"></i></div>' +
      (meta.length ? '<div class="tmeta"><span>' + esc(meta.join(' · ')) + '</span></div>' : '') +
      weekBarHtml() + '</div>';
  }

  function viewHome() {
    var dv = dailyForToday();
    var sits = SIT.map(function (s) {
      return '<button class="sit" data-go="#/sit/' + s.id + '">' +
        '<span class="e">' + esc(s.emoji) + '</span>' +
        '<span class="t">' + esc(s.title) + '</span>' +
        '<span class="s">' + esc(s.sub || '') + '</span>' +
        '</button>';
    }).join('');

    var tagSet = {};
    SIT.forEach(function (s) { (s.tags || []).forEach(function (t) { tagSet[t] = (tagSet[t] || 0) + 1; }); });
    var tags = Object.keys(tagSet).slice(0, 22).map(function (t) {
      return '<button class="tag" data-go="#/search?q=' + encodeURIComponent(t) + '">#' + esc(t) + '</button>';
    }).join('');

    return v13HubHtml() +
      '<section class="hero">' +
        '<p class="date">' + esc(fmtDate()) + '</p>' +
        '<h1>오늘, 어디쯤 계십니까</h1>' +
        '<p class="lead">지금의 상황을 고르시면 <b>공감 → 말씀 → 그 시대 배경 → 신학적 뜻 → 적용 질문</b> 순서로 이어서 읽어 드립니다.</p>' +
      '</section>' +
      '<div class="search" id="searchWrap">' +
        '<span class="ic">🔍</span>' +
        '<input id="q" type="search" inputmode="search" autocomplete="off" placeholder="마음의 상태를 적어 보세요" aria-label="말씀 검색">' +
        '<button class="clr" id="qClear" aria-label="지우기">✕</button>' +
      '</div>' +
      '<div id="results"></div>' +
      (dv ? '<section class="daily card" data-go="#/sit/' + (dv.sit || 'waiting') + '">' +
        '<div class="lbl">오늘의 한 구절</div>' +
        '<blockquote class="serif">“' + esc(dv.quote) + '”</blockquote>' +
        '<div class="ref">' + esc(dv.ref) + '</div>' +
        '<div class="line">' + esc(dv.line) + '</div>' +
      '</section>' : '') +
      readCardHtml() +
      planCardHtml() +
      goalCardHtml() +
      '<h2 class="sec">상황으로 찾기</h2>' +
      '<div class="grid">' + sits + '</div>' +
      '<h2 class="sec">키워드</h2>' +
      '<div class="tags">' + tags + '</div>';
  }

  function resultHtml(qraw) {
    var q = String(qraw == null ? '' : qraw).trim();
    if (!q) return '';
    var ref = parseRef(q);
    var groups = searchAll(q);
    var bks = bookHits(q);
    var html = '';
    if (ref) {
      html += '<h2 class="sec">구절 바로 열기</h2><div class="list">' + refCard(ref) + '</div>';
    }
    if (bks.length) {
      html += '<h2 class="sec">성경 책 <span class="cnt">' + bks.length + '권</span></h2>' +
        bks.map(function (h) { return bookCard(h.b); }).join('');
    }
    if (groups.length) {
      var total = groups.reduce(function (n, g) { return n + g.hits.length; }, 0);
      html += '<h2 class="sec">해설에서 찾은 말씀 ' + total + '개</h2><div class="list">';
      var label = { sit: '상황', bg: '배경', per: '인물', word: '원어', verse: '구절' };
      groups.forEach(function (g) {
        g.hits.slice(0, 8).forEach(function (h) {
          var it = h.item;
          var title = it.title || it.name || it.word || it.ref;
          var sub = it.summary || it.oneLine || it.sub || it.gloss || it.gist || '';
          var meta = label[g.type] + (it.era ? ' · ' + it.era : '') + (it.lang ? ' · ' + it.lang : '');
          var href = g.type === 'verse' ? '#/verse/' + it.id : '#/' + g.type + '/' + it.id;
          html += '<button class="item" data-go="' + href + '">' +
            '<span class="e">' + esc(it.emoji || (g.type === 'word' ? '🔤' : g.type === 'verse' ? '📜' : '•')) + '</span>' +
            '<span class="b"><span class="t">' + esc(title) + '</span>' +
            '<span class="s">' + esc(sub) + '</span>' +
            '<span class="m">' + esc(meta) + '</span></span></button>';
        });
      });
      html += '</div>';
    } else if (!ref) {
      html += '<div class="empty" style="margin-bottom:10px">‘' + esc(q) + '’에 맞는 해설이 아직 없습니다.<br>아래 본문 검색에서 성경 전체를 찾아보세요.</div>';
    }
    html += textSearchBlock(q);
    return html;
  }

  /* ---------- situation detail ---------- */
  function viewSit(s) {
    var verses = (s.verses || []).map(function (v) {
      var body = v.quote ? '“' + esc(v.quote) + '”' : esc(v.gist || '');
      return '<div class="v">' +
        '<div class="vref">' + esc(v.ref) + '</div>' +
        '<blockquote class="serif">' + body + '</blockquote>' +
        (v.quote && v.gist ? '<div class="gist">' + esc(v.gist) + '</div>' : '') +
        '</div>';
    }).join('');

    var bg = s.background || {};
    var th = s.theology || {};

    var html = headBlock({
      back: '#/home',
      kicker: '상황별 말씀',
      title: s.emoji + ' ' + s.title,
      sub: s.sub,
      bmRef: 'sit:' + s.id
    });

    html += '<div class="actrow">' +
      '<button class="btn" data-act="note" data-ref="sit:' + s.id + '">📝 묵상 노트</button>' +
      '<button class="btn" data-act="bm" data-bm="sit:' + s.id + '">' + (isBm('sit:' + s.id) ? '★ 북마크됨' : '☆ 북마크') + '</button>' +
      '</div>';

    html += '<div class="convo">' +
      '<article class="bubble reveal"><div class="who"><span class="dot"></span>함께 읽기</div><p>' + esc(s.empathy || '') + '</p></article>' +

      '<article class="bubble scr reveal"><div class="who"><span class="dot"></span>말씀</div>' + verses + '</article>' +

      '<article class="bubble reveal"><div class="who"><span class="dot"></span>그 시대의 배경</div>' +
        (bg.title ? '<p><b class="serif">' + esc(bg.title) + '</b></p>' : '') +
        '<p>' + esc(bg.body || '') + '</p>' +
        (bg.points && bg.points.length ? '<ul class="klist">' + bg.points.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' : '') +
        srcLine(bg.sources) +
      '</article>' +

      '<article class="bubble reveal"><div class="who"><span class="dot"></span>말씀의 참된 뜻</div>' +
        '<p>' + esc(th.body || '') + '</p>' +
        (th.points && th.points.length ? '<ul class="klist">' + th.points.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' : '') +
        srcLine(th.sources) +
      '</article>' +

      '<article class="bubble apply reveal"><div class="who"><span class="dot"></span>오늘의 적용 질문</div>' +
        '<ol>' + (s.apply || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ol>' +
        '<div class="src">질문은 정답을 정해 두지 않았습니다. 조용히 오래 머물러 보세요.</div>' +
      '</article>' +
    '</div>';

    html += '<div class="links">';
    if (s.characters && s.characters.length) {
      html += '<div class="lt">나와 비슷한 인물</div><div class="related">' + charChips(s.characters) + '</div>';
    }
    if (s.words && s.words.length) {
      html += '<div class="lt" style="margin-top:10px">원어로 더 깊이</div><div class="related">' + wordChips(s.words) + '</div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------- background ---------- */
  var ERAS = ['전체', '고대 근동', '출애굽·광야', '왕정·성전', '포로·귀환', '1세기 유대', '그레코로만·로마'];
  var listState = { bg: { era: '전체', q: '' }, word: { lang: '전체', q: '' }, per: { tag: '전체', q: '' }, bible: { t: 'OT', q: '' } };

  function filterBg() {
    var st = listState.bg;
    var q = norm(st.q);
    return BGS.filter(function (b) {
      if (st.era !== '전체' && b.era !== st.era) return false;
      if (!q) return true;
      return norm([b.title, b.summary, b.body, (b.tags || []).join(' '), b.era].join(' ')).indexOf(q) >= 0;
    });
  }
  function bgListHtml() {
    var items = filterBg();
    if (!items.length) return '<div class="empty">해당하는 배경이 없습니다.</div>';
    return '<div class="list">' + items.map(function (b) {
      return '<button class="item" data-go="#/bg/' + b.id + '">' +
        '<span class="e">' + esc(b.emoji) + '</span>' +
        '<span class="b"><span class="t">' + esc(b.title) + '</span>' +
        '<span class="s">' + esc(b.summary) + '</span>' +
        '<span class="m">' + esc(b.era) + '</span></span></button>';
    }).join('') + '</div>';
  }
  function viewBgList() {
    var st = listState.bg;
    return '<section class="hero" style="padding-bottom:8px"><h1>시대·문화 배경</h1>' +
      '<p class="lead">본문이 쓰이고 읽히던 세계의 관습과 제도로 들어갑니다. 배경을 알면 본문의 무게가 달라집니다.</p></section>' +
      v12BgLinksHtml() +
      '<div class="search"><span class="ic">🔍</span><input id="lq" type="search" autocomplete="off" placeholder="배경 주제 검색 (예: 안식일, 환대, 세리)" value="' + esc(st.q) + '"></div>' +
      '<div class="chips">' + ERAS.map(function (e) {
        return '<button class="chip ' + (st.era === e ? 'on' : '') + '" data-f="bg:era:' + esc(e) + '">' + esc(e) + '</button>';
      }).join('') + '</div>' +
      '<div id="list">' + bgListHtml() + '</div>';
  }

  function viewBg(b) {
    var html = headBlock({ back: '#/bg', kicker: '배경 · ' + (b.era || ''), title: b.emoji + ' ' + b.title, bmRef: 'bg:' + b.id });
    html += '<p class="block">' + esc(b.body) + '</p>';
    if (b.points && b.points.length) {
      html += '<div class="sec-h">핵심 포인트</div><ul class="klist">' + b.points.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
    }
    if (b.refs && b.refs.length) {
      html += '<div class="sec-h">관련 본문</div>' + refChips(b.refs);
    }
    if (b.related && b.related.length) {
      html += '<div class="sec-h">이 배경으로 읽는 상황</div><div class="related">' + sitChips(b.related) + '</div>';
    }
    html += srcLine(b.sources);
    html += '<div class="actrow"><button class="btn" data-act="bm" data-bm="bg:' + b.id + '">' + (isBm('bg:' + b.id) ? '★ 북마크됨' : '☆ 북마크') + '</button>' +
      '<button class="btn" data-act="note" data-ref="bg:' + b.id + '">📝 노트</button></div>';
    return html;
  }

  /* ---------- words ---------- */
  function viewWordList() {
    var st = listState.word;
    var q = norm(st.q);
    var items = WDS.filter(function (w) {
      if (st.lang !== '전체' && w.lang !== st.lang) return false;
      if (!q) return true;
      return norm([w.word, w.translit, w.gloss, w.summary, w.body, w.lang].join(' ')).indexOf(q) >= 0;
    });
    var list = items.length ? '<div class="list">' + items.map(function (w) {
      return '<button class="item" data-go="#/word/' + w.id + '">' +
        '<span class="e">🔤</span>' +
        '<span class="b"><span class="t"><span class="wo">' + esc(w.word) + '</span> ' + esc(w.translit) + ' · ' + esc(w.gloss) + '</span>' +
        '<span class="s">' + esc(w.summary) + '</span>' +
        '<span class="m">' + esc(w.lang) + '</span></span></button>';
    }).join('') + '</div>' : '<div class="empty">해당하는 원어가 없습니다.</div>';

    return '<section class="hero" style="padding-bottom:8px"><h1>원어 탐구</h1>' +
      '<p class="lead">번역으로는 다 담기지 않는 히브리어·헬라어 단어들의 결을 살펴봅니다.</p></section>' +
      v13WordTopHtml() +
      v12WordLinksHtml() +
      '<div class="search"><span class="ic">🔍</span><input id="lq" type="search" autocomplete="off" placeholder="단어 검색 (예: 헤세드, 은혜)" value="' + esc(st.q) + '"></div>' +
      '<div class="chips">' + ['전체', '히브리어', '헬라어'].map(function (l) {
        return '<button class="chip ' + (st.lang === l ? 'on' : '') + '" data-f="word:lang:' + esc(l) + '">' + esc(l) + '</button>';
      }).join('') + '</div><div id="list">' + list + '</div>';
  }

  function viewWord(w) {
    var html = headBlock({ back: '#/word', kicker: '원어 · ' + (w.lang || ''), title: w.gloss, bmRef: 'word:' + w.id });
    html += '<div class="wordhead"><div class="w serif">' + esc(w.word) + '</div>' +
      '<div class="tl">' + esc(w.translit) + '</div>' +
      '<div class="gl">' + esc(w.gloss) + '</div></div>';
    html += '<p class="block">' + esc(w.body) + '</p>';
    if (w.caution) {
      html += '<div class="caution"><b>해석 주의</b>' + esc(w.caution) + '</div>';
    }
    if (w.apply) html += '<div class="sec-h">묵상 적용</div><p class="block">' + esc(w.apply) + '</p>';
    if (w.refs && w.refs.length) html += '<div class="sec-h">주요 본문</div>' + refChips(w.refs);
    if (w.related && w.related.length) {
      html += '<div class="sec-h">이 단어로 읽는 상황</div><div class="related">' + sitChips(w.related) + '</div>';
    }
    html += srcLine(w.sources);
    html += v12WordStrongLink(w);
    html += '<div class="actrow"><button class="btn" data-act="bm" data-bm="word:' + w.id + '">' + (isBm('word:' + w.id) ? '★ 북마크됨' : '☆ 북마크') + '</button>' +
      '<button class="btn" data-act="note" data-ref="word:' + w.id + '">📝 노트</button></div>';
    return html;
  }

  /* ---------- bible : 66권 전문 리더 (책 → 장 → 절) ---------- */
  var TEST_LABEL = { OT: '구약', NT: '신약' };
  var READ_CREDIT = '본문: 개역한글판 (퍼블릭 도메인) · 대한성서공회';

  function verseItem(v) {
    var bk = byBook[v.b] || {};
    return '<button class="item" data-go="#/verse/' + v.id + '">' +
      '<span class="e">📖</span>' +
      '<span class="b"><span class="t">' + esc(v.ref) + '</span>' +
      '<span class="s">' + esc(v.gist) + '</span>' +
      '<span class="m">' + esc((bk.name || '') + (bk.g ? ' · ' + bk.g : '')) + '</span></span></button>';
  }
  function bookVerses(bookId, ch) {
    return VRS.filter(function (v) { return v.b === bookId && (!ch || v.ch === ch); })
      .sort(function (a, b) { return a.ch - b.ch || a.v - b.v; });
  }

  function viewBible() {
    var t = listState.bible.t;
    var books = BOOKS.filter(function (b) { return b.t === t; });
    var grid = books.map(function (b) {
      var kv = keyVersesOf(b.id).length;
      var rd = bookReadCount(b), rp = pctOf(rd, b.ch);
      return '<button class="bkbtn' + (kv ? ' has' : '') + (rd ? ' started' : '') + (rd === b.ch ? ' done' : '') + '" data-go="#/bible/' + b.id + '" title="' + esc(b.name + ' ' + rd + '/' + b.ch + '장 읽음') + '">' +
        '<span class="ab">' + esc(b.abbr) + '</span>' +
        '<span class="nm">' + esc(b.name) + '</span>' +
        '<span class="ch">' + (rd ? rd + '/' : '') + b.ch + '장' + (rd === b.ch ? ' ✓' : '') + '</span>' +
        (kv ? '<span class="dot"></span>' : '') +
        '<span class="pgl"><i style="width:' + rp + '%"></i></span></button>';
    }).join('');
    var featured = ['gen-1-1', 'psa-23-1', 'isa-53-5', 'jhn-3-16', 'rom-8-28', 'php-4-6']
      .filter(function (id) { return byVerse[id]; })
      .map(function (id) { return verseItem(byVerse[id]); }).join('');

    return '<section class="hero" style="padding-bottom:8px"><h1>성경 66권 전문</h1>' +
      '<p class="lead">구약 39권 · 신약 27권 <b>1,189장 전체 본문</b>을 장 단위로 읽습니다. 절을 누르면 <b>북마크·형광펜·묵상 노트</b>를 바로 남길 수 있고, <b>📖 표시</b>가 붙은 절은 배경·본질 해설로 이어집니다.</p></section>' +
      treadBarHtml() +
      v12BibleLinksHtml() +
      planStripHtml() +
      goalCardHtml(true) +
      '<div class="search"><span class="ic">🔍</span><input id="vq" type="search" autocomplete="off" placeholder="구절·본문 검색 (예: 롬 8:28, 은혜)" value="' + esc(listState.bible.q) + '"></div>' +
      '<div id="vresults">' + (listState.bible.q.trim() ? resultHtml(listState.bible.q) : '') + '</div>' +
      '<div class="chips">' + ['OT', 'NT'].map(function (x) {
        return '<button class="chip ' + (t === x ? 'on' : '') + '" data-f="bible:t:' + x + '">' + TEST_LABEL[x] +
          ' <span class="n">' + BOOKS.filter(function (b) { return b.t === x; }).length + '</span></button>';
      }).join('') +
      '<span class="chipinfo">핵심 구절 해설 ' + VRS.length + '곳</span></div>' +
      '<div class="bookgrid">' + grid + '</div>' +
      '<h2 class="sec">먼저 읽어 볼 구절</h2><div class="list">' + featured + '</div>' +
      '<div class="readfoot">' + esc(READ_CREDIT) +
      '<div>저작권이 만료된 1961년판 본문을 글자 그대로 수록했습니다. 대한성서공회의 동일성유지권에 따라 본문을 고치지 않습니다.</div></div>';
  }

  function viewBook(b) {
    var kv = keyVersesOf(b.id);
    var chSet = {};
    kv.forEach(function (v) { chSet[v.ch] = 1; });
    var rdN = bookReadCount(b), rpct = pctOf(rdN, b.ch);
    var chGrid = '';
    for (var i = 1; i <= b.ch; i++) {
      var rd = isRead(b.id, i);
      chGrid += '<button class="chbtn' + (chSet[i] ? ' has' : '') + (rd ? ' rd' : '') + '" data-go="#/bible/' + b.id + '/' + i + '" aria-label="' + i + '장' + (rd ? ' · 읽음' : '') + '">' + i + (rd ? '<i class="ckd">✓</i>' : '') + '</button>';
    }
    var html = headBlock({ back: '#/bible', kicker: '성경 · ' + TEST_LABEL[b.t] + ' · ' + b.g, title: '📜 ' + b.name, sub: b.intro });
    html += bookGuideHtml(b, UI.bookOpen[b.id] !== false);
    html += '<div class="actrow" style="padding-top:2px"><button class="btn primary" data-go="#/bible/' + b.id + '/' + (rdN && rdN < b.ch ? rdN + 1 : 1) + '">' + (rdN && rdN < b.ch ? rdN + 1 + '장부터 이어 읽기' : '1장부터 읽기') + '</button>' +
      (kv.length ? '<button class="btn" data-go="#/verse/' + kv[0].id + '">첫 해설 구절</button>' : '') + '</div>';
    html += '<div class="tread slim"><div class="trow"><b class="tt">통독 ' + rdN + ' / ' + b.ch + '장</b><span class="tgo">' + rpct + '%</span></div>' +
      '<div class="pbar"><i style="width:' + rpct + '%"></i></div></div>';
    html += '<p class="chipinfo" style="margin:4px 2px 8px">전체 ' + b.ch + '장 · 핵심 구절 ' + kv.length + '곳</p>';
    html += '<div class="chgrid">' + chGrid + '</div>';
    if (kv.length) {
      html += '<h2 class="sec">이 책의 핵심 구절 ' + kv.length + '곳</h2><div class="list">' + kv.map(verseItem).join('') + '</div>';
    }
    html += '<div class="pager">' + (bookIdx[b.id] > 0 ? '<button class="btn" data-go="#/bible/' + BOOKS[bookIdx[b.id] - 1].id + '">‹ ' + esc(BOOKS[bookIdx[b.id] - 1].name) + '</button>' : '') +
      (bookIdx[b.id] < BOOKS.length - 1 ? '<button class="btn" data-go="#/bible/' + BOOKS[bookIdx[b.id] + 1].id + '">' + esc(BOOKS[bookIdx[b.id] + 1].name) + ' ›</button>' : '') + '</div>';
    return html;
  }

  /* 절 목록 렌더 — 병합 절은 본문을 지어내지 않고 표지 그대로 보여 준다 */
  function verseListHtml(b, ch, data, focusV) {
    var vs = (data && data.ch && data.ch[ch - 1]) || [];
    var mg = (data && data.mg) || {};
    var kv = keyVerseMap();
    /* 이 장의 절별 묵상 노트 (v10.0) — Logos·YouVersion이 본문의 절 번호에 노트 표식을 다는 방식.
       노트가 있는 절은 번호에 표식이 붙고, 누르면 시트에서 그 노트를 바로 읽고 고칠 수 있다. */
    var nt = noteByVerse(b.id, ch);
    var html = '';
    for (var i = 0; i < vs.length; i++) {
      var n = i + 1;
      var key = b.id + ':' + ch + ':' + n;
      var kid = kv[key];
      var ref = 'bv:' + b.id + ':' + ch + ':' + n;
      var mgn = mg[ch + ':' + n];
      var on = isBm(ref);
      var hl = hlOf(ref);
      var nts = nt[n] || [];
      html += '<div class="vblock' + (focusV === n ? ' focus' : '') + (on ? ' hasbm' : '') + (hl ? ' hl-' + hl.c : '') + (nts.length ? ' hasnt' : '') + '" data-v="' + n + '" data-ref="' + ref + '">' +
        '<div class="vrow" role="button" tabindex="0" aria-label="' + n + '절 · 원어와 뜻 보기">' +
        '<span class="vn"' + (nts.length ? ' title="' + esc('묵상 노트 ' + nts.length + '개') + '"' : '') + '>' + n + (on ? '<i class="bmdot">★</i>' : '') + (nts.length ? '<i class="ntdot">✎</i>' : '') + '</span>' +
        '<span class="vt">' + (mgn ? '<em class="mgnote">' + mgn + '절에 포함된 절입니다</em>' : esc(vs[i])) + '</span>' +
        '<span class="vmore" data-act="vmenu" aria-label="북마크·노트">⋯</span></div>' +
        (kid ? '<button class="vhd" data-go="#/verse/' + kid + '">📖 배경·본질 해설</button>' : '') +
        '<div class="vacts">' +
          '<button class="act" data-act="bm" data-bm="' + ref + '">' + (on ? '★ 북마크됨' : '☆ 북마크') + '</button>' +
          '<button class="act" data-act="note" data-ref="' + ref + '">📝 묵상 노트</button>' +
          '<button class="act" data-act="copyv" data-b="' + b.id + '" data-ch="' + ch + '" data-v="' + n + '">📋 복사</button>' +
          (kid ? '<button class="act" data-go="#/verse/' + kid + '">📖 해설</button>' : '') +
        '</div></div>';
    }
    return html;
  }

  function applyFocus(v) {
    if (!v) return;
    var el = document.querySelector('.vblock.focus');
    if (!el) return;
    try { el.scrollIntoView({ block: 'center' }); } catch (e) { }
  }

  function chapterTools(b, ch) {
    var on = isRead(b.id, ch);
    var parTxt = { off: '병렬', vert: '세로병렬', horiz: '가로병렬', grid: '바둑판', px: 'PLAY X', pxk: 'PLAY X+KJV' }[V.par || 'off'];
    return '<div class="rtools">' +
      '<span class="rmeta">' + (on ? '✓ 읽은 장' : '○ 아직 읽음 표시 전') + ' · ' + esc(readMetaText()) + '</span>' +
      '<button class="rbtn aa" data-act="rdpref" aria-label="읽기 설정">Aa</button>' +
      '</div>' +
      '<div class="v12tools">' +
      '<button class="rbtn' + (V.quiet ? ' on' : '') + '" data-act="v12quiet" data-v="' + (V.quiet ? '0' : '1') + '">📖 ' + (V.quiet ? '조용히 끄기' : '조용히') + '</button>' +
      '<button class="rbtn' + (V.par && V.par !== 'off' ? ' on' : '') + '" data-act="v12par">🌍 ' + parTxt + '</button>' +
      '<button class="rbtn' + (V.paint ? ' on' : '') + '" data-act="v12paint">🖍 칠하기</button>' +
      '<button class="rbtn' + (V.pencil ? ' on' : '') + '" data-act="v12pencil">✏️ 펜</button>' +
      '<button class="rbtn' + ((V.par === 'px' || V.par === 'pxk') ? ' on' : '') + '" data-act="v13pxquick">🆕 PLAY X</button>' +
      '<button class="rbtn' + (V.morph ? ' on' : '') + '" data-act="v13morph">🧬 형태</button>' +
      '<button class="rbtn' + (V.inter ? ' on' : '') + '" data-act="v13inter">🔤 원어</button>' +
      '<button class="rbtn' + (V.xrefOn ? ' on' : '') + '" data-act="v13xref">🔗 관주</button>' +
      '<button class="rbtn' + (V.dock ? ' on' : '') + '" data-act="v13dock">📱 분할</button>' +
      '<button class="rbtn v13lay" data-act="v13layout">' + ({ 1: '▥ 1단', 2: '▥ 2단', 3: '▥ 3단' }[V.layout] || '▥ 1단') + '</button>' +
      '</div>' + paintColorRow() + v13PencilRow() + ttsBarHtml(b, ch);
  }

  /* 하단 고정 읽기 바 (v6.0) — 긴 장을 스크롤하는 중에도 읽음 표시·다음 장이 손 닿는 곳에 */
  function rdBarHtml(b, ch) {
    var on = isRead(b.id, ch);
    var last = ch >= b.ch;
    var nb = bookIdx[b.id] < BOOKS.length - 1 ? BOOKS[bookIdx[b.id] + 1] : null;
    var nextLabel = !last ? '다음 장 →' : (nb ? '다음 책 →' : '마치기');
    var nextTitle = !last ? (b.name + ' ' + (ch + 1) + '장') : (nb ? nb.name + ' 1장' : '마지막 장');
    var g = dayGoal(), n = todayRead();
    var mid = g
      ? '<span class="rbmline">오늘 ' + n + ' / ' + g + '장' + (n >= g ? ' · 목표 달성' : '') + '</span>' +
        '<div class="rbmbar"><i style="width:' + dayPct() + '%"></i></div>'
      : '<span class="rbmline">오늘 ' + n + '장 · 통독 ' + readCount().toLocaleString() + ' / ' + TOTAL_CH.toLocaleString() + '장</span>';
    mid += planBarHtml(b, ch);
    return '<div class="rdbar" role="region" aria-label="이 장 읽기 도구">' +
      '<button class="rbbtn mark' + (on ? ' on' : '') + '" data-act="readmark" data-b="' + b.id + '" data-ch="' + ch + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      (on ? '✓ 읽음' : '○ 이 장 읽음') + '</button>' +
      '<div class="rbmid">' + mid + '</div>' +
      '<button class="rbbtn next" data-act="rdnext" data-b="' + b.id + '" data-ch="' + ch + '" title="' + esc(nextTitle) + '">' + esc(nextLabel) + '</button>' +
      '</div>';
  }

  /* 첫 방문 1회성 안내 (v6.0) — 절 도구가 있다는 것을 모르고 지나치는 일을 줄인다 */
  function tipBoxHtml() {
    if (S.pref.tip1) return '';
    return '<div class="tipbox" id="tipbox"><span class="tipe">💡</span>' +
      '<div class="tipt"><b>절을 탭하면 원어·형광펜·복사 도구가 열려요</b>' +
      '<span>오른쪽 ⋯ 를 누르면 북마크·묵상 노트가 바로 보입니다.</span></div>' +
      '<button class="tipx" data-act="tipclose" aria-label="안내 닫기">✕</button></div>';
  }
  function markTipSeen() {
    if (S.pref.tip1) return;
    S.pref.tip1 = 1;
    saveState();
    var el = document.getElementById('tipbox');
    if (el) el.remove();
  }

  /* 하루 목표 카드 (v6.0) — 홈과 성경 메인에서 목표를 고르면 게이지로 오늘 분량을 보여 준다 */
  function goalSegHtml() {
    var g = dayGoal();
    return '<div class="gseg" role="group" aria-label="하루 목표 장수">' + GOALS.map(function (n) {
      return '<button class="gchip' + (g === n ? ' on' : '') + '" data-act="setgoal" data-g="' + n +
        '" aria-pressed="' + (g === n ? 'true' : 'false') + '">' + n + '장</button>';
    }).join('') + '</div>';
  }
  function goalCardHtml(compact) {
    var g = dayGoal(), n = todayRead(), done = g && n >= g;
    var body = g
      ? '<div class="gbar"><i style="width:' + dayPct() + '%"></i></div>' +
        '<div class="gfoot"><b>' + n + '</b> / ' + g + '장' +
        (done ? ' <span class="gdone">✓ 달성</span><span class="grest">오늘 분량을 채웠어요</span>'
               : '<span class="grest">' + (g - n) + '장 남았습니다</span>') + '</div>'
      : '<div class="gfoot dim">오늘 ' + n + '장 읽었습니다 · 목표를 고르면 게이지로 보여 드립니다</div>';
    return '<section class="card goalcard' + (compact ? ' compact' : '') + '">' +
      '<div class="ghd"><span class="glbl">하루 목표</span>' + goalSegHtml() + '</div>' + body + '</section>';
  }
  /* 이 장에 남긴 것 (v11.0) — 수만 보여 주던 요약을 절 단위 목록으로 펼칠 수 있게 했다.
     YouVersion은 절 번호의 표식(blue Saved Verse Indicator)을 누르면 그 절에 남긴 노트·형광펜을 보여 주고,
     Logos 노트 도구는 노트를 구절(passage)로 걸러 본다. 두 구조를 '장을 닫기 전 한 번 돌아보는 자리'로 옮겼다.
     새로 저장하는 값은 없다 — S.hl·S.notes를 그때그때 접어 목록을 만든다(펼침 상태는 DOM 클래스). */
  function chapterMarks(b, ch) {
    var hl = [], i;
    for (i = 0; i < S.hl.length; i++) {
      var h = S.hl[i] || {}, p = String(h.ref || '').split(':');
      if (p[0] !== 'bv' || p[1] !== b.id) continue;
      if ((parseInt(p[2], 10) || 0) !== ch) continue;
      hl.push({ v: parseInt(p[3], 10) || 0, c: h.c || '', t: h.t || '', n: h.n || '' });
    }
    hl.sort(function (x, y) { return x.v - y.v; });
    var nt = [], map = noteByVerse(b.id, ch);
    Object.keys(map).forEach(function (k) {
      map[k].forEach(function (n) { nt.push({ v: parseInt(k, 10) || 0, n: n }); });
    });
    nt.sort(function (x, y) { return (x.v - y.v) || String(x.n.updatedAt || '').localeCompare(String(y.n.updatedAt || '')); });
    return { hl: hl, notes: nt };
  }
  function recapHtml(b, ch, mk) {
    var href = '#/bible/' + b.id + '/' + ch + '?v=';
    /* 절 번호 순으로 한 줄씩 — 같은 절에 형광펜과 노트가 같이 있으면 형광펜이 먼저 */
    var items = mk.hl.map(function (h) { return { v: h.v, k: 0, h: h }; })
      .concat(mk.notes.map(function (x) { return { v: x.v, k: 1, n: x.n }; }))
      .sort(function (a, c) { return (a.v - c.v) || (a.k - c.k); });
    var rows = items.map(function (it) {
      if (it.k === 0) {
        var h = it.h;
        return '<button class="crrow" data-go="' + href + h.v + '" aria-label="' + h.v + '절 형광펜 보기">' +
          '<span class="crv">' + h.v + '</span>' +
          '<span class="crbx"><span class="crt"><i class="hdot ' + esc(h.c) + '"></i>' +
          esc(h.n || (HL_COLORS[h.c] || '형광펜')) + '</span>' +
          (h.t ? '<span class="crs serif">' + esc(h.t) + '</span>' : '') + '</span>' +
          '<span class="crgo">›</span></button>';
      }
      var n = it.n;
      return '<div class="crrow crnt">' +
        '<button class="crjump" data-go="' + href + it.v + '" aria-label="' + it.v + '절로 이동">' +
        '<span class="crv">' + it.v + '</span>' +
        '<span class="crbx"><span class="crt">📝 ' + esc(n.title || '제목 없음') + '</span>' +
        (n.body ? '<span class="crs">' + esc(n.body) + '</span>' : '') + '</span></button>' +
        '<span class="crdate">' + esc(fmtShort(n.updatedAt)) + '</span>' +
        '<button class="crgo crgoe" data-go="#/edit/' + esc(n.id) + '" aria-label="노트 수정">✎</button></div>';
    }).join('');
    return '<div class="chrecap" id="chrecap">' +
      '<button class="crsum" data-act="recaptoggle" aria-expanded="false" aria-controls="crpanel">' +
      '<span class="crl">이 장에 남긴 것</span>' +
      (mk.hl.length ? '<span class="cr">🖍 형광펜 ' + mk.hl.length + '</span>' : '') +
      (mk.notes.length ? '<span class="cr">📝 노트 ' + mk.notes.length + '</span>' : '') +
      '<span class="crc">▾</span></button>' +
      '<div class="crpanel" id="crpanel">' + rows +
      (mk.notes.length ? '<button class="crb" data-act="recapnotes" data-b="' + b.id + '" data-ch="' + ch + '">📝 이 장 노트 모아 보기 ›</button>' : '') +
      '<button class="crb ghost" data-go="#/notes">묵상 탭 전체 보기 ›</button></div></div>';
  }
  function chapterEnd(b, ch) {
    var last = ch >= b.ch;
    var nextBook = bookIdx[b.id] < BOOKS.length - 1 ? BOOKS[bookIdx[b.id] + 1] : null;
    var label = !last ? (ch + 1) + '장 이어 읽기' : (nextBook ? nextBook.name + ' 1장으로' : '이 책 마치기');
    var mk = chapterMarks(b, ch);
    var recap = (mk.hl.length || mk.notes.length) ? recapHtml(b, ch, mk) : '';
    return '<div class="chapend">' + recap +
      '<button class="btn primary wide" data-act="readnext" data-b="' + b.id + '" data-ch="' + ch + '">' +
      (isRead(b.id, ch) ? '✓ 읽음 · ' : '✓ 읽음 표시 · ') + esc(label) + '</button>' +
      '<div class="cemeta">' + esc(readMetaText()) + '</div></div>';
  }

  function viewChapter(b, chParam, focusV) {
    var ch = parseInt(chParam, 10) || 1;
    if (ch < 1) ch = 1;
    if (ch > b.ch) ch = b.ch;
    var fv = parseInt(focusV, 10) || 0;
    var data = BB.done[b.id];
    var kvN = keyVersesOf(b.id, ch).length;
    var sub = b.abbr + ' ' + ch + (data ? ' · ' + data.ch[ch - 1].length + '절' : '') + (kvN ? ' · 핵심 구절 ' + kvN + '곳' : '');
    touchLast(b, ch);

    var html = headBlock({ back: '#/bible/' + b.id, kicker: '성경 · ' + TEST_LABEL[b.t] + ' · ' + b.name, title: b.name + ' ' + ch + '장', sub: sub });
    html += chapterTools(b, ch);
    html += tipBoxHtml();
    html += bookGuideHtml(b, UI.bookOpen[b.id] === true).replace('class="guide ', 'class="guide compact ');
    html += chapterIntroHtml(b, ch);
    html += '<div class="chapnav">' +
      (ch > 1 ? '<button class="btn" data-go="#/bible/' + b.id + '/' + (ch - 1) + '">‹ ' + (ch - 1) + '장</button>' : '<span></span>') +
      '<button class="btn" data-go="#/bible/' + b.id + '">장 목록</button>' +
      (ch < b.ch ? '<button class="btn" data-go="#/bible/' + b.id + '/' + (ch + 1) + '">' + (ch + 1) + '장 ›</button>' : '<span></span>') +
      '</div>';

    if (data) {
      html += '<article class="reader" id="chapbody">' + verseListHtml(b, ch, data, fv) + '</article>';
    } else {
      html += '<article class="reader" id="chapbody"><div class="skel"><span class="spin"></span> 본문을 불러오는 중…</div></article>';
    }
    html += '<div class="readfoot">' + esc(READ_CREDIT) + '<div>절을 누르면 원어·형광펜·복사·북마크·묵상 노트가 열립니다.</div></div>';
    html += chapterEnd(b, ch);
    html += '<div class="pager">' +
      (ch > 1 ? '<button class="btn" data-go="#/bible/' + b.id + '/' + (ch - 1) + '">‹ ' + esc(b.name) + ' ' + (ch - 1) + '장</button>' : '') +
      (ch < b.ch ? '<button class="btn" data-go="#/bible/' + b.id + '/' + (ch + 1) + '">' + esc(b.name) + ' ' + (ch + 1) + '장 ›</button>' : '') + '</div>';
    html += rdBarHtml(b, ch);

    if (!data) {
      var atHash = location.hash;
      AFTER.push(function () {
        loadIntro(b).then(function () { if (location.hash === atHash) fillChapterIntro(b, ch); }, function () {
          var ib = document.getElementById('chapintro');
          if (ib) ib.innerHTML = '<div class="chipinfo" style="padding:8px 2px">이 장의 배경 설명을 불러오지 못했습니다.</div>';
        });
        loadBook(b).then(function (d) {
          if (location.hash !== atHash) return;
          var box = document.getElementById('chapbody');
          if (box) box.innerHTML = verseListHtml(b, ch, d, fv);
          var subEl = document.querySelector('.detail-head .dh-sub');
          if (subEl) subEl.textContent = b.abbr + ' ' + ch + ' · ' + d.ch[ch - 1].length + '절' + (kvN ? ' · 핵심 구절 ' + kvN + '곳' : '');
          applyFocus(fv);
          v12ChapterRendered(b, ch, fv);
        }, function () {
          var box = document.getElementById('chapbody');
          if (box) box.innerHTML = '<div class="empty">본문을 불러오지 못했습니다.<br>' +
            '<button class="btn" data-act="retch" data-b="' + b.id + '" data-ch="' + ch + '" style="margin-top:10px">다시 시도</button></div>';
        });
      });
    } else {
      var atH2 = '#/bible/' + b.id + '/' + ch;
      AFTER.push(function () {
        loadIntro(b).then(function () { if (location.hash === atH2) fillChapterIntro(b, ch); }, function () { });
      });
      if (fv) AFTER.push(function () { applyFocus(fv); });
      AFTER.push(function () { v12ChapterRendered(b, ch, fv); });
    }
    return html;
  }

  function viewVerse(v) {
    var bk = byBook[v.b] || {};
    var same = bookVerses(v.b).filter(function (x) { return x.id !== v.id; });
    var html = headBlock({
      back: '#/bible/' + (bk.id || '') + '/' + v.ch,
      kicker: '해설 · ' + (bk.name || '') + (bk.g ? ' · ' + bk.g : ''),
      title: v.ref,
      bmRef: 'verse:' + v.id
    });
    html += '<div class="sec-h">① 본문</div>';
    html += '<div class="bubble scr" id="vtext">' + (v.quote ? '<blockquote class="serif">' + esc(v.quote) + '</blockquote>' : '') + '</div>';
    html += '<div class="sec-h">② 본문 요지</div><p class="block">' + esc(v.gist) + '</p>';
    html += '<div class="sec-h">③ 그 시대의 문화·역사적 배경</div><p class="block">' + esc(v.background) + '</p>';
    html += '<div class="sec-h">④ 성경 전체 맥락의 핵심 본질</div><p class="block">' + esc(v.message) + '</p>';
    html += '<div class="sec-h">⑤ 참고 근거</div>' + srcLine(v.src);
    if (same.length) {
      html += '<div class="sec-h">' + esc(bk.name || '같은 책') + '의 다른 핵심 구절</div><div class="related">' +
        same.slice(0, 8).map(function (x) { return '<button class="rchip" data-go="#/verse/' + x.id + '">' + esc(x.ref) + '</button>'; }).join('') + '</div>';
    }
    var bref = 'bv:' + v.b + ':' + v.ch + ':' + v.v;
    html += '<div class="actrow"><button class="btn" data-act="bm" data-bm="' + bref + '">' + (isBm(bref) ? '★ 북마크됨' : '☆ 북마크') + '</button>' +
      '<button class="btn" data-act="note" data-ref="' + bref + '">📝 묵상 노트</button>' +
      '<button class="btn" data-go="#/bible/' + (bk.id || '') + '/' + v.ch + '?v=' + v.v + '">장에서 읽기</button></div>';

    var atHash2 = location.hash;
    AFTER.push(function () {
      loadBook(bk).then(function (d) {
        if (location.hash !== atHash2) return;
        var t = (d.ch[v.ch - 1] || [])[v.v - 1] || '';
        var box = document.getElementById('vtext');
        if (!box) return;
        box.innerHTML = '<div class="vref">' + esc(v.ref) + ' · 개역한글판</div>' +
          '<blockquote class="serif">' + esc(t) + '</blockquote>' +
          '<div class="gist">' + esc(READ_CREDIT) + '</div>';
      }, function () { });
    });
    return html;
  }

  /* ---------- people ---------- */
  var ERA_ORDER = ['원역사', '족장 시대', '출애굽·광야', '사사 시대', '왕정', '포로·귀환', '1세기'];
  function allPerTags() {
    var set = {};
    CHS.forEach(function (c) { (c.tags || []).forEach(function (t) { set[t] = 1; }); });
    return ['전체'].concat(Object.keys(set).slice(0, 14));
  }
  function perFiltered() {
    var st = listState.per;
    var q = norm(st.q);
    return CHS.filter(function (c) {
      if (st.tag !== '전체' && (c.tags || []).indexOf(st.tag) < 0) return false;
      if (!q) return true;
      return norm([c.name, c.oneLine, c.situation, c.era, (c.tags || []).join(' ')].join(' ')).indexOf(q) >= 0;
    }).sort(function (a, b) { return (a.order || 99) - (b.order || 99); });
  }
  function perListHtml() {
    if (!CHS.length) {
      return '<div class="empty">인물 데이터를 불러오지 못했습니다.<br>연결이 잠시 끊겼을 수 있으니 <button class="btn" data-act="reload" style="margin-top:10px">새로 불러오기</button></div>';
    }
    var items = perFiltered();
    if (!items.length) {
      return '<div class="empty">조건에 맞는 인물이 없습니다.<br><button class="btn" data-act="perreset" style="margin-top:10px">필터 해제</button></div>';
    }
    var byEra = {};
    ERA_ORDER.forEach(function (e) { byEra[e] = []; });
    items.forEach(function (c) {
      var e = c.era && byEra[c.era] ? c.era : '기타';
      if (!byEra[e]) byEra[e] = [];
      byEra[e].push(c);
    });
    var html = '';
    Object.keys(byEra).forEach(function (e) {
      var list = byEra[e];
      if (!list.length) return;
      html += '<h2 class="sec">' + esc(e) + ' <span class="cnt">' + list.length + '명</span></h2><div class="list">' +
        list.map(function (c) {
          return '<button class="item" data-go="#/per/' + c.id + '">' +
            '<span class="e">' + esc(c.emoji) + '</span>' +
            '<span class="b"><span class="t">' + esc(c.name) + '</span>' +
            '<span class="s">' + esc(c.oneLine) + '</span>' +
            '<span class="m">' + esc(c.era || '') + (c.redemption ? ' · 구원사 해설' : '') + '</span></span></button>';
        }).join('') + '</div>';
    });
    return html;
  }
  function viewPerList() {
    var st = listState.per;
    var total = CHS.length;
    var filtered = perFiltered().length;
    return '<section class="hero" style="padding-bottom:8px"><h1>나와 닮은 인물</h1>' +
      '<p class="lead">성경의 인물들은 대부분 결론이 아니라 과정을 남겼습니다. 전체 <b>' + total + '명</b>을 시대 순으로 정리했습니다' +
      (filtered !== total ? ' (지금 조건: ' + filtered + '명)' : '') + '.</p></section>' +
      '<div class="search"><span class="ic">🔍</span><input id="lq" type="search" autocomplete="off" placeholder="인물·상황 검색 (예: 기다림, 베드로)" value="' + esc(st.q) + '"></div>' +
      '<div class="chips">' + allPerTags().map(function (t) {
        return '<button class="chip ' + (st.tag === t ? 'on' : '') + '" data-f="per:tag:' + esc(t) + '">' + esc(t) + '</button>';
      }).join('') + '</div>' +
      '<div id="list">' + perListHtml() + '</div>';
  }

  function viewPer(c) {
    var html = headBlock({ back: '#/per', kicker: '인물 · ' + (c.era || ''), title: c.emoji + ' ' + c.name, sub: c.oneLine, bmRef: 'per:' + c.id });
    html += '<div class="sec-h">① 어떤 상황·고민이었나</div><p class="block">' + esc(c.situation) + '</p>';
    html += '<div class="sec-h">② 그때의 시대 배경</div><p class="block">' + esc(c.background) + '</p>';
    html += '<div class="sec-h">③ 하나님이 어떻게 일하셨나</div><p class="block">' + esc(c.godsWork) + '</p>';
    if (c.timeline && c.timeline.length) {
      html += '<div class="sec-h">④ 고난과 순종의 타임라인</div><div class="tlbox">' +
        c.timeline.map(function (t) {
          return '<div class="tlitem"><div class="tlhead"><span class="tlstage">' + esc(t.stage || '') + '</span>' +
            '<span class="tltitle">' + esc(t.title || '') + '</span></div>' +
            '<p class="tltext">' + esc(t.text || '') + '</p></div>';
        }).join('') + '</div>';
    }
    if (c.redemption) {
      html += '<div class="sec-h">⑤ 구원사적 의미</div><p class="block">' + esc(c.redemption) + '</p>';
    }
    html += '<div class="sec-h">⑥ 핵심 본문</div><div class="list">' + (c.verses || []).map(function (v) {
      return '<div class="bubble scr"><div class="vref">' + esc(v.ref) + '</div><div class="gist" style="margin-top:0">' + esc(v.gist) + '</div></div>';
    }).join('') + '</div>';
    html += '<div class="sec-h">⑦ 내게 주는 질문</div><div class="bubble apply"><ol>' +
      (c.questions || []).map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol></div>';
    if (c.situations && c.situations.length) {
      html += '<div class="sec-h">이 인물과 함께 읽는 상황</div><div class="related">' + sitChips(c.situations) + '</div>';
    }
    if (c.words && c.words.length) {
      html += '<div class="sec-h">연결된 원어</div><div class="related">' + wordChips(c.words) + '</div>';
    }
    html += srcLine(c.sources);
    html += '<div class="actrow"><button class="btn" data-act="bm" data-bm="per:' + c.id + '">' + (isBm('per:' + c.id) ? '★ 북마크됨' : '☆ 북마크') + '</button>' +
      '<button class="btn" data-act="note" data-ref="per:' + c.id + '">📝 노트</button></div>';
    return html;
  }

  /* ---------- notes ---------- */
  /* 노트 정렬·검색 (v9.0) — 고른 정렬과 검색어는 화면 상태(UI)에만 두고 저장하지 않는다 */
  function noteText(n) { return String((n.title || '') + ' ' + (n.body || '')).toLowerCase().replace(/\s+/g, ' ').trim(); }
  /* 노트가 붙은 권 (v10.0) — 노트 탭의 권 필터와 검색이 쓰는 하나의 기준 */
  function noteBookOf(n) {
    var ref = String((n && n.ref) || ''), p = ref.split(':');
    if (p[0] === 'bv' && p[1] && byBook[p[1]]) return byBook[p[1]];
    if (p[0] === 'verse' && p[1] && byVerse[p[1]]) return byBook[byVerse[p[1]].b] || null;
    return null;
  }
  /* 검색은 제목·본문에 더해 붙은 책 이름·약자까지 본다 — '시편'으로 그 책 노트만 찾는 길 */
  function noteFind(n) {
    var b = noteBookOf(n), extra = b ? (' ' + b.name + ' ' + b.abbr).toLowerCase() : '';
    return noteText(n) + extra;
  }
  /* 한 장 안에서 절별로 묶은 노트 — 본문의 노트 표시와 절 시트가 함께 쓴다 */
  function noteByVerse(bid, ch) {
    var map = {};
    for (var i = 0; i < S.notes.length; i++) {
      var n = S.notes[i], p = String(n.ref || '').split(':');
      var b2 = '', c2 = 0, v2 = 0;
      if (p[0] === 'bv' && p.length >= 4) { b2 = p[1]; c2 = parseInt(p[2], 10) || 0; v2 = parseInt(p[3], 10) || 0; }
      else if (p[0] === 'verse' && p[1] && byVerse[p[1]]) {
        var vv = byVerse[p[1]];
        b2 = vv.b; c2 = vv.ch || 0; v2 = vv.v || 0;
      }
      if (b2 !== bid || c2 !== ch || !v2) continue;
      (map[v2] = map[v2] || []).push(n);
    }
    return map;
  }
  /* 그 절에 직접 붙은 노트만 (절 시트용) */
  function notesOfVerse(bid, ch, v) {
    return (noteByVerse(bid, ch)[v] || []);
  }
  function noteHit(txt, qraw) {
    var terms = String(qraw || '').toLowerCase().replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    for (var i = 0; i < terms.length; i++) { if (txt.indexOf(terms[i]) < 0) return false; }
    return true;
  }
  function noteSortKey(n) {
    var ref = String(n.ref || ''), p = ref.split(':'), bid = '', ch = 0, v = 0;
    if (p[0] === 'bv' && p.length >= 4) { bid = p[1]; ch = parseInt(p[2], 10) || 0; v = parseInt(p[3], 10) || 0; }
    else if (p[0] === 'verse' && p[1]) { var vv = byVerse[p[1]]; if (vv) { bid = vv.b; ch = vv.ch || 0; v = vv.v || 0; } }
    if (!bid || bookIdx[bid] == null) return null;
    return { b: bookIdx[bid], ch: ch, v: v };
  }
  /* 입력하는 동안 목록을 다시 그리지 않고 행만 감춘다(포커스·커서가 날아가지 않게) */
  function filterNoteRows(qraw) {
    var rows = document.querySelectorAll('#view .noterow'), shown = 0;
    var q = String(qraw || '').trim(), nb = UI.noteB || '';
    var nch = (nb && nb !== 'free') ? (parseInt(UI.noteCh, 10) || 0) : 0;
    Array.prototype.forEach.call(rows, function (r) {
      var rowB = String(r.getAttribute('data-b') || '');
      var hit = noteHit(String(r.getAttribute('data-f') || ''), q);
      if (hit && nb) hit = (nb === 'free' ? rowB === '' : rowB === nb);
      if (hit && nch) hit = String(parseInt(r.getAttribute('data-ch'), 10) || 0) === String(nch);
      r.hidden = !hit;
      if (hit) shown++;
    });
    var c = document.getElementById('ntCount');
    if (c) c.textContent = '묵상 노트 ' + ((q || nb) ? shown + ' / ' + rows.length : String(rows.length));
    var em = document.getElementById('ntEmpty');
    if (em) {
      em.hidden = shown > 0;
      var bname = nb ? (nb === 'free' ? '자유 노트' : (byBook[nb] ? byBook[nb].name : '')) : '';
      em.textContent = shown ? ''
        : (nch ? (bname + ' ' + nch + '장에' + (q ? ' ‘' + q + '’가' : '') + ' 맞는 노트가 없습니다.')
        : (bname ? bname + '에' + (q ? ' ‘' + q + '’가' : '') + ' 맞는 노트가 없습니다.'
                 : (q ? '‘' + q + '’에 맞는 노트가 없습니다.' : '')));
    }
  }

  function viewNotes() {
    var bms = S.bookmarks.map(function (b) { return refInfo(b.ref); }).filter(Boolean);
    var nq = String(UI.noteQ || '');
    var notes = S.notes.slice().sort(function (a, b) {
      if (UI.noteSort !== 'book') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      var ka = noteSortKey(a), kb = noteSortKey(b);
      if (!ka && !kb) return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      if (!ka) return 1;
      if (!kb) return -1;
      return (ka.b - kb.b) || (ka.ch - kb.ch) || (ka.v - kb.v) || (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
    var noteTxt = {};
    notes.forEach(function (n) { noteTxt[n.id] = noteFind(n); });
    var nb = UI.noteB || '';
    /* 장 필터 (v11.0) — Logos 노트 도구가 노트를 구절(passage)로 거르는 구조. 화면 상태로만 산다 */
    var nch = (nb && nb !== 'free') ? (parseInt(UI.noteCh, 10) || 0) : 0;
    function noteChOf(n) { var k = noteSortKey(n); return k ? k.ch : 0; }
    /* 권 필터 (v10.0) — Logos·YouVersion 노트 목록의 '책으로 고르기'에 해당. 한 권에만 모인 노트면 줄을 만들지 않는다 */
    var bkCount = {};
    notes.forEach(function (n) { var bb = noteBookOf(n), k = bb ? bb.id : 'free'; bkCount[k] = (bkCount[k] || 0) + 1; });
    var bkKeys = Object.keys(bkCount).sort(function (x, y) {
      if (x === 'free') return 1;
      if (y === 'free') return -1;
      return (bookIdx[x] == null ? 999 : bookIdx[x]) - (bookIdx[y] == null ? 999 : bookIdx[y]);
    });
    function nbHit(n) {
      if (!nb) return true;
      var bb = noteBookOf(n);
      if (nb === 'free') return !bb;
      if (!bb || bb.id !== nb) return false;
      return nch ? noteChOf(n) === nch : true;
    }
    var nShown = notes.filter(function (n) { return nbHit(n) && noteHit(noteTxt[n.id], nq); }).length;
    var nbf = bkKeys.length > 1 ? '<div class="chips nbf">' + [['', '전체']].concat(bkKeys.map(function (k) {
      var lab = k === 'free' ? '자유' : (byBook[k] ? byBook[k].name : k);
      return [k, lab];
    })).map(function (p) {
      var k = p[0], on = nb === k;
      return '<button class="chip nbk' + (on ? ' on' : '') + '" data-act="notebook" data-b="' + esc(k) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        esc(p[1]) + ' <span class="n">' + (k ? bkCount[k] : notes.length) + '</span></button>';
    }).join('') + '</div>' : '';
    /* 고른 권 안의 장 필터 (v11.0) — 그 권에 노트가 둘 이상의 장에 걸쳐 있을 때만 줄을 만든다 */
    var chCount = {};
    if (nb && nb !== 'free') {
      notes.forEach(function (n) {
        var bb2 = noteBookOf(n);
        if (!bb2 || bb2.id !== nb) return;
        var cc = noteChOf(n);
        if (cc) chCount[cc] = (chCount[cc] || 0) + 1;
      });
    }
    var chKeys = Object.keys(chCount).map(function (k) { return parseInt(k, 10); }).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
    var ncf = (nb && nb !== 'free' && chKeys.length && (nch || chKeys.length > 1)) ? '<div class="chips ncf">' +
      '<button class="chip nck' + (nch ? '' : ' on') + '" data-act="notechapter" data-ch="" aria-pressed="' + (nch ? 'false' : 'true') + '">이 책 전체 <span class="n">' + bkCount[nb] + '</span></button>' +
      chKeys.map(function (c) {
        var on2 = nch === c;
        return '<button class="chip nck' + (on2 ? ' on' : '') + '" data-act="notechapter" data-ch="' + c + '" aria-pressed="' + (on2 ? 'true' : 'false') + '">' +
          c + '장 <span class="n">' + chCount[c] + '</span></button>';
      }).join('') + '</div>' : '';
    var hlAll = S.hl.map(function (h) { return { h: h, r: refInfo(h.ref) }; }).filter(function (x) { return x.r; });
    var hf = UI.hlFilter || '';
    var hls = hf ? hlAll.filter(function (x) { return x.h.c === hf; }) : hlAll;

    /* 형광펜 색별 모아보기 (v6.0) */
    var hlChips = '<div class="chips hlf">' + [['', '전체']].concat(Object.keys(HL_COLORS).map(function (c) { return [c, HL_COLORS[c]]; })).map(function (p) {
      var c = p[0];
      var cn = c ? hlAll.filter(function (x) { return x.h.c === c; }).length : hlAll.length;
      return '<button class="chip' + (hf === c ? ' on' : '') + '" data-act="hlfilter" data-c="' + c + '" aria-pressed="' + (hf === c ? 'true' : 'false') + '">' +
        '<i class="hdot ' + (c || 'all') + '"></i>' + esc(p[1]) + ' <span class="n">' + cn + '</span></button>';
    }).join('') + '</div>';

    var hh = hls.length ? '<div class="list hlrows">' + hls.map(function (x) {
      if (UI.hlEdit === x.h.ref) {
        return '<div class="hlrow edit" data-ref="' + esc(x.h.ref) + '">' +
          '<div class="hlinfo"><span class="t"><i class="hdot ' + esc(x.h.c) + '"></i>' + esc(x.r.title) + '</span>' +
          (x.h.t ? '<span class="s hltext">' + esc(x.h.t) + '</span>' : '') + '</div>' +
          '<div class="hledit"><input id="hleInput" data-ref="' + esc(x.h.ref) + '" type="text" maxlength="80" autocomplete="off" ' +
          'value="' + esc(x.h.n || '') + '" placeholder="한 줄 메모 · 왜 표시했는지" aria-label="형광펜 한 줄 메모">' +
          '<button class="hlnsave" data-act="hlesave" data-ref="' + esc(x.h.ref) + '">저장</button>' +
          '<button class="hled" data-act="hlecancel">취소</button></div></div>';
      }
      return '<div class="hlrow">' +
        '<button class="item hli" data-go="' + x.r.href + '">' +
        '<span class="e"><i class="hdot ' + esc(x.h.c) + '"></i></span>' +
        '<span class="b"><span class="t">' + esc(x.r.title) + '</span>' +
        (x.h.n ? '<span class="s hlmemo">✎ ' + esc(x.h.n) + '</span>' : '') +
        (x.h.t ? '<span class="s hltext">' + esc(x.h.t) + '</span>' : '') +
        '<span class="m">' + esc(HL_COLORS[x.h.c] || '형광펜') + ' · 형광펜' + (x.h.n ? ' · 메모' : '') + '</span></span></button>' +
        '<button class="hlmedit" data-act="hlmedit" data-ref="' + esc(x.h.ref) + '" aria-label="한 줄 메모 수정" title="한 줄 메모 수정">✎<span>메모</span></button>' +
        '</div>';
    }).join('') + '</div>'
      : (hf ? '<div class="empty">' + esc(HL_COLORS[hf] || '') + ' 형광펜이 아직 없습니다.<br>본문에서 절을 눌러 이 색을 골라 보세요.</div>'
            : '<div class="empty">아직 형광펜이 없습니다.<br>본문에서 절을 누르고 색을 골라 보세요.</div>');
    if (hls.length && UI.hlEdit) {
      AFTER.push(function () {
        var hi2 = document.getElementById('hleInput');
        if (hi2) { try { hi2.focus(); hi2.setSelectionRange(hi2.value.length, hi2.value.length); } catch (e) { } }
      });
    }

    var bh = bms.length ? '<div class="list">' + bms.map(function (r) {
      return '<button class="item" data-go="' + r.href + '">' +
        '<span class="e">' + esc(r.emoji) + '</span>' +
        '<span class="b"><span class="t">' + esc(r.title) + '</span>' +
        '<span class="m">' + esc(r.label) + '</span></span></button>';
    }).join('') + '</div>' : '<div class="empty">아직 담은 말씀이 없습니다.<br>말씀·배경·인물 화면에서 ☆ 버튼을 눌러 보세요.</div>';

    var nh = notes.length ? '<div class="list">' + notes.map(function (n) {
      var r = n.ref ? refInfo(n.ref) : null, nbk = noteBookOf(n);
      return '<div class="noterow" data-f="' + esc(noteTxt[n.id]) + '" data-b="' + esc(nbk ? nbk.id : '') + '" data-ch="' + noteChOf(n) + '"' +
        (nbHit(n) && noteHit(noteTxt[n.id], nq) ? '' : ' hidden') + '>' +
        '<button class="note" data-go="#/edit/' + n.id + '">' +
        '<span class="nh"><span class="nt">' + esc(n.title || '제목 없음') + '</span><span class="nd">' + esc(fmtShort(n.updatedAt)) + '</span></span>' +
        '<span class="nb">' + esc(n.body || '') + '</span>' +
        (r ? '<span class="nr">↳ ' + esc(r.label) + ' · ' + esc(r.title) + '</span>' : '') +
        '</button>' +
        (r ? '<button class="nopen" data-go="' + r.href + '" aria-label="이 노트의 본문 열기" title="' + esc(r.title) + ' 본문">📖<span>본문</span></button>' : '') +
        '</div>';
    }).join('') + '</div>' : '<div class="empty">아직 묵상 노트가 없습니다.<br>읽던 화면에서 ‘묵상 노트’를 눌러 시작해 보세요.</div>';
    if (notes.length) {
      var emptyTxt = nch
        ? esc((byBook[nb] ? byBook[nb].name : '') + ' ' + nch + '장에' + (nq.trim() ? ' ‘' + nq.trim() + '’가' : '') + ' 맞는 노트가 없습니다.')
        : '‘' + esc(nq.trim()) + '’에 맞는 노트가 없습니다.';
      nh += '<div class="empty" id="ntEmpty"' + (nShown ? ' hidden' : '') + '>' + emptyTxt + '</div>';
    }
    /* 정렬·검색 줄 (v9.0) — 노트가 쌓일수록 최근순과 성경 권순을 오갈 수 있어야 한다 */
    var nbar = notes.length ? '<div class="nbar">' +
      '<span class="nbl">정렬</span>' +
      '<div class="nseg">' +
        '<button class="nso' + (UI.noteSort === 'book' ? '' : ' on') + '" data-act="notesort" data-s="recent" aria-pressed="' + (UI.noteSort === 'book' ? 'false' : 'true') + '">최근순</button>' +
        '<button class="nso' + (UI.noteSort === 'book' ? ' on' : '') + '" data-act="notesort" data-s="book" aria-pressed="' + (UI.noteSort === 'book' ? 'true' : 'false') + '">권순</button>' +
      '</div>' +
      '<input id="nq" class="nqin" type="search" inputmode="search" autocomplete="off" placeholder="제목·내용 검색" value="' + esc(nq) + '" aria-label="묵상 노트 검색">' +
      '</div>' : '';
    var ntCount = '묵상 노트 ' + ((nq.trim() || nb) ? nShown + ' / ' + notes.length : String(notes.length));

    /* 목차 점프 (v8.0) — 목록이 길어지면 노트 탭 위에서 아래 구역을 찾아 내려가는 일이 많다 */
    var jump = '<div class="njump">' +
      '<button class="nj" data-act="njump" data-t="bm">📖 책갈피 <b>' + bms.length + '</b></button>' +
      '<button class="nj" data-act="njump" data-t="hl">🖍 형광펜 <b>' + hlAll.length + '</b></button>' +
      '<button class="nj" data-act="njump" data-t="nt">📝 노트 <b>' + notes.length + '</b></button></div>';

    return '<section class="hero" style="padding-bottom:8px"><h1>나의 묵상</h1>' +
      '<p class="lead">북마크·형광펜·노트와 통독 기록은 이 기기(브라우저 저장소)에만 저장됩니다. JSON으로 백업할 수 있습니다.</p></section>' +
      treadBarHtml() +
      '<div class="actrow" style="padding:10px 0 6px"><button class="btn primary" data-act="newnote">✎ 새 묵상 노트</button>' +
      '<button class="btn" data-go="#/memory">🎯 암송 게임</button></div>' +
      '<div class="actrow" style="padding:0 0 8px"><button class="btn" data-act="export">⬇ 백업 내보내기</button>' +
      '<button class="btn" data-act="import">⬆ 가져오기</button>' +
      '<button class="btn" data-act="v12exporttxt">📄 텍스트 내보내기</button>' +
      '<button class="btn" data-act="v12importtxt">📄 텍스트 가져오기</button></div>' +
      '<input type="file" id="impFile" accept="application/json,.json" style="display:none">' +
      '<input type="file" id="impTxt" accept=".txt,text/plain" style="display:none">' +
      jump +
      '<h2 class="sec" id="sec-bm">북마크 ' + bms.length + '</h2>' + bh +
      '<h2 class="sec" id="sec-hl">형광펜 ' + hlAll.length + '</h2>' + hlChips + hh +
      (hlAll.length ? '<p class="chipinfo" style="white-space:normal;padding:6px 2px 0">목록의 ✎ 메모로 바로 고칠 수 있고, 절을 누르면 색까지 바꾸는 시트가 열립니다.</p>' : '') +
      '<h2 class="sec" id="sec-nt"><span id="ntCount">' + ntCount + '</span></h2>' + nbar + nbf + ncf + nh +
      '<p class="src" style="border:none;margin-top:18px">저장 위치: ' + esc(location.origin) + ' 의 브라우저 저장소 · 앱을 삭제하거나 브라우저 데이터를 지우면 함께 사라지니 가끔 백업해 두세요.</p>';
  }

  function exportPayload() {
    return {
      app: 'bible-companion', version: 12, exportedAt: new Date().toISOString(),
      bookmarks: S.bookmarks, notes: S.notes,
      read: S.read, days: S.days, hl: S.hl, pref: S.pref, last: S.last, plan: S.plan,
      v12: { games: V.games, custom: V.custom, quiet: V.quiet, par: V.par, ttsRate: V.ttsRate }
    };
  }

  function viewEditor(noteId, refParam) {
    var note = noteId && noteId !== 'new' ? S.notes.filter(function (n) { return n.id === noteId; })[0] : null;
    var ref = note ? note.ref : (refParam || '');
    var r = ref ? refInfo(ref) : null;
    var defaultTitle = r ? r.title : '';
    var html = headBlock({
      back: note ? '#/notes' : (r ? r.href : '#/notes'),
      kicker: '묵상 노트',
      title: note ? '노트 수정' : '새 노트',
      sub: r ? (r.label + ' · ' + r.title) : '자유롭게 기록해 보세요'
    });
    html += '<div class="editor">' +
      '<label for="ntTitle">제목</label>' +
      '<input id="ntTitle" type="text" value="' + esc(note ? note.title : defaultTitle) + '" placeholder="예: 오늘 읽은 말씀">' +
      '<label for="ntBody">묵상</label>' +
      '<textarea id="ntBody" placeholder="마음에 남은 구절과 지금의 생각, 기도제목을 적어 보세요.">' + esc(note ? note.body : '') + '</textarea>' +
      '<div class="edrow">' +
        '<button class="btn primary" data-act="savenote" data-id="' + esc(note ? note.id : '') + '" data-ref="' + esc(ref) + '">저장</button>' +
        '<button class="btn" data-go="' + (note ? '#/notes' : (r ? r.href : '#/notes')) + '">취소</button>' +
        (note ? '<button class="btn" data-act="delnode" data-id="' + esc(note.id) + '">삭제</button>' : '') +
      '</div></div>';
    return html;
  }

  /* ---------- about ---------- */
  function viewAbout() {
    return '<section class="about">' +
      '<h1 style="font-size:20px;margin:10px 0 6px">해설 원칙과 출처</h1>' +
      '<p class="block">이 앱의 모든 해설은 정통 개신교·복음주의 주류에서 통용되는 해석만 담았습니다. 개인 블로그나 출처가 확인되지 않은 묵상 글은 사용하지 않았습니다.</p>' +
      '<h3>1. 본문이 기준</h3>' +
      '<p class="block">모든 해설은 성경 66권 본문의 문맥을 1차 기준으로 삼습니다. 장르(서사·율법·시가·예언·복음서·서신·계시록)에 따라 읽는 방식이 다르다는 원칙을 따릅니다.</p>' +
      '<h3>2. 참고한 학술 자료</h3>' +
      '<ul>' +
      '<li>IVP 성경배경주석(구약) — 존 H. 월턴·빅터 매튜스·마크 샤발라스</li>' +
      '<li>IVP 성경배경주석(신약) — 크레이그 S. 키너</li>' +
      '<li>고든 D. 피·더글러스 스튜어트, 『성경을 어떻게 읽을 것인가』(성서유니온)</li>' +
      '<li>NICOT·NICNT·BECNT·WBC 등 정통 주석 시리즈</li>' +
      '<li>NIV 적용주석, 존 칼빈 주석, 매튜 헨리 주석</li>' +
      '<li>F. F. 브루스의 신약 배경·사도행전 연구</li>' +
      '<li>BDB·HALOT(히브리어), BDAG·TDNT(헬라어) 어휘 사전</li>' +
      '<li>요세푸스 『유대고대사』·『유대전쟁사』, 미쉬나 등 1차 사료</li>' +
      '</ul>' +
      '<h3>3. 성경 66권 본문</h3>' +
      '<p class="block">성경 탭은 구약 39권·신약 27권 <b>1,189장 전체 본문</b>을 책 → 장 → 절 순서로 읽도록 구성했습니다. 본문은 저작권이 만료된 <b>개역한글판(1961, 퍼블릭 도메인)</b>을 글자 그대로 수록한 것이며, 대한성서공회의 동일성유지권에 따라 임의로 고치지 않았습니다. 모바일 초기 로딩을 지키기 위해 권별 파일로 나누어, 책을 열 때 그 권만 내려받아 기기에 캐시합니다.</p>' +
      '<p class="block">전체 40권 74곳의 핵심 구절에는 <b>📖 배경·본질 해설</b>을 붙였습니다. 절마다 본문 요지 · 시대·문화 배경 · 성경 전체 맥락의 핵심 · 참고 근거를 읽고, 그 절이 놓인 장으로 돌아갈 수 있습니다. 모든 절은 눌러서 북마크와 묵상 노트로 남길 수 있습니다.</p>' +
      '<p class="block">개역한글판 인쇄본 관례상 21곳은 앞 절에 이어서 읽도록 표기되어 있습니다(예: 시편 92:2–3은 1절에 포함). 이런 절은 본문을 지어내지 않고 “N절에 포함된 절입니다”로 그대로 밝혔습니다.</p>' +
      '<h3>4. 해석이 갈리는 지점</h3>' +
      '<p class="block">출애굽 연대, 로마서 3:22의 ‘그리스도의 믿음’, 요한복음 21장의 아가페·필레오 등은 학계에서도 견해가 나뉩니다. 이런 지점은 단정하지 않고 ‘해석 주의’로 표시했습니다.</p>' +
      '<h3>5. 성경 본문과 저작권</h3>' +
      '<p class="block">본문은 저작재산권 보호기간이 만료된 <b>성경전서 개역한글판(1961, 대한성서공회)</b>을 사용합니다. 출처 표기는 “본문: 개역한글판 (퍼블릭 도메인) · 대한성서공회”로 하며, 본문을 변형하지 않습니다. 저작권이 살아 있는 <b>개역개정</b> 등 현대 역본은 장 단위로 복제하지 않습니다.</p>' +
      '<h3>6. 66권 개관과 1,189장 배경</h3>' +
      '<p class="block">성경 탭에서 어느 책을 열든 <b>시대·저자·기록 목적·핵심 신학·전체 구조</b>를 담은 책 개관을 먼저 읽을 수 있습니다. 각 장을 열면 그 장의 <b>주요 내용·시대·지리·문화 배경·읽기 포인트</b>가 본문 위에 표시됩니다. 66권 1,189장 전부를 정통 개론·주석의 합의된 내용으로 정리했고, 연대나 저자처럼 학계가 갈리는 지점은 ‘해석 주의’로 밝혔습니다.</p>' +
      '<p class="block">본문에서 절을 누르면 <b>원어 시트</b>가 열립니다. 그 절의 핵심 히브리어·헬라어 표기와 음역, 원래 뜻, 문맥 속 의미, 단어별 뜻과 성경 내 용례를 볼 수 있습니다. 원어 뜻은 BDB·HALOT·BDAG·TDNT와 표준 주석의 어휘 논의를 따랐으며, 원어가 직접 매핑된 절이 아닌 경우에는 그 책과 장의 핵심 원어를 함께 보여 줍니다.</p>' +
      v12AboutHtml() +
      v13AboutHtml() +
      v13_1AboutHtml() +
      '<h3>10. 데이터와 개인정보</h3>' +
      '<p class="block">북마크·형광펜·묵상 노트와 통독 기록(읽은 장·연속 읽기)은 서버로 보내지 않고 이 기기의 브라우저 저장소에만 저장됩니다. 백업 파일도 사용자가 직접 내려받을 때만 만들어집니다. 앱은 로그인도, 광고도, 추적도 사용하지 않습니다.</p>' +
      '<p class="small" style="margin-top:18px">바이블 컴패니언 · 말씀·배경·인물 묵상 · 오프라인 사용 가능(PWA)</p>' +
      '</section>';
  }

  /* ---------- search view ---------- */
  function viewSearch(qraw) {
    return headBlock({ back: '#/home', kicker: '검색', title: '‘' + qraw + '’', sub: '성경 본문·구절 해설·배경·인물·원어를 함께 찾았습니다' }) +
      '<div style="margin-top:10px">' + resultHtml(qraw) + '</div>';
  }

  /* ---------- render ---------- */
  var revealTimers = [];
  function clearReveal() {
    revealTimers.forEach(function (t) { clearTimeout(t); });
    revealTimers = [];
  }
  function startReveal() {
    clearReveal();
    var els = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
    if (!els.length) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    els.forEach(function (el, i) {
      revealTimers.push(setTimeout(function () { el.classList.add('in'); }, 110 + i * 190));
    });
    revealTimers.push(setTimeout(function () {
      els.forEach(function (el) { el.classList.add('in'); });
    }, 110 + els.length * 190 + 300));
  }

  function setNav(tab) {
    Array.prototype.forEach.call(document.querySelectorAll('#tabs .nb, #tplnav .nb'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
  }

  function render(opts) {
    opts = opts || {};
    var r = parseRoute();
    var p = r.parts;
    var view = document.getElementById('view');
    var y = window.scrollY;
    var html = '';
    var tab = 'home';
    var detail = false;

    /* 인물·배경·원어 탭은 데이터를 받은 뒤에 그린다 (지연 로딩) */
    var g = (p[0] === 'bg') ? 'bg' : (p[0] === 'word') ? 'word' : (p[0] === 'per') ? 'per' : null;
    if (g && !LAZY_AT[g]) {
      view.innerHTML = '<div class="skel" style="padding:48px 16px;text-align:center"><span class="spin"></span> 불러오는 중…</div>';
      setNav(g);
      needGroup(g).then(function () { render(); }, function () {
        view.innerHTML = '<div class="empty" style="padding:40px 16px;text-align:center">데이터를 불러오지 못했습니다. 연결을 확인한 뒤 다시 열어 주세요.</div>';
      });
      return;
    }

    var v12r = v12Route(p, r.q);
    if (v12r) {
      html = v12r.html; if (v12r.tab) tab = v12r.tab; detail = !!v12r.detail;
    } else if (!p.length || p[0] === 'home') {
      html = viewHome();
    } else if (p[0] === 'sit' && byId.sit[p[1]]) {
      html = viewSit(byId.sit[p[1]]); tab = 'home'; detail = true;
    } else if (p[0] === 'bg' && p[1] && byId.bg[p[1]]) {
      html = viewBg(byId.bg[p[1]]); tab = 'bg'; detail = true;
    } else if (p[0] === 'bg') {
      html = viewBgList(); tab = 'bg';
    } else if (p[0] === 'word' && p[1] && byId.word[p[1]]) {
      html = viewWord(byId.word[p[1]]); tab = 'word'; detail = true;
    } else if (p[0] === 'word') {
      html = viewWordList(); tab = 'word';
    } else if (p[0] === 'bible' && p[1] && byBook[p[1]] && p[2]) {
      html = viewChapter(byBook[p[1]], p[2], r.q.v); tab = 'bible'; detail = true;
    } else if (p[0] === 'bible' && p[1] && byBook[p[1]]) {
      html = viewBook(byBook[p[1]]); tab = 'bible'; detail = true;
    } else if (p[0] === 'bible') {
      html = viewBible(); tab = 'bible';
    } else if (p[0] === 'verse' && byVerse[p[1]]) {
      html = viewVerse(byVerse[p[1]]); tab = 'bible'; detail = true;
    } else if (p[0] === 'per' && p[1] && byId.per[p[1]]) {
      html = viewPer(byId.per[p[1]]); tab = 'per'; detail = true;
    } else if (p[0] === 'per') {
      html = viewPerList(); tab = 'per';
    } else if (p[0] === 'notes') {
      html = viewNotes(); tab = 'notes';
    } else if (p[0] === 'edit') {
      html = viewEditor(p[1], r.q.ref); tab = 'notes';
    } else if (p[0] === 'search') {
      html = viewSearch(r.q.q || '');
    } else if (p[0] === 'about') {
      html = viewAbout();
    } else {
      html = viewHome();
    }

    view.innerHTML = html;
    v13OnRender(p);
    document.body.classList.toggle('has-rdbar', !!view.querySelector('.rdbar'));
    document.body.classList.toggle('quietread', !!(V.quiet && p[0] === 'bible' && p[1] && byBook[p[1]] && p[2]));
    syncBarHeight();
    var hooks = AFTER;
    AFTER = [];
    for (var hi = 0; hi < hooks.length; hi++) {
      try { hooks[hi](); } catch (e) { /* silent */ }
    }
    setNav(tab);
    var top = document.getElementById('top');
    if (top) top.classList.toggle('scrolled', (opts.keepScroll ? y : 0) > 4);

    if (opts.keepScroll) {
      window.requestAnimationFrame(function () { window.scrollTo(0, y); });
    } else {
      window.scrollTo(0, 0);
    }
    if (detail) startReveal();
  }

  /* ---------- history · 안드로이드 뒤로가기 2단계 ---------- */
  var NAV = [];
  var EXIT_ARMED = false;
  var EXIT_AT = 0;
  var EXITING = false;
  function routeNow() { return location.hash || '#/home'; }
  function pushGuard() { try { history.pushState({ bcGuard: 1 }, '', routeNow()); } catch (e) { } }
  function isRootRoute(h) {
    var p = String(h || '').replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
    if (!p.length) return true;
    if (p.length === 1) return ['home', 'bible', 'bg', 'word', 'per', 'notes', 'strong', 'dict', 'chrono', 'feast', 'genealogy', 'intertest', 'harmony', 'memory', 'card', 'atlas', 'mindmap', 'interlinear'].indexOf(p[0]) >= 0;
    return false;
  }
  function parentRoute(h) {
    var p = String(h || '').replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
    if (p[0] === 'bible') return p[1] ? '#/bible/' + p[1] : '#/bible';
    if (p[0] === 'verse') return '#/bible';
    if (p[0] === 'edit') return '#/notes';
    if (p[0] === 'search') return '#/home';
    if (p[0] === 'strong') return '#/strong';
    if (p[0] === 'dict') return '#/dict';
    if (p[0] === 'harmony') return '#/harmony';
    return '#/home';
  }
  /* 모든 화면 이동은 해시 이동으로 하고, 브라우저 뒤로가기는 실제 히스토리를 따라간다.
     맨 아래에는 여분의 guard 엔트리를 두어, 첫 화면에서 뒤로가기가 곧바로 앱을 닫지 않게 한다. */
  function goTo(h) {
    if (!h) return;
    h = String(h);
    if (h === routeNow()) { render(); return; }
    location.hash = h;
  }

  /* ---------- input handling ---------- */
  /* 타이핑 중에는 색인 탐색을 미룬다 — 글자마다 전수 색인을 훑으면 입력이 끊긴다 */
  var Q_TIMER = {};
  function debounceQ(key, fn) {
    clearTimeout(Q_TIMER[key]);
    Q_TIMER[key] = setTimeout(fn, 170);
  }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'q') {
      var wrap = t.closest('.search');
      if (wrap) wrap.classList.toggle('has', !!t.value);
      var box = document.getElementById('results');
      if (!box) return;
      var v = t.value.trim();
      if (!v) { box.innerHTML = ''; return; }
      debounceQ('q', function () {
        var bx = document.getElementById('results');
        if (!bx) return;
        var nv = String((document.getElementById('q') || {}).value || '');
        bx.innerHTML = nv.trim() ? resultHtml(nv) : '';
      });
      return;
    }
    if (t.id === 'vq') {
      var vbox = document.getElementById('vresults');
      if (!vbox) return;
      listState.bible.q = t.value;
      var vv = t.value.trim();
      if (!vv) { vbox.innerHTML = ''; return; }
      debounceQ('vq', function () {
        var vx = document.getElementById('vresults');
        if (!vx) return;
        var nv2 = String((document.getElementById('vq') || {}).value || '');
        listState.bible.q = nv2;
        vx.innerHTML = nv2.trim() ? resultHtml(nv2) : '';
      });
      return;
    }
    if (t.id === 'nq') {
      UI.noteQ = t.value;
      filterNoteRows(t.value);
      return;
    }
    if (t.id === 'lq') {
      var r = parseRoute();
      var key = r.parts[0];
      if (!listState[key]) return;
      listState[key].q = t.value;
      var box2 = document.getElementById('list');
      if (!box2) return;
      if (key === 'bg') box2.innerHTML = bgListHtml();
      else if (key === 'per') {
        box2.innerHTML = perListHtml();
      } else if (key === 'word') {
        var st2 = listState.word, q2 = norm(t.value);
        var items2 = WDS.filter(function (w) {
          if (st2.lang !== '전체' && w.lang !== st2.lang) return false;
          if (!q2) return true;
          return norm([w.word, w.translit, w.gloss, w.summary, w.body, w.lang].join(' ')).indexOf(q2) >= 0;
        });
        box2.innerHTML = items2.length ? '<div class="list">' + items2.map(function (w) {
          return '<button class="item" data-go="#/word/' + w.id + '">' +
            '<span class="e w">' + esc(w.word) + '</span>' +
            '<span class="b"><span class="t">' + esc(w.translit) + ' · ' + esc(w.gloss) + '</span>' +
            '<span class="s">' + esc(w.summary) + '</span>' +
            '<span class="m">' + esc(w.lang) + '</span></span></button>';
        }).join('') + '</div>' : '<div class="empty">해당하는 원어가 없습니다.</div>';
      }
    }
  });

  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('vrow')) {
      e.preventDefault();
      e.target.click();
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'hleInput') {
      e.preventDefault();
      var hsv = document.querySelector('#view [data-act="hlesave"]');
      if (hsv) hsv.click();
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'hlNote') {
      e.preventDefault();
      var hsave = document.querySelector('#sheetHost [data-act="hlnote"]');
      if (hsave) hsave.click();
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'q') {
      var v = e.target.value.trim();
      if (v) goTo('#/search?q=' + encodeURIComponent(v));
    }
  });

  /* ---------- click handling ---------- */
  document.addEventListener('click', function (e) {
    var go = e.target.closest('[data-go]');
    if (go) {
      e.preventDefault();
      var dest = go.getAttribute('data-go');
      if (SHEET_OPEN) { AFTER_SHEET_NAV = dest; closeSheet(true); return; }
      goTo(dest);
      return;
    }

    var bm = e.target.closest('[data-bm]');
    if (bm) {
      e.preventDefault();
      var ref = bm.getAttribute('data-bm');
      var on = toggleBm(ref);
      Array.prototype.forEach.call(document.querySelectorAll('[data-bm]'), function (el) {
        if (el.getAttribute('data-bm') !== ref) return;
        el.textContent = (el.classList.contains('btn') || el.classList.contains('act')) ? (on ? '★ 북마크됨' : '☆ 북마크') : (on ? '★' : '☆');
      });
      var block = bm.closest('.vblock');
      if (block) {
        block.classList.toggle('hasbm', on);
        var vn = block.querySelector('.vn');
        if (vn) {
          var dot = vn.querySelector('.bmdot');
          if (on && !dot) { dot = document.createElement('i'); dot.className = 'bmdot'; dot.textContent = '★'; vn.appendChild(dot); }
          if (!on && dot) dot.remove();
        }
      }
      return;
    }

    var vrow = e.target.closest('.vrow');
    if (vrow) {
      if (e.target.closest('.vmore')) {
        var vbx = vrow.closest('.vblock');
        if (vbx) vbx.classList.toggle('vopen');
        return;
      }
      var vb = vrow.closest('.vblock');
      if (vb && V.paint) { v12paintVerse(vrow); return; }
      if (vb) {
        var r2 = parseRoute();
        var bk2 = byBook[r2.parts[1]];
        var ch2 = parseInt(r2.parts[2], 10) || 1;
        var n2 = parseInt(vb.getAttribute('data-v'), 10) || 1;
        var d2 = bk2 && BB.done[bk2.id];
        var txt = (d2 && d2.ch && d2.ch[ch2 - 1]) ? (d2.ch[ch2 - 1][n2 - 1] || '') : '';
        if (bk2) openVerseSheet(bk2, ch2, n2, txt);
      }
      return;
    }

    var retch = e.target.closest('[data-act="retch"]');
    if (retch) {
      var rb = byBook[retch.getAttribute('data-b')];
      if (rb) {
        delete BB.cache[rb.id];
        delete BB.done[rb.id];
        goTo('#/bible/' + rb.id + '/' + retch.getAttribute('data-ch'));
      }
      return;
    }

    var f = e.target.closest('[data-f]');
    if (f) {
      var parts = f.getAttribute('data-f').split(':');
      var key = parts[0], field = parts[1], val = parts.slice(2).join(':');
      if (listState[key]) {
        listState[key][field] = val;
        render({ keepScroll: true });
      }
      return;
    }

    var act = e.target.closest('[data-act]');
    if (!act) return;
    var a = act.getAttribute('data-act');

    if (a === 'gtoggle') {
      var gid = act.getAttribute('data-b');
      var gbx = act.closest('.guide');
      if (gbx) {
        var nowOpen = !gbx.classList.contains('on');
        gbx.classList.toggle('on', nowOpen);
        UI.bookOpen[gid] = nowOpen;
        act.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');
        var cv = act.querySelector('.gchev');
        if (cv) cv.textContent = nowOpen ? '▴' : '▾';
      }
      return;
    }
    if (a === 'citoggle') {
      var cid = act.getAttribute('data-b') + ':' + act.getAttribute('data-ch');
      var cbox = act.closest('.chapintro');
      if (cbox) {
        var w = !cbox.classList.contains('wide');
        cbox.classList.toggle('wide', w);
        UI.chapOpen[cid] = w;
        act.setAttribute('aria-expanded', w ? 'true' : 'false');
        var ccv = act.querySelector('.gchev');
        if (ccv) ccv.textContent = w ? '▴' : '▾';
      }
      return;
    }
    if (a === 'sheetclose') { closeSheet(true); return; }
    if (a === 'readmark') {
      var rbk = byBook[act.getAttribute('data-b')];
      var rch = parseInt(act.getAttribute('data-ch'), 10) || 1;
      if (!rbk) return;
      var nowRead = !isRead(rbk.id, rch);
      var pbm = planInfo(), beforeDone = pbm ? (pbm.todayDone >= pbm.today.length) : true;
      markRead(rbk, rch, nowRead);
      render({ keepScroll: true });
      if (nowRead) {
        var celm = planDoneMsg(beforeDone);
        if (celm) { toast(celm); return; }
        var st = streakInfo();
        toast(rbk.name + ' ' + rch + '장 읽음 · 오늘 ' + todayRead() + '장' + (st.cur > 1 ? ' · ' + st.cur + '일 연속' : ''));
      } else {
        toast(rbk.name + ' ' + rch + '장 읽음 표시를 지웠어요');
      }
      return;
    }
    if (a === 'readnext') {
      var nbk = byBook[act.getAttribute('data-b')];
      var nch = parseInt(act.getAttribute('data-ch'), 10) || 1;
      if (!nbk) return;
      var pbn = planInfo(), beforeN = pbn ? (pbn.todayDone >= pbn.today.length) : true;
      markRead(nbk, nch, true);
      var celn = planDoneMsg(beforeN);
      if (celn) toast(celn);
      else {
        var s2 = streakInfo();
        toast(nbk.name + ' ' + nch + '장 읽음 · 오늘 ' + todayRead() + '장' + (s2.cur > 1 ? ' · ' + s2.cur + '일 연속' : ''));
      }
      if (nch < nbk.ch) goTo('#/bible/' + nbk.id + '/' + (nch + 1));
      else if (bookIdx[nbk.id] < BOOKS.length - 1) {
        var nxt = BOOKS[bookIdx[nbk.id] + 1];
        goTo('#/bible/' + nxt.id + '/1');
      } else {
        goTo('#/bible/' + nbk.id);
      }
      return;
    }
    if (a === 'rdnext') {
      var xbk = byBook[act.getAttribute('data-b')];
      var xch = parseInt(act.getAttribute('data-ch'), 10) || 1;
      if (!xbk) return;
      var xWas = isRead(xbk.id, xch);
      if (!xWas) {
        var pbx = planInfo(), beforeX = pbx ? (pbx.todayDone >= pbx.today.length) : true;
        markRead(xbk, xch, true);
        var celx = planDoneMsg(beforeX);
        if (celx) toast(celx);
        else {
          var xst = streakInfo();
          toast(xbk.name + ' ' + xch + '장 읽음 · 오늘 ' + todayRead() + '장' + (xst.cur > 1 ? ' · ' + xst.cur + '일 연속' : ''));
        }
      }
      if (xch < xbk.ch) goTo('#/bible/' + xbk.id + '/' + (xch + 1));
      else if (bookIdx[xbk.id] < BOOKS.length - 1) goTo('#/bible/' + BOOKS[bookIdx[xbk.id] + 1].id + '/1');
      else goTo('#/bible/' + xbk.id);
      return;
    }
    if (a === 'rdpref') { openPrefSheet(); return; }
    if (a === 'setpref') {
      var pk = act.getAttribute('data-k'), pv = parseInt(act.getAttribute('data-v'), 10) || 0;
      if (pk === 'ff') S.pref.ff = pv === 1 ? 'sans' : (pv === 2 ? 'round' : 'serif');
      else if (pk === 'fs' || pk === 'lh' || pk === 'ls') S.pref[pk] = pv;
      saveState();
      applyPref();
      openPrefSheet();
      return;
    }
    if (a === 'hl') {
      var hbk = byBook[act.getAttribute('data-b')];
      var hch = parseInt(act.getAttribute('data-ch'), 10) || 1;
      var hv = parseInt(act.getAttribute('data-v'), 10) || 1;
      var hc = act.getAttribute('data-c') || '';
      if (!hbk) return;
      var href2 = 'bv:' + hbk.id + ':' + hch + ':' + hv;
      var prevHl = hlOf(href2);
      if (hc && prevHl && prevHl.c === hc) hc = '';
      var rec = setHl(href2, hc, verseTextOf(hbk, hch, hv));
      paintHl(href2, rec ? rec.c : '');
      var shost = document.getElementById('sheetHost');
      if (shost) {
        Array.prototype.forEach.call(shost.querySelectorAll('.hlsw'), function (el) {
          var sel = !!(rec && el.getAttribute('data-c') === rec.c);
          el.classList.toggle('on', sel);
          el.setAttribute('aria-pressed', sel ? 'true' : 'false');
        });
        var clrb = shost.querySelector('.hlnone');
        if (clrb) clrb.disabled = !rec;
      }
      toast(rec ? (HL_COLORS[rec.c] + ' 형광펜으로 표시했어요') : '형광펜을 지웠어요');
      return;
    }
    if (a === 'hlnote') {
      var lnbk = byBook[act.getAttribute('data-b')];
      var lnch = parseInt(act.getAttribute('data-ch'), 10) || 1;
      var lnv = parseInt(act.getAttribute('data-v'), 10) || 1;
      var lnref = 'bv:' + (lnbk ? lnbk.id : '') + ':' + lnch + ':' + lnv;
      var lnin = document.getElementById('hlNote');
      if (!hlOf(lnref)) {
        toast('형광펜 색을 먼저 골라 주세요');
        if (lnin) lnin.focus();
        return;
      }
      var lnval = lnin ? lnin.value.trim() : '';
      setHlNote(lnref, lnval);
      if (lnin) lnin.value = hlOf(lnref).n || '';
      toast(lnval ? '한 줄 메모를 저장했어요' : '메모를 지웠어요');
      return;
    }
    if (a === 'copyv') {
      var cbk = byBook[act.getAttribute('data-b')];
      if (cbk) copyText(cbk, parseInt(act.getAttribute('data-ch'), 10) || 1, parseInt(act.getAttribute('data-v'), 10) || 1);
      return;
    }
    if (a === 'vstep') {
      var vbk = byBook[act.getAttribute('data-b')];
      var vch = parseInt(act.getAttribute('data-ch'), 10) || 1;
      var vv2 = parseInt(act.getAttribute('data-v'), 10) || 1;
      var vd = parseInt(act.getAttribute('data-d'), 10) || 1;
      if (!vbk) return;
      var arr2 = (BB.done[vbk.id] && BB.done[vbk.id].ch && BB.done[vbk.id].ch[vch - 1]) || [];
      var nv = vv2 + vd;
      if (nv < 1 || (arr2.length && nv > arr2.length)) return;
      openVerseSheet(vbk, vch, nv, verseTextOf(vbk, vch, nv));
      return;
    }
    if (a === 'wmore') {
      var wc = act.closest('.wcard');
      if (wc) {
        var on2 = !wc.classList.contains('on');
        wc.classList.toggle('on', on2);
        var chv = act.querySelector('.gchev');
        if (chv) chv.textContent = on2 ? '▴' : '▾';
      }
      return;
    }
    if (a === 'wjump') {
      var wid = act.getAttribute('data-wid');
      var host2 = document.getElementById('sheetHost');
      var card = host2 && host2.querySelector('[data-wrow="' + wid + '"]');
      if (card) {
        card.classList.add('on');
        try { card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { }
        card.classList.add('flash');
        setTimeout(function () { card.classList.remove('flash'); }, 900);
      }
      return;
    }
    if (a === 'note') {
      var rf = act.getAttribute('data-ref') || '';
      goTo('#/edit/new?ref=' + encodeURIComponent(rf));
      return;
    }
    if (a === 'newnote') { goTo('#/edit/new'); return; }
    if (a === 'setgoal') {
      setGoal(parseInt(act.getAttribute('data-g'), 10) || 0);
      render({ keepScroll: true });
      toast(dayGoal() ? '하루 목표를 ' + dayGoal() + '장으로 정했어요' : '하루 목표를 껐어요');
      return;
    }
    if (a === 'hlfilter') {
      UI.hlFilter = act.getAttribute('data-c') || '';
      render({ keepScroll: true });
      return;
    }
    /* --- v9.0 노트 정렬(최근순/권순) --- */
    if (a === 'notesort') {
      var nsv = act.getAttribute('data-s') === 'book' ? 'book' : 'recent';
      if (UI.noteSort === nsv) return;
      UI.noteSort = nsv;
      render({ keepScroll: true });
      return;
    }
    /* --- v10.0 노트 탭 권 필터 --- */
    if (a === 'notebook') {
      UI.noteB = act.getAttribute('data-b') || '';
      UI.noteCh = '';
      render({ keepScroll: true });
      return;
    }
    /* --- v11.0 노트 탭 장 필터 --- */
    if (a === 'notechapter') {
      UI.noteCh = act.getAttribute('data-ch') || '';
      render({ keepScroll: true });
      return;
    }
    /* --- v11.0 장 끝 요약에서 그 장 노트만 보기 --- */
    if (a === 'recapnotes') {
      UI.noteB = act.getAttribute('data-b') || '';
      UI.noteCh = act.getAttribute('data-ch') || '';
      goTo('#/notes');
      return;
    }
    /* --- v11.0 장 끝 '이 장에 남긴 것' 펼치기/접기 --- */
    if (a === 'recaptoggle') {
      var rw = act.closest('.chrecap');
      if (rw) {
        var ropen = !rw.classList.contains('on');
        rw.classList.toggle('on', ropen);
        act.setAttribute('aria-expanded', ropen ? 'true' : 'false');
        var rcv = act.querySelector('.crc');
        if (rcv) rcv.textContent = ropen ? '▴' : '▾';
      }
      return;
    }
    /* --- v8.0 노트 탭 목차 점프 --- */
    if (a === 'njump') {
      var jel = document.getElementById('sec-' + (act.getAttribute('data-t') || ''));
      if (jel) {
        var hh2 = document.getElementById('top');
        var off = (hh2 ? hh2.offsetHeight : 0) + 10;
        var jtop = jel.getBoundingClientRect().top + (window.scrollY || 0) - off;
        try { window.scrollTo({ top: jtop, behavior: 'smooth' }); } catch (err) { window.scrollTo(0, jtop); }
      }
      return;
    }
    /* --- v7.0 통독 코스 --- */
    if (a === 'plansheet') { openPlanSheet(); return; }
    if (a === 'setcourse') {
      var sc = setCourse(act.getAttribute('data-c'));
      if (!sc) return;
      render({ keepScroll: true });
      toast(sc.name + ' 시작 · 오늘 ' + courseDays(sc)[0].length + '장');
      if (SHEET_OPEN) openPlanSheet();
      return;
    }
    if (a === 'catchup') {
      var cu = catchUpPlan();
      render({ keepScroll: true });
      if (cu.ok && SHEET_OPEN) openPlanSheet();
      toast(cu.msg);
      return;
    }
    if (a === 'planclear') {
      clearCourse();
      closeSheet(true);
      render({ keepScroll: true });
      toast('통독 코스를 해제했어요');
      return;
    }
    if (a === 'planjump') {
      var pk = act.getAttribute('data-k');
      if (!pk) { openPlanSheet(); return; }
      goTo(chRef(pk).href);
      return;
    }
    /* --- v7.0 노트 탭 형광펜 메모 인라인 수정 --- */
    if (a === 'hlmedit') {
      UI.hlEdit = act.getAttribute('data-ref') || '';
      render({ keepScroll: true });
      return;
    }
    if (a === 'hlesave') {
      var hrf = act.getAttribute('data-ref') || '';
      var hin = document.getElementById('hleInput');
      var hval = hin ? hin.value : '';
      if (!hlOf(hrf)) { toast('형광펜을 찾지 못했어요'); return; }
      setHlNote(hrf, hval);
      UI.hlEdit = '';
      render({ keepScroll: true });
      toast(String(hval).trim() ? '한 줄 메모를 저장했어요' : '메모를 지웠어요');
      return;
    }
    if (a === 'hlecancel') {
      UI.hlEdit = '';
      render({ keepScroll: true });
      return;
    }
    /* --- v7.0 검색 더 보기 --- */
    if (a === 'morehits') {
      var mq = act.getAttribute('data-q') || '';
      var mbox = document.getElementById(act.getAttribute('data-box') || '');
      SEARCH_SHOWN[mq] = (SEARCH_SHOWN[mq] || 60) + 60;
      if (mbox) paintTextHits(mbox, mq, true);
      return;
    }
    if (a === 'tipclose') {
      markTipSeen();
      return;
    }
    if (a === 'perreset') { listState.per.tag = '전체'; listState.per.q = ''; render({ keepScroll: true }); return; }
    if (a === 'reload') { location.reload(); return; }
    if (a === 'savenote') {
      var id = act.getAttribute('data-id');
      var refv = act.getAttribute('data-ref') || '';
      var title = (document.getElementById('ntTitle') || {}).value || '';
      var body = (document.getElementById('ntBody') || {}).value || '';
      if (!title.trim() && !body.trim()) { toast('내용을 조금 적어 주세요'); return; }
      var now = new Date().toISOString();
      if (id) {
        S.notes = S.notes.map(function (n) {
          if (n.id !== id) return n;
          return { id: n.id, ref: n.ref, title: title.trim() || '제목 없음', body: body, createdAt: n.createdAt, updatedAt: now };
        });
      } else {
        S.notes.unshift({ id: uid(), ref: refv, title: title.trim() || '묵상 노트', body: body, createdAt: now, updatedAt: now });
      }
      saveState();
      /* 저장한 노트가 지금 걸려 있는 권·장 필터에 가려져 보이지 않는 일을 막는다 (v11.0) */
      UI.noteB = ''; UI.noteCh = ''; UI.noteQ = '';
      toast('노트를 저장했어요');
      goTo('#/notes');
      return;
    }
    if (a === 'delnode') {
      var did = act.getAttribute('data-id');
      S.notes = S.notes.filter(function (n) { return n.id !== did; });
      saveState();
      toast('노트를 삭제했어요');
      goTo('#/notes');
      return;
    }
    if (a === 'export') {
      var payload = exportPayload();
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      var d = new Date();
      var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
      link.href = url;
      link.download = 'bible-companion-' + stamp + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
      toast('백업 파일을 내려받았어요');
      return;
    }
    if (a === 'import') {
      var fi = document.getElementById('impFile');
      if (fi) fi.click();
      return;
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'hlNote') {
      var nref = e.target.getAttribute('data-ref') || '';
      if (nref && hlOf(nref)) setHlNote(nref, e.target.value);
      return;
    }
    if (!e.target || e.target.id !== 'impFile') return;
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var o = JSON.parse(String(reader.result));
        if (!o || typeof o !== 'object' || Array.isArray(o)) { toast('백업 파일 형식이 아닙니다 (JSON 객체)'); return; }
        var known = ['bookmarks', 'notes', 'read', 'days', 'hl', 'pref', 'last', 'plan'];
        var hasAny = known.some(function (k) { return o[k] != null; });
        if (!hasAny) { toast('이 파일에서 복원할 항목을 찾지 못했어요'); return; }
        var nb = Array.isArray(o.bookmarks) ? o.bookmarks : [];
        var nn = Array.isArray(o.notes) ? o.notes : [];
        var addB = 0, addN = 0, addR = 0, addH = 0, addP = 0, addV = 0;
        var haveB = {}; S.bookmarks.forEach(function (b) { haveB[b.ref] = 1; });
        nb.forEach(function (b) { if (b && b.ref && !haveB[b.ref]) { S.bookmarks.push(b); haveB[b.ref] = 1; addB++; } });
        var haveN = {}; S.notes.forEach(function (n) { haveN[n.id] = 1; });
        nn.forEach(function (n) {
          if (!n) return;
          if (!n.id) n.id = uid();
          if (!haveN[n.id]) { S.notes.push(n); haveN[n.id] = 1; addN++; }
        });
        /* v5.0: 통독 기록·형광펜도 백업에서 복원 (v1 백업은 이 항목이 없어도 그대로 동작) */
        if (o.read && typeof o.read === 'object') {
          Object.keys(o.read).forEach(function (k) { if (!S.read[k] && o.read[k]) { S.read[k] = o.read[k]; addR++; } });
        }
        if (o.days && typeof o.days === 'object') {
          Object.keys(o.days).forEach(function (k) {
            var v = parseInt(o.days[k], 10) || 0;
            if (v > (S.days[k] || 0)) S.days[k] = v;
          });
        }
        if (Array.isArray(o.hl)) {
          o.hl.forEach(function (h) {
            if (!h || !h.ref || !h.c) return;
            if (!hlOf(h.ref)) { S.hl.push(h); addH++; }
          });
        }
        if (o.pref && typeof o.pref === 'object') {
          ['fs', 'lh'].forEach(function (k) { if (typeof o.pref[k] === 'number' && typeof S.pref[k] !== 'number') S.pref[k] = o.pref[k]; });
          if (o.pref.ff === 'sans' || o.pref.ff === 'serif') { if (!S.pref.ff) S.pref.ff = o.pref.ff; }
          if (typeof o.pref.goal === 'number' && typeof S.pref.goal !== 'number') S.pref.goal = o.pref.goal;
          if (o.pref.tip1 && !S.pref.tip1) S.pref.tip1 = 1;
        }
        if (!S.last && o.last && o.last.b && byBook[o.last.b]) S.last = o.last;
        if (o.v12 && typeof o.v12 === 'object') {
          if (o.v12.games && typeof o.v12.games === 'object') { V.games = o.v12.games; addV = 1; }
          if (o.v12.custom && o.v12.custom.books && o.v12.custom.books.length && !V.custom) { V.custom = o.v12.custom; addV = 1; }
          if (o.v12.par === 'off' || o.v12.par === 'vert' || o.v12.par === 'horiz' || o.v12.par === 'grid') { if (V.par === 'off') V.par = o.v12.par; }
          saveV();
        }
        /* v7.0/v8.0: 통독 코스도 백업에 담긴다 (없는 예전 백업은 그대로 동작) */
        if (o.plan && typeof o.plan === 'object' && o.plan.id && courseById(String(o.plan.id)) && !S.plan) {
          S.plan = {
            id: String(o.plan.id),
            start: /^\d{4}-\d{2}-\d{2}$/.test(String(o.plan.start || '')) ? String(o.plan.start) : dayKey(),
            at: o.plan.at || null
          };
          addP = 1;
        }
        saveState();
        applyPref();
        var parts = [];
        if (addB) parts.push('책갈피 ' + addB);
        if (addN) parts.push('노트 ' + addN);
        if (addR) parts.push('읽음 ' + addR + '장');
        if (addH) parts.push('형광펜 ' + addH);
        if (addP) parts.push('코스 ' + S.plan.id);
        if (addV) parts.push('게임·맞춤 설정');
        toast('가져왔어요 · ' + (parts.length ? parts.join(' · ') : '새로 더한 항목 없음(이미 있는 기록)'));
        render({ keepScroll: true });
      } catch (err) {
        toast('파일을 읽을 수 없습니다 (JSON 확인)');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  /* ---------- theme button ---------- */
  var themeBtn = document.getElementById('themeBtn');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      var next = cur === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(TH_KEY, next); } catch (e) { }
    });
  }

  /* ---------- header shadow ---------- */
  window.addEventListener('scroll', function () {
    var top = document.getElementById('top');
    if (top) top.classList.toggle('scrolled', window.scrollY > 4);
  }, { passive: true });

  /* ======================================================================
     v12.0 — 스터디 성경 · A단계: 본문 중심 읽기 템플릿 · TTS 낭독 · 역본 병렬 · 칠하기 모드 · 내 역본
     ====================================================================== */
  var VK = QA_MODE ? 'bc.v12.v1:qa' : 'bc.v12.v1';
  function blankV12() {
    return {
      ttsRate: 1, ttsPos: null, paint: false, paintColor: 'y', quiet: false, par: 'off',
      own: null, games: { best: 0, level: 1, plays: 0 }, custom: null, dictL: 'A', mem: null,
      tpl: 'std', inter: false, xrefOn: false, layout: 1, sync: true, dock: false,
      dockTab: 'xref', auxTab: 'bg', penC: 'r', penW: 2, penTool: 'pen', morph: false
    };
  }
  var V = (function () {
    var v = blankV12();
    try {
      var raw = localStorage.getItem(VK);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          ['ttsRate', 'paintColor', 'par', 'dictL'].forEach(function (k) { if (typeof o[k] === 'string' || typeof o[k] === 'number') v[k] = o[k]; });
          ['paint', 'quiet'].forEach(function (k) { v[k] = !!o[k]; });
          v.ttsPos = (o.ttsPos && o.ttsPos.b && byBook[o.ttsPos.b]) ? o.ttsPos : null;
          v.own = (o.own && typeof o.own === 'object') ? o.own : null;
          v.games = (o.games && typeof o.games === 'object') ? o.games : v.games;
          v.custom = (o.custom && o.custom.books && o.custom.books.length) ? o.custom : null;
          v.mem = (o.mem && typeof o.mem === 'object') ? o.mem : null;
          ['tpl', 'dockTab', 'auxTab', 'penC', 'penTool'].forEach(function (k) { if (typeof o[k] === 'string') v[k] = o[k]; });
          ['inter', 'xrefOn', 'sync', 'dock', 'morph'].forEach(function (k) { if (typeof o[k] === 'boolean') v[k] = o[k]; });
          if (o.layout === 1 || o.layout === 2 || o.layout === 3) v.layout = o.layout;
          if (o.penW === 1 || o.penW === 2 || o.penW === 3) v.penW = o.penW;
        }
      }
    } catch (e) { /* silent */ }
    return v;
  })();
  function saveV() { try { localStorage.setItem(VK, JSON.stringify(V)); } catch (e) { /* silent */ } }
  BC.v12 = { get: function () { return V; }, key: VK };

  /* ---------- A1. 읽기 설정 확장: 글꼴 · 크기 · 자간 · 줄간격 · 조용한 읽기 ---------- */
  PREF_FS = [14, 15.5, 17, 18.5, 20, 22];
  PREF_LH = [1.6, 1.8, 2.0, 2.2];
  var PREF_LS = ['-.01em', '0em', '.02em', '.05em'];
  var PREF_FF = {
    serif: '"Noto Serif KR","Nanum Myeongjo","Batang","Apple SD Gothic Neo",Georgia,serif',
    sans: 'system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    round: '"Nanum Gothic","Noto Sans KR","Apple SD Gothic Neo",sans-serif'
  };
  /* ---------- A2. TTS 낭독 (브라우저 speechSynthesis) ---------- */
  var TTS_OK = (typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined');
  var TT = { on: false, b: '', ch: 0, v: 1, playing: false, loopFrom: 0, utter: null, voice: null, timer: null };
  function ttsVoices() {
    if (!TTS_OK) return [];
    try { return window.speechSynthesis.getVoices() || []; } catch (e) { return []; }
  }
  function ttsPickVoice() {
    var vs = ttsVoices();
    var ko = vs.filter(function (x) { return /^ko/i.test(x.lang || ''); });
    TT.voice = ko.length ? ko[0] : null;
    return TT.voice;
  }
  if (TTS_OK && window.speechSynthesis) {
    try { window.speechSynthesis.onvoiceschanged = function () { ttsPickVoice(); }; } catch (e) { }
    ttsPickVoice();
  }
  function ttsVerses() {
    var d = BB.done[TT.b];
    if (!d || !d.ch || !d.ch[TT.ch - 1]) return [];
    return d.ch[TT.ch - 1];
  }
  function ttsSetRate(r) { V.ttsRate = r; saveV(); }
  function ttsPaint() {
    Array.prototype.forEach.call(document.querySelectorAll('#chapbody .vblock.tts-on'), function (el) { el.classList.remove('tts-on'); });
    var el = document.querySelector('#chapbody .vblock[data-v="' + TT.v + '"]');
    if (el) { el.classList.add('tts-on'); try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { } }
    var lab = document.getElementById('ttsNow');
    if (lab) { var bk = byBook[TT.b]; lab.textContent = (bk ? bk.abbr : '') + ' ' + TT.ch + ':' + TT.v + (TT.playing ? ' 낭독 중' : ' 일시정지'); }
  }
  function ttsChrome() {
    var host = document.getElementById('ttsbar');
    if (!host) return;
    var playBtn = host.querySelector('[data-act="v12tts-play"]');
    if (playBtn) playBtn.textContent = TT.playing ? '⏸ 일시정지' : (TT.v > 1 || TT.loopFrom ? '▶ 이어 듣기' : '▶ 낭독 시작');
    var loopBtn = host.querySelector('[data-act="v12tts-loop"]');
    if (loopBtn) { loopBtn.classList.toggle('on', !!TT.loopFrom); loopBtn.textContent = TT.loopFrom ? '🔁 ' + TT.loopFrom + '절부터 반복' : '🔁 구간 반복'; }
    Array.prototype.forEach.call(host.querySelectorAll('[data-act="v12tts-rate"]'), function (b) {
      var r = parseFloat(b.getAttribute('data-r'));
      b.classList.toggle('on', Math.abs(r - (V.ttsRate || 1)) < 0.01);
    });
    ttsPaint();
  }
  function ttsSpeakCur() {
    if (!TTS_OK) return;
    var vs = ttsVerses();
    if (TT.v < 1) TT.v = 1;
    if (TT.v > vs.length) {
      if (TT.loopFrom) { TT.v = TT.loopFrom; }
      else { ttsStop(true); toast('이 장의 낭독을 마쳤어요'); return; }
    }
    var txt = vs[TT.v - 1] || '';
    if (!txt) { TT.v++; ttsSpeakCur(); return; }
    try { window.speechSynthesis.cancel(); } catch (e) { }
    var u = new SpeechSynthesisUtterance(txt);
    u.lang = 'ko-KR';
    if (TT.voice) u.voice = TT.voice;
    u.rate = Number(V.ttsRate) || 1;
    u.pitch = 1;
    TT.utter = u;
    u.onend = function () {
      if (!TT.playing || TT.utter !== u) return;
      var arr = ttsVerses();
      if (TT.v >= arr.length && TT.loopFrom && TT.loopFrom < TT.v) { TT.v = TT.loopFrom; }
      else if (TT.v >= arr.length) { ttsStop(true); toast('이 장의 낭독을 마쳤어요'); return; }
      else TT.v++;
      V.ttsPos = { b: TT.b, ch: TT.ch, v: TT.v };
      saveV();
      ttsPaint(); ttsChrome();
      ttsSpeakCur();
    };
    u.onerror = function () { if (TT.playing) { TT.playing = false; ttsChrome(); } };
    TT.playing = true;
    try { window.speechSynthesis.speak(u); } catch (e) { TT.playing = false; }
    ttsPaint(); ttsChrome();
  }
  function ttsPlay(b, ch, fromV) {
    if (!TTS_OK) { toast('이 브라우저는 낭독을 지원하지 않습니다'); return; }
    if (TT.playing) { ttsPause(); return; }
    if (TT.b !== b.id || TT.ch !== ch) { TT.b = b.id; TT.ch = ch; TT.v = 1; TT.loopFrom = 0; }
    if (fromV) TT.v = fromV;
    if (TT.v < 1 || TT.v > ttsVerses().length) TT.v = 1;
    ttsPickVoice();
    ttsSpeakCur();
    V.ttsPos = { b: TT.b, ch: TT.ch, v: TT.v }; saveV();
  }
  function ttsPause() {
    if (!TTS_OK) return;
    TT.playing = false;
    try { window.speechSynthesis.pause(); } catch (e) { }
    V.ttsPos = { b: TT.b, ch: TT.ch, v: TT.v }; saveV();
    ttsChrome();
    toast('낭독을 잠시 멈췄어요');
  }
  function ttsStop(done) {
    TT.playing = false;
    if (TTS_OK) { try { window.speechSynthesis.cancel(); } catch (e) { } }
    TT.utter = null;
    if (done) { V.ttsPos = { b: TT.b, ch: TT.ch, v: Math.max(1, TT.v) }; saveV(); }
    Array.prototype.forEach.call(document.querySelectorAll('#chapbody .vblock.tts-on'), function (el) { el.classList.remove('tts-on'); });
    ttsChrome();
  }
  function ttsJump(d) {
    if (!TT.b) return;
    var arr = ttsVerses();
    TT.v = Math.min(arr.length, Math.max(1, TT.v + d));
    V.ttsPos = { b: TT.b, ch: TT.ch, v: TT.v }; saveV();
    if (TT.playing) ttsSpeakCur(); else { ttsPaint(); ttsChrome(); }
  }
  function ttsBarHtml(b, ch) {
    if (!TTS_OK) {
      return '<div class="ttsbar unsupported" id="ttsbar"><span>🔇 이 브라우저는 음성 낭독(speechSynthesis)을 지원하지 않아 낭독 버튼을 숨겼습니다.</span></div>';
    }
    var rates = [0.8, 1, 1.2, 1.5];
    var pos = V.ttsPos && V.ttsPos.b === b.id && V.ttsPos.ch === ch ? V.ttsPos.v : 0;
    if (TT.b !== b.id || TT.ch !== ch) { TT.b = b.id; TT.ch = ch; TT.v = pos || 1; TT.loopFrom = 0; TT.playing = false; }
    var lead = pos > 1 ? '이어 듣기 ' + pos + '절부터' : '이 장을 소리 내어 듣기';
    var h = '<div class="ttsbar" id="ttsbar" role="region" aria-label="낭독 도구">' +
      '<div class="ttsrow1"><span class="ttslbl">🔊 낭독</span><span class="ttsnow" id="ttsNow">' + esc(lead) + '</span></div>' +
      '<div class="ttsrow2">' +
      '<button class="rbtn ttsplay" data-act="v12tts-play" data-b="' + b.id + '" data-ch="' + ch + '">▶ 낭독 시작</button>' +
      '<button class="rbtn" data-act="v12tts-step" data-d="-1" aria-label="이전 절">⏮</button>' +
      '<button class="rbtn" data-act="v12tts-step" data-d="1" aria-label="다음 절">⏭</button>' +
      '<button class="rbtn" data-act="v12tts-loop">🔁 구간 반복</button>' +
      '<button class="rbtn" data-act="v12tts-stop">⏹</button>' +
      '</div><div class="ttsrow3"><span class="ttsrate">속도</span>' +
      rates.map(function (r) {
        return '<button class="rbtn small' + (Math.abs((V.ttsRate || 1) - r) < 0.01 ? ' on' : '') + '" data-act="v12tts-rate" data-r="' + r + '">' + r + '×</button>';
      }).join('') +
      '<span class="ttshint">절을 누르면 그 절부터 · 구간 반복은 지금 절부터 장 끝까지</span></div></div>';
    return h;
  }
  function ttsSyncPos() {
    if (TT.b && TT.ch) { V.ttsPos = { b: TT.b, ch: TT.ch, v: TT.v }; saveV(); }
  }
  window.addEventListener('hashchange', function () {
    if (!TT.playing) return;
    var h = location.hash || '';
    if (h.indexOf('#/bible/' + TT.b + '/' + TT.ch) !== 0) ttsStop(true);
  });

  /* ---------- A3. 역본 병렬 — 개역한글 + KJV(1769 공개 도메인) ---------- */
  var KJV = { cache: {}, done: {}, fail: {} };
  function kjvFile(b) {
    var n = (bookIdx[b.id] || 0) + 1;
    return './data/kjv/' + (n < 10 ? '0' + n : String(n)) + '_' + b.id + '.json';
  }
  function loadKjv(b) {
    if (KJV.done[b.id]) return Promise.resolve(KJV.done[b.id]);
    if (KJV.cache[b.id]) return KJV.cache[b.id];
    var p = fetch(kjvFile(b), { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) { KJV.done[b.id] = d; return d; }, function (e) { delete KJV.cache[b.id]; KJV.fail[b.id] = 1; throw e; });
    KJV.cache[b.id] = p;
    return p;
  }
  function kjvPlain(t) {
    return String(t == null ? '' : t).replace(/\{[HG]\d+\}/g, '').replace(/\s+([.,;:!?])/g, '$1').replace(/\s{2,}/g, ' ').replace(/^\s+|\s+$/g, '');
  }
  function kjvWords(t) {
    /* "In{H7225} the beginning{H7225}" → [[단어, [번호,...]], ...] — 낱말 사이 공백은 원문 그대로 보존 */
    var out = [], last = 0, m, re = /\{([HG]\d+)\}/g;
    var pieces = [], cur = '';
    var i = 0, s = String(t || '');
    var re2 = /([A-Za-z0-9'\u2019-]+)((?:\{[HG]\d+\})+)?/g, mm;
    while ((mm = re2.exec(s))) {
      var nums = [];
      if (mm[2]) { var re3 = /\{([HG]\d+)\}/g, n3; while ((n3 = re3.exec(mm[2]))) nums.push(n3[1]); }
      out.push({ w: mm[1], n: nums });
    }
    return out;
  }
  function kjvVerse(bid, ch, v) {
    var d = KJV.done[bid];
    if (!d || !d.ch || !d.ch[ch - 1]) return '';
    return kjvPlain(d.ch[ch - 1][v - 1] || '');
  }
  function kjvRaw(bid, ch, v) {
    var d = KJV.done[bid];
    if (!d || !d.ch || !d.ch[ch - 1]) return '';
    return d.ch[ch - 1][v - 1] || '';
  }

  /* 내 역본(사용자 로컬 파일) — IndexedDB에만 저장 */
  var OWN_DB = QA_MODE ? 'bc12own:qa' : 'bc12own';
  var OWN = { mem: {}, ready: false, idb: null };
  function ownOpen() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no-idb')); return; }
      var rq;
      try { rq = indexedDB.open(OWN_DB, 1); } catch (e) { rej(e); return; }
      rq.onupgradeneeded = function () { try { rq.result.createObjectStore('v'); } catch (e) { } };
      rq.onsuccess = function () { OWN.idb = rq.result; res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  function ownGetAll() {
    if (OWN.ready) return Promise.resolve(OWN.mem);
    return ownOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('v', 'readonly'), st = tx.objectStore('v'), out = {};
        var rq = st.openCursor();
        rq.onsuccess = function () { var c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else { OWN.mem = out; OWN.ready = true; res(out); } };
        rq.onerror = function () { rej(rq.error); };
      });
    }, function () { OWN.ready = true; return OWN.mem; });
  }
  function ownPutMany(map) {
    return ownOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('v', 'readwrite'), st = tx.objectStore('v');
        Object.keys(map).forEach(function (k) { st.put(map[k], k); });
        tx.oncomplete = function () { Object.keys(map).forEach(function (k) { OWN.mem[k] = map[k]; }); res(); };
        tx.onerror = function () { rej(tx.error); };
      });
    }, function () { Object.keys(map).forEach(function (k) { OWN.mem[k] = map[k]; }); OWN.ready = true; return Promise.resolve(); });
  }
  function ownClear() {
    return ownOpen().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction('v', 'readwrite'), st = tx.objectStore('v');
        st.clear(); tx.oncomplete = function () { OWN.mem = {}; OWN.ready = true; res(); }; tx.onerror = function () { res(); };
      });
    }, function () { OWN.mem = {}; OWN.ready = true; return Promise.resolve(); }).then(function () {
      V.own = null; saveV();
    });
  }
  function ownVerse(bid, ch, v) {
    var arr = OWN.mem[bid + ':' + ch];
    return (arr && arr[v - 1]) ? arr[v - 1] : '';
  }
  function ownParseJson(o) {
    var out = {}, name = '', n = 0;
    function put(bk, ch, v, t) { var b = byBook[bk]; if (!b || !(ch >= 1 && ch <= b.ch)) return; var k = bk + ':' + ch; (out[k] = out[k] || [])[v - 1] = String(t || '').trim(); n++; }
    function resolveBook(s) {
      var q = norm(String(s || '').replace(/[0-9]/g, ''));
      var al = bookAliases(), best = null;
      Object.keys(al).forEach(function (k) { if (norm(k) === q && (!best || k.length > best.len)) best = { id: al[k], len: k.length }; });
      if (best) return best.id;
      Object.keys(byBook).forEach(function (k) { if (k === q) best = { id: k }; });
      return best ? best.id : null;
    }
    if (typeof o.name === 'string') name = o.name;
    if (Array.isArray(o)) {
      o.forEach(function (it) { if (it && it.b && it.ch && it.v) put(it.b, +it.ch, +it.v, it.t || it.text || ''); });
      return { name: name, map: out, n: n };
    }
    /* {"창세기 1:1": "본문"} / {"gen:1:1": "..."} */
    var keys = Object.keys(o).filter(function (k) { return typeof o[k] === 'string'; });
    if (keys.length) {
      keys.forEach(function (k) {
        var m = String(k).replace(/[\[\]()]/g, '').match(/^\s*(.+?)\s*(\d+)\s*[:：]\s*(\d+)\s*$/);
        if (!m) return;
        var bk = resolveBook(m[1]);
        if (bk) put(bk, +m[2], +m[3], o[k]);
      });
      if (n) return { name: name, map: out, n: n };
    }
    /* {"books": {"gen": {"ch": [[...]]}}} 또는 {"gen": [[...]]} */
    var books = o.books || o;
    Object.keys(books).forEach(function (bk) {
      var b = byBook[bk] || byBook[resolveBook(bk)];
      if (!b) return;
      var chs = books[bk] && (books[bk].ch || books[bk]);
      if (!Array.isArray(chs)) return;
      chs.forEach(function (arr, ci) {
        if (!Array.isArray(arr)) return;
        arr.forEach(function (t, vi) { if (typeof t === 'string') put(b.id, ci + 1, vi + 1, t); });
      });
    });
    return { name: name || (typeof o.version === 'string' ? o.version : ''), map: out, n: n };
  }
  function ownParseTxt(txt) {
    var out = {}, n = 0, curBook = null, curCh = 0, name = '';
    var al = bookAliases();
    function findBook(s) {
      var q = norm(s); if (!q) return null;
      var best = null;
      Object.keys(al).forEach(function (k) { if (norm(k) === q && (!best || k.length > best.len)) best = { id: al[k], len: k.length }; });
      if (!best) Object.keys(al).forEach(function (k) { if (q.indexOf(norm(k)) === 0 && (!best || k.length > best.len)) best = { id: al[k], len: k.length }; });
      return best ? best.id : null;
    }
    function put(bk, ch, v, t) { var b = byBook[bk]; if (!b || !(ch >= 1 && ch <= b.ch)) return; var k = bk + ':' + ch; (out[k] = out[k] || [])[v - 1] = String(t || '').trim(); n++; }
    String(txt).replace(/^\uFEFF/, '').split(/\r?\n/).forEach(function (line) {
      var s = line.trim();
      if (!s) return;
      if (/^#\s*/.test(s)) { if (!name) name = s.replace(/^#\s*/, '').slice(0, 40); return; }
      /* (1) 창세기 1:1 본문  /  창 1:1 본문  /  Genesis 1:1 본문 */
      var m = s.match(/^\[?([가-힣A-Za-z0-9 ]{1,14})\]?\s*(\d+)\s*[:：]\s*(\d+)\s*[.\-–]?\s*(.+)$/);
      if (m) {
        var bk = findBook(m[1].replace(/\d+$/, '')) || (byBook[m[1]] ? m[1] : null);
        if (bk) { put(bk, +m[2], +m[3], m[4]); curBook = bk; curCh = +m[2]; return; }
      }
      /* (2) 창세기 1장  /  Chapter 1  */
      var m2 = s.match(/^\[?([가-힣A-Za-z0-9 ]{1,14})\]?\s*(\d+)\s*장[.:]?$/);
      if (m2) { var b2 = findBook(m2[1]); if (b2) { curBook = b2; curCh = +m2[2]; return; } }
      var m3 = s.match(/^(?:chapter|ch\.?)\s*(\d+)/i);
      if (m3 && curBook) { curCh = +m3[1]; return; }
      /* (3) 1:1 본문 (장 제목 아래) */
      var m4 = s.match(/^(\d+)\s*[:：]\s*(\d+)\s*[.\-–]?\s*(.+)$/);
      if (m4 && curBook) { put(curBook, +m4[1], +m4[2], m4[3]); return; }
      /* (4) 1 본문 (절 번호만) */
      var m5 = s.match(/^(\d+)\s*[.)]?\s+(.+)$/);
      if (m5 && curBook && curCh) { put(curBook, curCh, +m5[1], m5[2]); return; }
    });
    return { name: name, map: out, n: n };
  }
  function ownImportFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var txt = String(reader.result || '');
      var res;
      try {
        if (/\.json$/i.test(file.name) || /^\s*[\{\[]/.test(txt)) { res = ownParseJson(JSON.parse(txt)); }
        else res = ownParseTxt(txt);
      } catch (e) { toast('파일을 읽을 수 없습니다 — 형식을 확인해 주세요'); return; }
      if (!res || !res.n) { toast('절을 찾지 못했어요 — “창세기 1:1 본문” 형식이나 JSON을 넣어 주세요'); return; }
      var clean = {};
      Object.keys(res.map).forEach(function (k) { clean[k] = res.map[k]; });
      ownPutMany(clean).then(function () {
        V.own = { name: res.name || file.name.replace(/\.[a-z]+$/i, ''), at: new Date().toISOString(), n: res.n, chapters: Object.keys(clean).length };
        saveV();
        toast('내 역본 불러오기 완료 · ' + res.n.toLocaleString() + '절');
        if (SHEET_OPEN) openParSheet();
        v12ChapterRendered(byBook[(parseRoute().parts[1] || 'gen')] || byBook.gen, parseInt(parseRoute().parts[2], 10) || 1, 0);
      }, function () { toast('저장하지 못했습니다'); });
    };
    reader.readAsText(file);
  }

  function openParSheet() {
    var cur = V.par || 'off';
    function opt(id, t, d) {
      return '<button class="paropt' + (cur === id ? ' on' : '') + '" data-act="v12parset" data-v="' + id + '"><b>' + t + '</b><span>' + d + '</span></button>';
    }
    var ownHtml = V.own
      ? '<div class="parown"><b>' + esc(V.own.name || '내 역본') + '</b><span>' + (V.own.n || 0).toLocaleString() + '절 · ' + (V.own.chapters || 0) + '장 저장됨</span>' +
        '<button class="btn sm" data-act="v12ownclear">지우기</button></div>'
      : '<div class="parown empty">아직 불러온 역본이 없습니다.</div>';
    var body = '<div class="parsheet">' +
      '<div class="slabel">병렬 보기</div>' +
      '<div class="paropts three">' +
      opt('off', '끄기', '개역한글 본문만') +
      opt('vert', 'KJV 세로', '한글 절 아래에 KJV(영어)') +
      opt('horiz', 'KJV 가로', '한 절을 좌우 두 단으로') +
      opt('grid', 'KJV 바둑판', '두 단을 엇갈려 배치') +
      opt('px', 'PLAY X 세로', '한글 절 아래에 PLAY X(현대 한국어)') +
      opt('pxk', 'PLAY X + KJV', '개역한글 · PLAY X · KJV 3역본 세로 비교') +
      '</div>' +
      '<p class="v12note">영어 본문은 <b>킹제임스역(KJV, 1769, 공개 도메인)</b>입니다. 장·절 번호 체계가 개역한글과 같은 31,102절이며, 절 구분이 다른 4개 장은 안내를 띄웁니다. 권 단위로 지연 로딩합니다.</p>' +
      '<p class="v12note">현대 한국어 병렬은 <b>PLAY X 번역(플레이엑스) · 번역: 김무송 · CC BY 4.0</b>입니다. 요한계시록·구약 일부는 직역체로 옮겨졌으며, 절 구분이 다른 3개 장(아가 6장·고후 13장·요삼 1장)은 절 번호 순서대로 맞춰 보여 줍니다. 권 단위로 지연 로딩합니다.</p>' +
      '<div class="slabel" style="margin-top:12px">내 역본 파일 불러오기</div>' +
      ownHtml +
      '<p class="v12note">내가 가진 역본 파일을 이 기기에만 넣어 개역한글과 함께 볼 수 있습니다. 서버로 올리지 않습니다.<br>JSON: <code>{"창세기 1:1":"본문"}</code> 또는 <code>[{"b":"gen","ch":1,"v":1,"t":"본문"}]</code> · TXT: 한 줄에 <code>창세기 1:1 본문</code></p>' +
      '<div class="sacts"><button class="btn primary" data-act="v12ownpick">📁 역본 파일 고르기</button><button class="btn" data-act="sheetclose">닫기</button></div>' +
      '<input type="file" id="ownFile" accept=".json,.txt,text/plain,application/json" style="display:none">' +
      '</div>';
    openSheetRaw(sheetShell('역본 병렬 · 내 역본', '개역한글 · KJV', body));
  }

  /* ---------- A4. 형광펜 칠하기 모드 ---------- */
  function paintColorRow() {
    if (!V.paint) return '';
    return '<div class="paintrow" id="paintrow"><span class="paintlbl">🖍 칠하는 중 — 절을 누르면 차례로 칠해집니다</span>' +
      Object.keys(HL_COLORS).map(function (c) {
        return '<button class="hlsw ' + c + (V.paintColor === c ? ' on' : '') + '" data-act="v12paintcolor" data-c="' + c + '" aria-label="' + HL_COLORS[c] + '"></button>';
      }).join('') + '</div>';
  }
  function v12paintVerse(vrow) {
    var vb = vrow.closest('.vblock');
    if (!vb) return;
    var r2 = parseRoute();
    var bk = byBook[r2.parts[1]], ch = parseInt(r2.parts[2], 10) || 1;
    var n = parseInt(vb.getAttribute('data-v'), 10) || 1;
    if (!bk) return;
    var ref = 'bv:' + bk.id + ':' + ch + ':' + n;
    var prev = hlOf(ref), c = V.paintColor || 'y';
    var rec = setHl(ref, (prev && prev.c === c) ? '' : c, verseTextOf(bk, ch, n));
    paintHl(ref, rec ? rec.c : '');
    vb.classList.toggle('hasbm', isBm(ref));
    vb.classList.toggle('painted', !!rec);
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { } }
  }

  /* ---------- 읽기 화면 도구 (v12) ---------- */
  /* 장 본문이 그려진 직후 — 병렬 본문 주입 · 낭독 위치 표시 · 펜슬 캔버스 */
  function v12ChapterRendered(b, ch, fv) {
    if (!b) return;
    if (TT.b !== b.id || TT.ch !== ch) { /* 다른 장으로 이동 */ }
    var body = document.getElementById('chapbody');
    if (body && V.quiet && !body.querySelector('.qtitle')) {
      var qh = document.createElement('div');
      qh.className = 'qtitle';
      qh.innerHTML = '<b>' + esc(b.name) + ' ' + ch + '장</b><span>개역한글판' + (V.par && V.par !== 'off' ? ((V.par === 'px' || V.par === 'pxk') ? ' · PLAY X 병렬' : ' · KJV 병렬') : '') + '</span>';
      body.insertBefore(qh, body.firstChild);
    }
    if (body) body.className = 'reader' + (V.par === 'px' || V.par === 'pxk' ? ' par-vert' : (V.par && V.par !== 'off' ? ' par-' + V.par : ''));
    /* 병렬 */
    if ((V.par === 'vert' || V.par === 'horiz' || V.par === 'grid') && body) {
      Array.prototype.forEach.call(body.querySelectorAll('.kjvline,.ownline,.parnote'), function (el) { el.remove(); });
      var apply = function () {
        var vsN = (BB.done[b.id] && BB.done[b.id].ch && BB.done[b.id].ch[ch - 1] || []).length;
        var kd = KJV.done[b.id];
        var kn = (kd && kd.ch && kd.ch[ch - 1]) ? kd.ch[ch - 1].length : 0;
        if (kn && vsN && kn !== vsN) {
          var note = document.createElement('div'); note.className = 'parnote';
          note.textContent = '이 장은 개역한글(' + vsN + '절)과 KJV(' + kn + '절)의 절 구분이 달라 절 번호 순서대로 맞춰 보여 줍니다.';
          var art = document.getElementById('chapbody'); if (art) art.insertBefore(note, art.querySelector('.vblock'));
        }
        Array.prototype.forEach.call(body.querySelectorAll('.vblock[data-v]'), function (vb) {
          var n = parseInt(vb.getAttribute('data-v'), 10) || 1;
          var kt = kjvVerse(b.id, ch, n), ot = ownVerse(b.id, ch, n);
          var row = vb.querySelector('.vrow');
          if (kt) {
            var d = document.createElement('div'); d.className = 'kjvline'; d.innerHTML = '<span class="kjvtag">KJV</span>' + esc(kt);
            if (row && row.nextSibling) vb.insertBefore(d, row.nextSibling); else vb.appendChild(d);
          }
          if (ot) {
            var d2 = document.createElement('div'); d2.className = 'ownline'; d2.innerHTML = '<span class="kjvtag">' + esc((V.own && V.own.name) || '내 역본') + '</span>' + esc(ot);
            if (row && row.nextSibling) vb.insertBefore(d2, row.nextSibling); else vb.appendChild(d2);
          }
        });
      };
      var tasks = [loadKjv(b).catch(function () { })];
      if (V.own) tasks.push(ownGetAll().catch(function () { }));
      Promise.all(tasks).then(function () { if (parseRoute().parts[1] === b.id && (parseInt(parseRoute().parts[2], 10) || 1) === ch) apply(); });
    }
    if (body) {
      Array.prototype.forEach.call(body.querySelectorAll('.vblock.tts-on'), function (el) { el.classList.remove('tts-on'); });
      if (TT.b === b.id && TT.ch === ch) ttsPaint();
    }
    var vh = document.getElementById('view');
    if (V.quiet && vh && !vh.querySelector('#qbar')) {
      vh.insertAdjacentHTML('afterbegin', quietBarHtml());
    }
    ttsChrome();
    v13ChapterRendered(b, ch);
  }

  /* 조용한 읽기 중 떠 있는 나가기 막대 */
  function quietBarHtml() {
    if (!V.quiet) return '';
    return '<div class="qbar" id="qbar"><button class="rbtn" data-act="v12quiet" data-v="0">↩ 조용히 끄기</button>' +
      '<button class="rbtn" data-act="v12tts-quick">🔊 듣기</button>' +
      '<button class="rbtn" data-act="rdpref">Aa 설정</button></div>';
  }
  function v12IsChapterRoute() {
    var r2 = parseRoute();
    return r2.parts[0] === 'bible' && r2.parts[1] && byBook[r2.parts[1]] && r2.parts[2];
  }
  function v12CurChapter() {
    var r2 = parseRoute();
    if (r2.parts[0] !== 'bible' || !byBook[r2.parts[1]] || !r2.parts[2]) return null;
    return { b: byBook[r2.parts[1]], ch: Math.min(byBook[r2.parts[1]].ch, Math.max(1, parseInt(r2.parts[2], 10) || 1)) };
  }

  /* ---------- v12 동작 처리 (별도 클릭 수신기 — 기존 디스패처를 건드리지 않는다) ---------- */
  document.addEventListener('click', function (e) {
    var act = e.target.closest('[data-act]');
    if (!act) return;
    var a = act.getAttribute('data-act');
    if (!a || a.indexOf('v12') !== 0) return;
    if (a === 'v12quiet') {
      V.quiet = act.getAttribute('data-v') === '1' ? true : (act.getAttribute('data-v') === '0' ? false : !V.quiet);
      saveV(); applyPref();
      render({ keepScroll: true });
      toast(V.quiet ? '조용한 읽기 — 본문만 보입니다' : '기본 읽기 화면으로 돌아왔어요');
      return;
    }
    if (a === 'v12par') { openParSheet(); return; }
    if (a === 'v12parset') {
      V.par = act.getAttribute('data-v') || 'off'; saveV();
      closeSheet(true);
      render({ keepScroll: true });
      toast(V.par === 'off' ? '병렬 보기를 껐어요' : '병렬 보기 · ' + ({ vert: 'KJV 세로', horiz: 'KJV 가로', grid: 'KJV 바둑판', px: 'PLAY X 세로', pxk: 'PLAY X + KJV' }[V.par] || ''));
      return;
    }
    if (a === 'v12ownpick') { var of = document.getElementById('ownFile'); if (of) of.click(); return; }
    if (a === 'v12ownclear') {
      ownClear().then(function () { toast('내 역본을 지웠어요'); if (SHEET_OPEN) openParSheet(); var cc = v12CurChapter(); if (cc) v12ChapterRendered(cc.b, cc.ch, 0); });
      return;
    }
    if (a === 'v12paint') {
      V.paint = !V.paint; saveV();
      render({ keepScroll: true });
      toast(V.paint ? '칠하기 모드 — 절을 누르면 차례로 칠해집니다' : '칠하기 모드를 껐어요');
      return;
    }
    if (a === 'v12paintcolor') {
      V.paintColor = act.getAttribute('data-c') || 'y'; saveV();
      var pr = document.getElementById('paintrow');
      if (pr) Array.prototype.forEach.call(pr.querySelectorAll('.hlsw'), function (el) { el.classList.toggle('on', el.getAttribute('data-c') === V.paintColor); });
      return;
    }
    if (a === 'v12tts-quick') { var qc = v12CurChapter(); if (qc) ttsPlay(qc.b, qc.ch, 1); return; }
    if (a === 'v12tts-play') {
      var tb = byBook[act.getAttribute('data-b')], tch = parseInt(act.getAttribute('data-ch'), 10) || 1;
      if (!tb) return;
      if (TT.playing) { ttsPause(); return; }
      if (TTS_OK && window.speechSynthesis && window.speechSynthesis.paused && TT.b === tb.id && TT.ch === tch) {
        try { window.speechSynthesis.resume(); } catch (err) { }
        TT.playing = true; ttsChrome(); return;
      }
      if (TT.b !== tb.id || TT.ch !== tch) {
        var pos = (V.ttsPos && V.ttsPos.b === tb.id && V.ttsPos.ch === tch) ? V.ttsPos.v : 1;
        ttsPlay(tb, tch, pos || 1);
      } else {
        ttsPlay(tb, tch, (TT.playing || TT.v > 1) ? TT.v : ((V.ttsPos && V.ttsPos.b === tb.id && V.ttsPos.ch === tch) ? V.ttsPos.v : 1));
      }
      return;
    }
    if (a === 'v12tts-step') { ttsJump(parseInt(act.getAttribute('data-d'), 10) || 1); return; }
    if (a === 'v12tts-loop') {
      if (TT.loopFrom) { TT.loopFrom = 0; toast('구간 반복을 껐어요'); }
      else { TT.loopFrom = TT.v || 1; toast(TT.loopFrom + '절부터 장 끝까지 반복합니다'); }
      ttsChrome();
      return;
    }
    if (a === 'v12tts-stop') { ttsStop(false); toast('낭독을 멈췄어요'); return; }
    if (a === 'v12tts-rate') {
      ttsSetRate(parseFloat(act.getAttribute('data-r')) || 1);
      if (TT.playing) ttsSpeakCur(); else ttsChrome();
      toast('낭독 속도 ' + V.ttsRate + '배');
      return;
    }
    if (a === 'v12tts-go') {
      /* 절 시트에서 "이 절부터 듣기" */
      var gb = byBook[act.getAttribute('data-b')], gch = parseInt(act.getAttribute('data-ch'), 10) || 1, gv = parseInt(act.getAttribute('data-v'), 10) || 1;
      if (gb) { TT.b = gb.id; TT.ch = gch; TT.v = gv; TT.loopFrom = 0; TT.playing = false; ttsPlay(gb, gch, gv); toast(gv + '절부터 낭독을 시작합니다'); }
      return;
    }
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'ownFile') {
      var f = e.target.files && e.target.files[0];
      if (f) ownImportFile(f);
      e.target.value = '';
    }
  });

  /* ======================================================================
     v12.1 — 스터디 성경 · B단계: 스트롱 사전·인터리널 · 성경 사전 · 배경 자료 확장 · 통독 플랜 확장
     ====================================================================== */

  /* ---------- 원어 109단어 ↔ 스트롱 번호 연결 (기존 원어 사전과 스트롱 사전을 잇는다) ---------- */
  var WORD_STRONG = {
    hesed: 'H2617', shalom: 'H7965', emunah: 'H530', qavah: 'H6960', yirah: 'H3374', hokmah: 'H2451',
    ruach: 'H7307', berith: 'H1285', nephesh: 'H5315', teshuvah: 'H8666', agape: 'G26', charis: 'G5485',
    pistis: 'G4102', elpis: 'G1680', metanoia: 'G3341', kairos: 'G2540', dikaiosyne: 'G1343', ekklesia: 'G1577',
    doulos: 'G1401', euangelion: 'G2098', makarios: 'G3107', hypomone: 'G5281', epithymia: 'G1939',
    egkrateia: 'G1466', huiothesia: 'G5206', mamona: 'G3126', kadosh: 'H6918', ava: 'G5', yada: 'H3045',
    bara: 'H1254', tsedeq: 'H6664', mishpat: 'H4941', torah: 'H8451', anav: 'H6035', nachalah: 'H5159',
    kippur: 'H3725', shema: 'H8085', marah: 'H4784', yeshuah: 'H3444', dabar: 'H1697', emet: 'H571',
    kabod: 'H3519', logos: 'G3056', koinonia: 'G2842', soteria: 'G4991', charisma: 'G5486', dioko: 'G1377',
    eirene: 'G1515', martys: 'G3144', parakletos: 'G3875', anastasis: 'G386', zoe: 'G2222', pneuma: 'G4151',
    kerygma: 'G2782', mysterion: 'G3466', tapeinophrosyne: 'G5012', makrothymia: 'G3115', tselem: 'H6754',
    dam: 'H1818', mizbeach: 'H4196', kohen: 'H3548', avodah: 'H5656', ebed: 'H5650', goel: 'H1350',
    nabi: 'H5030', mashiach: 'H4899', racham: 'H7355', tehillah: 'H8416', selah: 'H5542', shem: 'H8034',
    olam: 'H5769', shofar: 'H7782', bechor: 'H1060', qahal: 'H6951', tsaddiq: 'H6662', basileia: 'G932',
    parousia: 'G3952', aletheia: 'G225', phos: 'G5457', meno: 'G3306', pleroma: 'G4138', soma: 'G4983',
    dynamis: 'G1411', eusebeia: 'G2150', episkopos: 'G1985', nomos: 'G3551', hilasterion: 'G2435',
    kardia: 'G2588', sarx: 'G4561', psyche: 'G5590', hamartia: 'G266', aphesis: 'G859', krisis: 'G2920',
    hagios: 'G40', doxa: 'G1391', sozo: 'G4982', dikaios: 'G1342', amen: 'G281', prophetes: 'G4396',
    apostolos: 'G652', presbyteros: 'G4245', diakonos: 'G1249', aion: 'G165', skotia: 'G4653', anothen: 'G509',
    lev: 'H3820', ktisis: 'G2937', mesites: 'G3316'
  };
  var STRONG_WORD = {};
  Object.keys(WORD_STRONG).forEach(function (k) { STRONG_WORD[WORD_STRONG[k]] = k; });

  /* ---------- 스트롱 사전 로더 (번호 1000단위 청크 · 지연 로딩) ---------- */
  var STR = { chunk: {}, done: {}, all: null, allP: null };
  var STR_FILES = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
  function strongNum(n) { return String(n == null ? '' : n).toUpperCase().replace(/[^HG0-9]/g, ''); }
  function strongChunkFile(k) {
    k = strongNum(k);
    var num = parseInt(k.slice(1), 10) || 0;
    var c = Math.floor((num - 1) / 1000) + 1;
    if (c < 1) c = 1;
    return k.charAt(0).toLowerCase() + c;
  }
  function strongLoadFile(f) {
    if (STR.done[f]) return Promise.resolve(STR.done[f]);
    if (STR.chunk[f]) return STR.chunk[f];
    var p = fetch('./data/strongs/' + f + '.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) { STR.done[f] = d; return d; }, function (e) { delete STR.chunk[f]; throw e; });
    STR.chunk[f] = p;
    return p;
  }
  function strongLoad(num) { return strongLoadFile(strongChunkFile(num)); }
  function strongEntry(num) {
    var k = strongNum(num), f = strongChunkFile(k), d = STR.done[f];
    if (!d) return null;
    var e = d[String(parseInt(k.slice(1), 10))];
    if (!e) return null;
    return { num: k, lemma: e[0] || '', xlit: e[1] || '', pron: e[2] || '', desc: e[3] || '' };
  }
  function strongLoadAll() {
    if (STR.all) return Promise.resolve(STR.all);
    if (STR.allP) return STR.allP;
    STR.allP = Promise.all(STR_FILES.map(strongLoadFile)).then(function (chunks) {
      var list = [];
      STR_FILES.forEach(function (f, i) {
        var d = chunks[i], pre = f.charAt(0).toUpperCase();
        Object.keys(d).forEach(function (k) {
          var e = d[k];
          list.push({ num: pre + k, lemma: e[0] || '', xlit: e[1] || '', pron: e[2] || '', desc: e[3] || '', n: parseInt(k, 10) });
        });
      });
      list.sort(function (a, b) { return (a.num.charAt(0) === b.num.charAt(0) ? a.n - b.n : (a.num.charAt(0) === 'H' ? -1 : 1)); });
      STR.all = list;
      return list;
    }, function (e) { STR.allP = null; throw e; });
    return STR.allP;
  }
  function strongDetailHtml(num) {
    var k = strongNum(num);
    var e = strongEntry(k);
    if (!e) return '<div class="empty">‘' + esc(k) + '’ 항목을 찾지 못했습니다. 번호는 H1~H8674(히브리어), G1~G5624(헬라어) 범위입니다.</div>';
    var wid = STRONG_WORD[k], w = wid ? byId.word[wid] : null;
    var lang = k.charAt(0) === 'H' ? '히브리어' : '헬라어';
    return '<div class="strhead">' +
      '<div class="strnum">' + esc(k) + ' · ' + lang + '</div>' +
      '<div class="strlemma serif">' + esc(e.lemma) + '</div>' +
      '<div class="strxl">' + esc(e.xlit) + (e.pron ? ' · [ ' + esc(e.pron) + ' ]' : '') + '</div>' +
      '</div>' +
      v13StrongKoHtml(k, e) +
      '<div class="sec-h">정의 (Strong\'s 원문 · 영어)</div>' +
      '<p class="block strdesc">' + esc(e.desc) + '</p>' +
      '<div class="v12note">정의는 <b>Strong\'s Exhaustive Concordance</b>(1890/1894, 공개 도메인)의 <b>영어 원문</b>입니다. 이 데이터에는 한국어 글로스가 없어 영어 정의를 그대로 보여 줍니다.</div>' +
      (w ? '<div class="strlink"><div class="slabel">한국어 해설이 있는 우리 원어 사전</div>' +
        '<button class="rchip" data-go="#/word/' + w.id + '">' + esc(w.word) + ' ' + esc(w.gloss) + ' ›</button></div>'
        : (wid === undefined ? '' : '')) +
      '<div class="actrow"><button class="btn" data-go="#/strong">← 스트롱 사전 목록</button>' +
      (wid ? '' : '') + '</div>';
  }
  function openStrongSheet(num) {
    var body = '<div id="strongSheetBody"><div class="skel"><span class="spin"></span> 스트롱 사전을 불러오는 중…</div></div>';
    openSheetRaw(sheetShell('스트롱 ' + strongNum(num), '원어 사전 · Strong\'s (공개 도메인)', body));
    strongLoad(num).then(function () {
      var box = document.getElementById('strongSheetBody');
      if (box) box.innerHTML = strongDetailHtml(num);
    }, function () {
      var box2 = document.getElementById('strongSheetBody');
      if (box2) box2.innerHTML = '<div class="empty">사전을 불러오지 못했습니다. 연결을 확인해 주세요.</div>';
    });
  }
  /* 스트롱 사전 목록·검색 */
  var STRQ = '';
  function strongListHtml() {
    var q = String(STRQ || '').trim(), qq = q.toLowerCase().replace(/[^a-z0-9]/g, '');
    var list = STR.all || [];
    var hits = list;
    if (q) {
      hits = list.filter(function (e) {
        if ((e.num + e.lemma + e.xlit + ' ' + e.desc).toLowerCase().indexOf(q.toLowerCase().replace(/[^a-z0-9가-힣]/g, '')) >= 0) return true;
        if (qq && (e.num.toLowerCase() === 'h' + qq || e.num.toLowerCase() === 'g' + qq || e.num.toLowerCase() === qq)) return true;
        if (e.desc.toLowerCase().indexOf(q.toLowerCase()) >= 0) return true;
        if (v13KoGloss(e.num, e.lemma).indexOf(q) >= 0) return true;
        return false;
      });
    }
    var cap = 80;
    var shown = hits.slice(0, cap);
    var html = '<div class="chipinfo">대상 ' + list.length.toLocaleString() + '개' + (q ? ' · 찾음 ' + hits.length.toLocaleString() + '개' : '') + '</div>';
    if (!shown.length) return html + '<div class="empty">‘' + esc(q) + '’에 해당하는 스트롱 항목이 없습니다. 번호(예: H2617, G26)나 영어 단어로 찾아보세요.</div>';
    html += '<div class="list">' + shown.map(function (e) {
      var h = e.desc.length > 90 ? e.desc.slice(0, 90) + '…' : e.desc;
      return '<button class="item" data-go="#/strong/' + e.num + '">' +
        '<span class="e strn">' + esc(e.num) + '</span>' +
        '<span class="b"><span class="t"><span class="serif">' + esc(e.lemma) + '</span> · ' + esc(e.xlit) + '</span>' +
        '<span class="s">' + esc(h) + '</span></span></button>';
    }).join('') + '</div>';
    if (hits.length > shown.length) html += '<div class="chipinfo">상위 ' + cap + '개만 표시 — 검색어를 더 좁혀 주세요.</div>';
    return html;
  }
  function v12StrongList() {
    if (!BC.strongsKo) v13EnsureKo().then(function () { if (parseRoute().parts[0] === 'strong') render({ keepScroll: true }); }, function () { });
    if (!STR.all) {
      strongLoadAll().then(function () { render({ keepScroll: true }); }, function () { });
      return headBlock({ back: '#/word', kicker: '원어 · 스트롱 사전', title: '스트롱 사전', sub: '히브리어·헬라어 14,298 항목 (Strong\'s 1890/1894, 공개 도메인)' }) +
        '<div class="skel"><span class="spin"></span> 스트롱 사전을 불러오는 중… (처음 한 번만 · 2.3MB)</div>';
    }
    return headBlock({ back: '#/word', kicker: '원어 · 스트롱 사전', title: '스트롱 사전', sub: '히브리어·헬라어 14,298 항목 · 정의는 영어 원문(Strong\'s, 공개 도메인)' }) +
      '<div class="search"><span class="ic">🔍</span><input id="strq" type="search" inputmode="search" autocomplete="off" placeholder="번호·영어·한국어 뜻 검색 (예: H2617, grace, 은혜)" value="' + esc(STRQ) + '"></div>' +
      '<div id="strlist">' + strongListHtml() + '</div>';
  }
  function v12StrongView(num) {
    var k = strongNum(num);
    if (!strongEntry(k)) {
      strongLoad(k).then(function () { render({ keepScroll: true }); }, function () { });
      return headBlock({ back: '#/strong', kicker: '원어 · 스트롱 사전', title: '스트롱 ' + k }) +
        '<div class="skel"><span class="spin"></span> 항목을 불러오는 중…</div>';
    }
    return headBlock({ back: '#/strong', kicker: '원어 · 스트롱 사전', title: '스트롱 ' + k, sub: k.charAt(0) === 'H' ? '히브리어/아람어' : '헬라어' }) +
      strongDetailHtml(k);
  }

  /* ---------- 절 시트의 원어 인터리널 (KJV Strong's 태깅) ---------- */
  function kjvTokens(t) {
    var out = [], s = String(t || ''), i = 0, n = s.length, cur = null;
    while (i < n) {
      if (s.charAt(i) === '{') {
        var j = s.indexOf('}', i);
        if (j < 0) break;
        var num = s.slice(i + 1, j);
        if (cur && /^[HG]\d+$/.test(num)) cur.n.push(num);
        i = j + 1; continue;
      }
      var k = s.indexOf('{', i); if (k < 0) k = n;
      var seg = s.slice(i, k), parts = seg.split(/(\s+)/);
      for (var p = 0; p < parts.length; p++) {
        if (!parts[p]) continue;
        if (/^\s+$/.test(parts[p])) { out.push({ sp: 1 }); cur = null; }
        else { cur = { w: parts[p], n: [] }; out.push(cur); }
      }
      i = k;
    }
    return out;
  }
  function interlinearHtml(toks) {
    return toks.map(function (tk) {
      if (tk.sp) return ' ';
      if (!tk.n.length) return '<span class="ilw">' + esc(tk.w) + '</span>';
      return '<span class="ilw has">' + esc(tk.w) + '<sup class="ilbs">' + tk.n.map(function (x) {
        return '<button class="ilb" data-act="v12strong" data-n="' + x + '">' + x + '</button>';
      }).join('') + '</sup></span>';
    }).join('');
  }
  function v12Interlinear(b, ch, v) {
    var host = document.getElementById('v12il');
    if (!host) return;
    function draw() {
      var h2 = document.getElementById('v12il');
      if (!h2) return;
      var raw = kjvRaw(b.id, ch, v);
      if (!raw) { h2.innerHTML = ''; return; }
      h2.innerHTML = '<div class="slabel">원어 인터리널 · KJV Strong\'s</div>' +
        '<div class="ilv">' + interlinearHtml(kjvTokens(raw)) + '</div>' +
        '<div class="v12note">영어 단어 옆 번호(H=히브리어 · G=헬라어)를 누르면 <b>스트롱 사전</b> 정의가 열립니다. 정의는 Strong\'s(1890/1894, 공개 도메인) 영어 원문이며, 한국어 해설이 있는 단어는 우리 원어 사전으로 이어집니다.</div>';
    }
    if (KJV.done[b.id]) { draw(); return; }
    host.innerHTML = '<div class="slabel">원어 인터리널 · KJV Strong\'s</div><div class="skel"><span class="spin"></span> KJV 원어 태깅을 불러오는 중…</div>';
    loadKjv(b).then(draw, function () {
      var h2 = document.getElementById('v12il');
      if (h2) h2.innerHTML = '<div class="v12note">KJV 원어 태깅을 불러오지 못했습니다.</div>';
    });
  }
  function v12WordStrongLink(w) {
    var num = WORD_STRONG[w.id];
    if (!num) return '';
    return '<div class="strlink"><div class="slabel">스트롱 사전 연결</div>' +
      '<button class="rchip" data-go="#/strong/' + num + '">Strong\'s ' + num + ' 정의 보기 ›</button></div>';
  }

  /* ---------- 성경 사전 (이스턴 1897 · 스미스 1863, 공개 도메인) ---------- */
  var DICT = { idx: null, idxP: null, letter: {}, letterP: {} };
  var DICTQ = '';
  function loadDictIdx() {
    if (DICT.idx) return Promise.resolve(DICT.idx);
    if (DICT.idxP) return DICT.idxP;
    DICT.idxP = fetch('./data/dict/idx.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) { DICT.idx = d; return d; }, function (e) { DICT.idxP = null; throw e; });
    return DICT.idxP;
  }
  function dictLetterFile(L) { return L === '#' ? 'z_other' : L.toLowerCase(); }
  function loadDictLetter(L) {
    if (DICT.letter[L]) return Promise.resolve(DICT.letter[L]);
    if (DICT.letterP[L]) return DICT.letterP[L];
    DICT.letterP[L] = fetch('./data/dict/' + dictLetterFile(L) + '.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) { DICT.letter[L] = d; return d; }, function (e) { DICT.letterP[L] = null; throw e; });
    return DICT.letterP[L];
  }
  function dictListHtml() {
    var idx = DICT.idx || [], q = String(DICTQ || '').trim().toLowerCase();
    var L = V.dictL || 'A';
    var hits;
    if (q) hits = idx.filter(function (e) { return String(e[0]).toLowerCase().indexOf(q) >= 0; }).slice(0, 80);
    else hits = idx.filter(function (e) { return e[1] === L; });
    var head = q ? '‘' + esc(DICTQ) + '’ 검색 결과 ' + hits.length + '개' : L + ' — ' + hits.length + '항목';
    if (!hits.length) return '<div class="chipinfo">' + head + '</div><div class="empty">' + (q ? '영어 표제어로 찾아보세요 (예: Aaron, Grace, Jerusalem).' : '항목이 없습니다.') + '</div>';
    return '<div class="chipinfo">' + head + '</div><div class="list">' + hits.map(function (e) {
      var src = e[2] === 3 ? '이스턴 · 스미스' : (e[2] === 1 ? '이스턴' : '스미스');
      return '<button class="item" data-go="#/dict/' + encodeURIComponent(e[0]) + '">' +
        '<span class="e dce">' + esc(e[1]) + '</span>' +
        '<span class="b"><span class="t">' + esc(e[0]) + '</span><span class="s">' + esc(e[3] || '') + '</span>' +
        '<span class="m">' + src + '</span></span></button>';
    }).join('') + '</div>';
  }
  function v12DictList() {
    if (!DICT.idx) {
      loadDictIdx().then(function () { render({ keepScroll: true }); }, function () { });
      return headBlock({ back: '#/bg', kicker: '배경 · 성경 사전', title: '성경 사전', sub: '이스턴(1897) · 스미스(1863) · 공개 도메인 · 5,835 표제어' }) +
        '<div class="skel"><span class="spin"></span> 사전 색인을 불러오는 중…</div>';
    }
    var L = V.dictL || 'A';
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    var counts = {};
    DICT.idx.forEach(function (e) { counts[e[1]] = (counts[e[1]] || 0) + 1; });
    return headBlock({ back: '#/bg', kicker: '배경 · 성경 사전', title: '성경 사전', sub: '이스턴(1897) · 스미스(1863) · 공개 도메인 · 5,835 표제어' }) +
      '<div class="v12note">19세기 개신교 성경사전 두 권(이스턴 1897, 스미스 1863)을 합쳐 표제어를 찾습니다. 정의는 <b>영어 원문</b>입니다.</div>' +
      '<div class="search"><span class="ic">🔍</span><input id="dictq" type="search" inputmode="search" autocomplete="off" placeholder="영어 표제어 검색 (예: Aaron, Grace, Jerusalem)" value="' + esc(DICTQ) + '"></div>' +
      '<div class="chips dictletters">' + letters.map(function (x) {
        return '<button class="chip' + (!DICTQ && L === x ? ' on' : '') + '" data-act="v12dictL" data-l="' + x + '">' + x + (counts[x] ? '' : '') + '</button>';
      }).join('') + '</div>' +
      '<div id="dictlist">' + dictListHtml() + '</div>';
  }
  function v12DictView(name) {
    var key = String(name || ''), idx = DICT.idx || [];
    var hit = null;
    for (var i = 0; i < idx.length; i++) { if (String(idx[i][0]).toLowerCase() === key.toLowerCase()) { hit = idx[i]; break; } }
    var L = hit ? hit[1] : (key.charAt(0).toUpperCase().match(/[A-Z]/) ? key.charAt(0).toUpperCase() : '#');
    if (!DICT.idx) { loadDictIdx().then(function () { render({ keepScroll: true }); }, function () { }); }
    if (!DICT.letter[L]) {
      loadDictLetter(L).then(function () { render({ keepScroll: true }); }, function () { });
      if (!DICT.letterP[L]) { }
      if (!DICT.idx || !DICT.letter[L]) return headBlock({ back: '#/dict', kicker: '배경 · 성경 사전', title: key }) + '<div class="skel"><span class="spin"></span> 항목을 불러오는 중…</div>';
    }
    var map = DICT.letter[L] || {};
    var nm = hit ? hit[0] : null;
    if (!nm) { for (var k in map) { if (k.toLowerCase() === key.toLowerCase()) { nm = k; break; } } }
    if (!nm || !map[nm]) return headBlock({ back: '#/dict', kicker: '배경 · 성경 사전', title: key }) + '<div class="empty">‘' + esc(key) + '’ 표제어를 찾지 못했습니다.</div>';
    var e = map[nm][0] || '', sm = map[nm][1] || '';
    var html = headBlock({ back: '#/dict', kicker: '배경 · 성경 사전 · ' + L, title: '📚 ' + nm, sub: (e ? '이스턴(D. B. Jackson 편, 1897)' : '') + (e && sm ? ' · ' : '') + (sm ? '스미스(1863)' : '') + ' · 영어 원문' });
    html += '<p class="v12note">아래 정의는 공개 도메인 영어 사전(CCEL 전자문)을 그대로 옮긴 것입니다. 19세기 성경사전의 관점이 담겨 있으므로, 해석이 갈리는 곳은 본문과 정통 주석으로 확인하세요.</p>';
    if (e) html += '<div class="dictsec"><div class="sec-h">이스턴 성경사전 (1897)</div><p class="block dictbody">' + esc(e) + '</p></div>';
    if (sm) html += '<div class="dictsec"><div class="sec-h">스미스 성경사전 (1863)</div><p class="block dictbody">' + esc(sm) + '</p></div>';
    html += '<div class="actrow"><button class="btn" data-go="#/dict">← 사전 목록</button></div>';
    return html;
  }

  /* ---------- 배경 자료 확장 — 연대기 · 절기표 · 족보 · 중간기 ---------- */
  function v12Ensure(g) {
    if (LAZY_AT[g]) return Promise.resolve();
    needGroup(g).then(function () { render({ keepScroll: true }); }, function () { });
    return null;
  }
  function v12BgLinksHtml() {
    var cards = [
      ['chrono', '⏳', '연대기 타임라인', '창조부터 사도 시대까지 58개 사건'],
      ['feast', '🕎', '절기표', '레위기 절기와 신약의 성취'],
      ['genealogy', '🌳', '예수님 족보', '마태·누가의 두 족보'],
      ['intertest', '📜', '중간기 400년', '말라기에서 세례 요한까지']
    ];
    return '<h2 class="sec">배경 자료 심화</h2><div class="bgxgrid">' + cards.map(function (c) {
      return '<button class="bgx" data-go="#/' + c[0] + '"><span class="e">' + c[1] + '</span><b>' + c[2] + '</b><span class="s">' + c[3] + '</span></button>';
    }).join('') + '</div>' +
      '<h2 class="sec">성경 지리 · 지도</h2><div class="bgxgrid"><button class="bgx" data-go="#/atlas"><span class="e">🗺</span><b>성경지도 아틀라스</b><span class="s">지명 91곳 · 여정 7개 따라가기 · 사전 연동</span></button>' +
      '<button class="bgx" data-go="#/mindmap"><span class="e">🧠</span><b>마인드맵</b><span class="s">주제 정리 · 템플릿 3개 · PNG 내보내기</span></button></div>';
  }
  function v12BgNav(cur) {
    var tabs = [['chrono', '⏳ 연대기'], ['feast', '🕎 절기표'], ['genealogy', '🌳 족보'], ['intertest', '📜 중간기 400년']];
    return '<div class="chips bgnav">' + tabs.map(function (t) {
      return '<button class="chip' + (cur === t[0] ? ' on' : '') + '" data-go="#/' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';
  }
  function v12BgView(kind) {
    var D = BC.v12bg;
    if (!D) {
      v12Ensure('v12bg');
      return '<div class="skel" style="padding:40px 16px;text-align:center"><span class="spin"></span> 배경 자료를 불러오는 중…</div>';
    }
    if (kind === 'chrono') {
      var eras = [], seen = {};
      D.chrono.forEach(function (x) { if (!seen[x.era]) { seen[x.era] = []; eras.push(x.era); } seen[x.era].push(x); });
      var html = headBlock({ back: '#/bg', kicker: '배경 · 연대기', title: '⏳ 성경 연대기 타임라인', sub: '창조부터 사도 시대까지 ' + D.chrono.length + '개 사건 · 각 항목에 본문 근거' }) + v12BgNav('chrono');
      html += '<div class="v12note">연대는 성경 안의 수치(왕상 6:1 등)와 전통 연대·학계 추정을 함께 적었습니다. “경”으로 표시된 해는 추정입니다.</div>';
      eras.forEach(function (er) {
        html += '<h2 class="sec">' + esc(er) + '</h2><div class="chrons">';
        seen[er].forEach(function (x) {
          html += '<div class="chron"><div class="chronh"><span class="chronw">' + esc(x.when) + '</span><b>' + esc(x.title) + '</b></div>' +
            '<p>' + esc(x.text) + '</p><div class="refbox">' + (x.refs || []).map(function (r) { return '<span>' + esc(r) + '</span>'; }).join('') + '</div></div>';
        });
        html += '</div>';
      });
      html += '<div class="src"><b>출처</b> ' + esc((D.sources || []).join(' | ')) + '</div>';
      return html;
    }
    if (kind === 'feast') {
      var h2 = headBlock({ back: '#/bg', kicker: '배경 · 절기', title: '🕎 절기표', sub: '레위기 23장의 절기와 신약의 성취 · 본문 근거' }) + v12BgNav('feast');
      h2 += '<div class="v12note">이스라엘의 절기는 하나님의 구원 사건을 기념하며, 신약은 그 절기들이 그리스도에게서 성취됨을 보여 줍니다(골 2:16-17).</div>';
      D.feast.forEach(function (f) {
        h2 += '<div class="card feastc"><div class="fhd"><b>' + esc(f.name) + '</b><span class="serif fheb">' + esc(f.heb) + '</span></div>' +
          '<div class="frow"><span>시기</span><em>' + esc(f.when) + '</em></div>' +
          '<div class="frow"><span>성경 근거</span><em>' + esc(f.ref) + '</em></div>' +
          '<div class="frow"><span>의미</span><em>' + esc(f.mean) + '</em></div>' +
          '<div class="frow nt"><span>신약에서</span><em>' + esc(f.nt) + '</em></div></div>';
      });
      h2 += '<div class="src"><b>출처</b> ' + esc((D.sources || [])[1]) + '</div>';
      return h2;
    }
    if (kind === 'genealogy') {
      var h3 = headBlock({ back: '#/bg', kicker: '배경 · 족보', title: '🌳 예수님의 두 족보', sub: '마태복음 1:1-17 · 누가복음 3:23-38 (개역한글판)' }) + v12BgNav('genealogy');
      h3 += '<div class="v12note">마태는 아브라함에서 예수까지(위로부터), 누가는 예수에서 아담까지(거꾸로) 기록합니다. 두 족보를 어떻게 조화할지는 학계에서 견해가 나뉩니다 — 전통적으로 마태는 요셉 계보, 누가는 마리아 계보로 읽습니다(해석 주의).</div>';
      h3 += '<h2 class="sec">마태복음 — 아브라함부터 그리스도까지</h2>';
      D.genMat.forEach(function (g) {
        h3 += '<div class="card genc"><div class="gensec">' + esc(g.sec) + '</div><div class="gegrid">' + g.names.map(function (n) {
          return '<span class="gei"><b>' + esc(n[0]) + '</b><i>' + esc(n[1]) + '</i></span>';
        }).join('') + '</div></div>';
      });
      h3 += '<h2 class="sec">누가복음 — 예수부터 아담, 하나님까지 <span class="cnt">' + D.genLuk.length + '이름</span></h2>';
      h3 += '<div class="card genc"><div class="gegrid luk">' + D.genLuk.map(function (n, i) {
        return '<span class="gei"><span class="genum">' + (i + 1) + '</span><b>' + esc(n[0]) + '</b><i>' + esc(n[1]) + '</i></span>';
      }).join('') + '</div><div class="v12note">개역한글 본문 그대로. 36-37절에 “가이난”이 두 번(셈의 아들, 아박삿의 아들) 나오는데 이는 70인역 계열 계보의 특징으로 창세기 10-11장 족보와의 차이가 주석에서 논의됩니다.</div></div>';
      h3 += '<div class="src"><b>출처</b> ' + esc((D.sources || [])[2]) + '</div>';
      return h3;
    }
    if (kind === 'intertest') {
      var h4 = headBlock({ back: '#/bg', kicker: '배경 · 중간기', title: '📜 신구약 중간기 400년', sub: '말라기(주전 430경)에서 세례 요한까지 · 역사 배경' }) + v12BgNav('intertest');
      h4 += '<div class="v12note">정경 사이의 이 시기는 “침묵기”라 불리지만 하나님은 역사를 이끄시며 메시아 오실 준비를 하셨습니다. 아래 내용은 역사 배경 요약이며, 성경 외 문헌(마카비서·요세푸스)은 정경으로 다루지 않습니다.</div>';
      D.intertest.forEach(function (x) {
        h4 += '<div class="card intc"><div class="inth"><span class="intw">' + esc(x.when) + '</span><b>' + esc(x.title) + '</b></div>' +
          '<p>' + esc(x.text) + '</p><div class="refbox">' + (x.refs || []).map(function (r) { return '<span>' + esc(r) + '</span>'; }).join('') + '</div></div>';
      });
      h4 += '<div class="src"><b>출처</b> ' + esc((D.sources || [])[3]) + '</div>';
      return h4;
    }
    return '<div class="empty">알 수 없는 배경 자료입니다.</div>';
  }

  /* ---------- 통독 플랜 확장 ---------- */
  var V12_ORDER_CHRONO = ['gen', 'job', 'exo', 'lev', 'num', 'deu', 'jos', 'jdg', 'rut', '1sa', '2sa', '1ch', 'psa', 'pro', 'ecc', 'sng',
    '1ki', '2ki', 'oba', 'jol', 'amo', 'jon', 'hos', 'isa', 'mic', 'nah', 'zep', 'jer', 'lam', 'hab', 'dan', 'ezk', 'hag', 'zec',
    'est', 'ezr', 'neh', 'mal', 'mat', 'mrk', 'luk', 'jhn', 'act', 'jas', 'gal', '1th', '2th', '1co', '2co', 'rom', 'eph', 'php',
    'col', 'phm', '1ti', 'tit', '2ti', '1pe', '2pe', 'heb', 'jud', '1jn', '2jn', '3jn', 'rev'];
  COURSES.push(
    { id: 'mcheyne', name: '맥체인 1년 (M\'Cheyne, 1842)', short: '맥체인 1년', days: 365, fixed: true, note: '하루 4본문(가정 2·개인 2) · 1월 1일 시작 기준의 1842년 공개 도메인 표 · 전 성경 1,189장' },
    { id: 'chrono', name: '역사순 1년 (연대 배열)', short: '역사순 1년', days: 365, order: V12_ORDER_CHRONO, note: '사건 순서로 · 시편은 한 구간에 모았습니다' },
    { id: 'torah40', name: '모세오경 40일', short: '모세오경 40일', days: 40, books: ['gen', 'exo', 'lev', 'num', 'deu'], note: '창세기부터 신명기까지 187장' },
    { id: 'hist60', name: '구약 역사서 60일', short: '역사서 60일', days: 60, books: ['jos', 'jdg', 'rut', '1sa', '2sa', '1ki', '2ki', '1ch', '2ch', 'ezr', 'neh', 'est'], note: '여호수아부터 에스더까지' },
    { id: 'major40', name: '대선지서 40일', short: '대선지서 40일', days: 40, books: ['isa', 'jer', 'lam', 'ezk', 'dan'], note: '이사야·예레미야·애가·에스겔·다니엘' },
    { id: 'minor20', name: '소선지서 20일', short: '소선지서 20일', days: 20, books: ['hos', 'jol', 'amo', 'oba', 'jon', 'mic', 'nam', 'hab', 'zep', 'hag', 'zec', 'mal'], note: '열두 선지서' },
    { id: 'paul30', name: '바울 서신 30일', short: '바울 서신 30일', days: 30, books: ['rom', '1co', '2co', 'gal', 'eph', 'php', 'col', '1th', '2th', '1ti', '2ti', 'tit', 'phm'], note: '로마서부터 빌레몬서까지 13권' },
    { id: 'cath10', name: '일반 서신 10일', short: '일반 서신 10일', days: 10, books: ['heb', 'jas', '1pe', '2pe', '1jn', '2jn', '3jn', 'jud'], note: '히브리서부터 유다서까지' },
    { id: 'john21', name: '요한복음 21일', short: '요한복음 21일', days: 21, books: ['jhn'], note: '하루 한 장' },
    { id: 'prov31', name: '잠언 31일', short: '잠언 31일', days: 31, books: ['pro'], note: '하루 한 장' }
  );
  function v12CustomRowHtml(cur) {
    var c = V.custom;
    return '<button class="prow' + (cur === 'custom' ? ' on' : '') + '" data-act="v12custom">' +
      '<span class="pmain"><b>' + (c ? '➕ 맞춤 코스 · ' + esc(c.name) : '➕ 맞춤 코스 만들기') + (cur === 'custom' ? ' ✓' : '') + '</b>' +
      '<span>' + (c ? esc(c.books.length + '권 · ') + (c.days + '일') : '권·기간을 내가 골라 나만의 코스를 만듭니다') + '</span></span>' +
      '<span class="pmeta2">' + (c ? '' : '<br>내가 정하기') + '</span></button>';
  }
  function openCustomCourseSheet() {
    var c = V.custom || { name: '', days: 30, books: [] };
    var sel = {};
    (c.books || []).forEach(function (b) { sel[b] = 1; });
    var dayOpts = [7, 14, 30, 60, 90, 180, 365];
    function bookChips(t) {
      return BOOKS.filter(function (b) { return b.t === t; }).map(function (b) {
        return '<button class="ccb' + (sel[b.id] ? ' on' : '') + '" data-act="v12ccbook" data-bid="' + b.id + '">' + esc(b.abbr) + '</button>';
      }).join('');
    }
    var body = '<div class="ccsheet">' +
      '<div class="slabel">코스 이름</div>' +
      '<input id="ccName" class="ccin" type="text" maxlength="24" placeholder="예: 아침에 읽는 잠언" value="' + esc(c.name || '') + '">' +
      '<div class="slabel">기간</div><div class="seg ccdays">' + dayOpts.map(function (d) {
        return '<button class="' + (c.days === d ? 'on' : '') + '" data-act="v12ccday" data-d="' + d + '">' + d + '일</button>';
      }).join('') + '</div>' +
      '<div class="slabel">권 선택 (구약)</div><div class="ccbooks">' + bookChips('OT') + '</div>' +
      '<div class="slabel">권 선택 (신약)</div><div class="ccbooks">' + bookChips('NT') + '</div>' +
      '<div class="v12note">고른 권의 모든 장을 기간에 고르게 나눠 배정합니다(기존 통독 코스와 같은 계산). 진행률은 이미 있는 읽음 기록에서 계산합니다.</div>' +
      '<div class="sacts"><button class="btn primary" data-act="v12customsave">이 코스로 시작</button>' +
      (V.custom ? '<button class="btn" data-act="v12customdel">맞춤 코스 지우기</button>' : '') +
      '<button class="btn" data-act="sheetclose">닫기</button></div></div>';
    openSheetRaw(sheetShell('맞춤 코스 만들기', '통독 플랜', body));
  }

  /* ---------- v12.1 동작 처리 ---------- */
  function v12BibleLinksHtml() {
    return '<div class="v12linkrow"><button class="rbtn" data-go="#/harmony">📊 공관복음 대조</button>' +
      '<button class="rbtn" data-go="#/memory">🎯 암송 게임</button>' +
      '<button class="rbtn" data-go="#/atlas">🗺 성경 지도</button>' +
      '<button class="rbtn" data-go="#/interlinear">🔤 인터리니어</button>' +
      '<button class="rbtn" data-go="#/mindmap">🧠 마인드맵</button></div>';
  }
  function v12WordLinksHtml() {
    return '<div class="v12linkrow"><button class="rbtn" data-go="#/strong">📚 스트롱 사전 · 히브리어·헬라어 14,298 항목</button>' +
      '<button class="rbtn" data-go="#/interlinear">🔤 원어 인터리니어</button></div>';
  }
  function v12Route(p, q) {
    if (!p.length) return null;
    var k = p[0];
    if (k === 'strong') return { html: p[1] ? v12StrongView(p[1]) : v12StrongList(), tab: 'word', detail: !!p[1] };
    if (k === 'dict') return { html: p[1] ? v12DictView(p[1]) : v12DictList(), tab: 'bg', detail: !!p[1] };
    if (k === 'chrono') return { html: v12BgView('chrono'), tab: 'bg', detail: true };
    if (k === 'feast') return { html: v12BgView('feast'), tab: 'bg', detail: true };
    if (k === 'genealogy') return { html: v12BgView('genealogy'), tab: 'bg', detail: true };
    if (k === 'intertest') return { html: v12BgView('intertest'), tab: 'bg', detail: true };
    if (k === 'atlas') return { html: v13AtlasView(), tab: 'bg', detail: true };
    if (k === 'mindmap') return { html: v13MindmapView(), tab: 'notes', detail: false };
    if (k === 'interlinear') return { html: v13InterlinearView(), tab: 'word', detail: true };
    if (typeof v12RouteC === 'function') { var rc = v12RouteC(p, q); if (rc) return rc; }
    return null;
  }
  document.addEventListener('click', function (e) {
    var act = e.target.closest('[data-act]');
    if (!act) return;
    var a = act.getAttribute('data-act');
    if (!a) return;
    if (a === 'v12strong') { e.preventDefault(); openStrongSheet(act.getAttribute('data-n')); return; }
    if (a === 'v12dictL') {
      V.dictL = act.getAttribute('data-l') || 'A'; DICTQ = ''; saveV();
      render({ keepScroll: true });
      return;
    }
    if (a === 'v12custom') { openCustomCourseSheet(); return; }
    if (a === 'v12ccday') {
      var box = act.closest('.ccdays');
      if (box) Array.prototype.forEach.call(box.querySelectorAll('button'), function (b2) { b2.classList.toggle('on', b2 === act); });
      return;
    }
    if (a === 'v12ccbook') { act.classList.toggle('on'); return; }
    if (a === 'v12customsave') {
      var nm = (document.getElementById('ccName') || {}).value || '';
      nm = String(nm).trim().slice(0, 24) || '나의 맞춤 코스';
      var dEl = document.querySelector('.ccdays button.on');
      var days = dEl ? (parseInt(dEl.getAttribute('data-d'), 10) || 30) : 30;
      var books = [];
      Array.prototype.forEach.call(document.querySelectorAll('.ccbooks .ccb.on'), function (b3) { books.push(b3.getAttribute('data-bid')); });
      if (!books.length) { toast('책을 하나 이상 골라 주세요'); return; }
      var canon = BOOKS.filter(function (b4) { return books.indexOf(b4.id) >= 0; }).map(function (b5) { return b5.id; });
      V.custom = { name: nm, days: days, books: canon, at: new Date().toISOString() };
      saveV();
      setCourse('custom');
      closeSheet(true);
      render({ keepScroll: true });
      toast('맞춤 코스 “' + nm + '” 시작 · ' + days + '일 · ' + canon.length + '권');
      return;
    }
    if (a === 'v12customdel') {
      V.custom = null; saveV();
      if (S.plan && S.plan.id === 'custom') clearCourse();
      closeSheet(true);
      render({ keepScroll: true });
      toast('맞춤 코스를 지웠어요');
      return;
    }
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.id === 'strq') {
      STRQ = t.value;
      var b = document.getElementById('strlist'); if (b) b.innerHTML = strongListHtml();
      return;
    }
    if (t && t.id === 'dictq') {
      DICTQ = t.value;
      var d = document.getElementById('dictlist'); if (d) d.innerHTML = dictListHtml();
      return;
    }
  });

  /* ======================================================================
     v12.2 — 스터디 성경 · C단계: 공관복음 대조 · 암송 게임 · 말씀카드 · 기록 내보내기 · 펜슬 모드
     ====================================================================== */

  /* ---------- C10. 공관복음 대조 (A. T. Robertson 1922, 공개 도메인) ---------- */
  var HM_ALL = false;
  var HM_ORDER = ['mat', 'mrk', 'luk', 'jhn'];
  var HM_KO = { mat: '마태복음', mrk: '마가복음', luk: '누가복음', jhn: '요한복음' };
  var HM_CLS = { mat: 'mat', mrk: 'mrk', luk: 'luk', jhn: 'jhn' };
  function hmRefText(ranges) {
    return (ranges || []).map(function (r) {
      var c1 = r[0], v1 = r[1], c2 = r[2], v2 = r[3];
      if (v1 == null) return c1 === c2 ? c1 + '장' : c1 + '-' + c2 + '장';
      if (c1 === c2) return c1 + ':' + v1 + (v2 !== v1 ? '-' + v2 : '');
      return c1 + ':' + v1 + '-' + c2 + ':' + v2;
    }).join(', ');
  }
  function hmFind(n) {
    var H = BC.harmony;
    if (!H) return null;
    for (var i = 0; i < H.secs.length; i++) { if (H.secs[i].n === String(n)) return H.secs[i]; }
    return null;
  }
  function hmLabel(s) { return s.k || s.t || ('단락 ' + s.n); }
  function v12HarmonyList() {
    var H = BC.harmony;
    if (!H) {
      v12Ensure('v12harm');
      return '<div class="skel" style="padding:40px 16px;text-align:center"><span class="spin"></span> 공관복음 대조표를 불러오는 중…</div>';
    }
    var list = H.secs.filter(function (s) { return HM_ALL || s.m; });
    var html = headBlock({ back: '#/bible', kicker: '스터디 · 공관복음', title: '📊 공관복음 대조', sub: 'A. T. Robertson 하모니(1922, 공개 도메인) · 단락 ' + H.secs.length + '개' });
    html += '<div class="v12note">같은 사건을 네 복음서가 어떻게 기록했는지 나란히 봅니다. 단락 배열과 복음서별 본문 범위는 <b>A. T. Robertson, A Harmony of the Gospels (1922)</b>의 공개 도메인 표를 따랐고, 본문은 개역한글판을 그대로 씁니다.</div>';
    html += '<div class="chips hmtog"><button class="chip' + (!HM_ALL ? ' on' : '') + '" data-act="v12hmall" data-v="0">주요 장면 ' + H.secs.filter(function (s) { return s.m; }).length + '</button>' +
      '<button class="chip' + (HM_ALL ? ' on' : '') + '" data-act="v12hmall" data-v="1">전체 단락 ' + H.secs.length + '</button></div>';
    var lastP = -1;
    list.forEach(function (s) {
      if (s.p !== lastP) { html += '<h2 class="sec">' + esc(H.parts[s.p] || '') + '</h2>'; lastP = s.p; }
      var refs = HM_ORDER.filter(function (b) { return s.r[b] && s.r[b].length; }).map(function (b) {
        return '<i class="hmb ' + HM_CLS[b] + '">' + HM_KO[b].charAt(0) + '</i>' + esc(hmRefText(s.r[b]));
      }).join(' ');
      html += '<button class="item hmitem" data-go="#/harmony/' + s.n + '">' +
        '<span class="e hmnum">' + esc(s.n) + '</span>' +
        '<span class="b"><span class="t">' + esc(hmLabel(s)) + '</span>' +
        '<span class="s hms">' + refs + '</span>' +
        (s.k ? '<span class="m">' + esc(s.t.length > 46 ? s.t.slice(0, 46) + '…' : s.t) + '</span>' : '') +
        '</span></button>';
    });
    html += '<div class="src"><b>출처</b> ' + esc(H.src) + '</div>';
    return html;
  }
  function hmExpand(ranges, d) {
    /* 범위 → [{ch, v, t}] (개역한글 본문) */
    var out = [];
    (ranges || []).forEach(function (r) {
      var c1 = r[0], v1 = r[1], c2 = r[2], v2 = r[3];
      if (!d.ch) return;
      if (v1 == null) {
        for (var c = c1; c <= c2; c++) {
          var arr = d.ch[c - 1] || [];
          for (var i = 0; i < arr.length; i++) out.push({ ch: c, v: i + 1, t: arr[i] });
        }
        return;
      }
      for (var cc = c1; cc <= c2; cc++) {
        var a2 = d.ch[cc - 1] || [];
        var from = cc === c1 ? v1 : 1, to = cc === c2 ? v2 : a2.length;
        for (var v = from; v <= to && v <= a2.length; v++) out.push({ ch: cc, v: v, t: a2[v - 1] });
      }
    });
    return out;
  }
  function hmGospelHtml(bk, ranges, d) {
    var rows = hmExpand(ranges, d), lastCh = 0;
    var html = '<div class="hmcol hm-' + HM_CLS[bk] + '"><div class="hmh"><b>' + HM_KO[bk] + '</b><span>' + esc(hmRefText(ranges)) + '</span></div><div class="hmt">';
    rows.forEach(function (r) {
      if (r.ch !== lastCh) { html += '<div class="hmch">' + r.ch + '장</div>'; lastCh = r.ch; }
      html += '<p class="hmv"><i>' + r.v + '</i>' + esc(r.t) + '</p>';
    });
    return html + '</div></div>';
  }
  function v12HarmonyDetail(n) {
    var H = BC.harmony;
    if (!H) {
      v12Ensure('v12harm');
      return '<div class="skel" style="padding:40px 16px;text-align:center"><span class="spin"></span> 공관복음 대조표를 불러오는 중…</div>';
    }
    var sec = hmFind(n);
    if (!sec) return headBlock({ back: '#/harmony', kicker: '공관복음', title: '단락' }) + '<div class="empty">해당 단락이 없습니다.</div>';
    var keys = HM_ORDER.filter(function (b) { return sec.r[b] && sec.r[b].length; });
    var pending = keys.filter(function (b) { return !BB.done[b]; });
    var html = headBlock({ back: '#/harmony', kicker: '공관복음 · ' + (H.parts[sec.p] || '') + ' · Sect. ' + sec.n, title: sec.k ? '§' + sec.n + '. ' + sec.k : '§' + sec.n + '. ' + (sec.t.length > 60 ? sec.t.slice(0, 60) + '…' : sec.t), sub: sec.t });
    if (pending.length) {
      var atHash = location.hash;
      AFTER.push(function () {
        Promise.all(pending.map(function (b) { return loadBook(byBook[b]).catch(function () { }); })).then(function () {
          if (location.hash === atHash) render({ keepScroll: true });
        });
      });
      html += '<div class="skel"><span class="spin"></span> 본문을 불러오는 중…</div>';
      return html;
    }
    html += '<div class="hmwrap">';
    keys.forEach(function (bk) { html += hmGospelHtml(bk, sec.r[bk], BB.done[bk]); });
    html += '</div>';
    html += '<div class="src"><b>배열 출처</b> ' + esc(H.src) + ' · <b>본문</b> 개역한글판 (퍼블릭 도메인)</div>';
    html += '<div class="actrow"><button class="btn" data-go="#/harmony">← 대조 목록</button></div>';
    return html;
  }
  function v12RouteC(p, q) {
    if (!p.length) return null;
    if (p[0] === 'harmony') return { html: p[1] ? v12HarmonyDetail(p[1]) : v12HarmonyList(), tab: 'bible', detail: !!p[1] };
    if (p[0] === 'memory') return { html: v12MemoryView(), tab: 'notes', detail: false };
    if (p[0] === 'card') return { html: v12CardView(p[1], p[2], p[3]), tab: 'bible', detail: true };
    return null;
  }

  /* ---------- C11. 암송 게임 (빈칸 · 순서 · 절 찾기) ---------- */
  var MEM = { view: 'hub', game: '', scope: 'all', qn: 0, total: 5, score: 0, correct: 0, cur: null, q: null, ans: false, wrong: false };
  var MEM_SCOPES = [['all', '전체'], ['psa', '시편'], ['pro', '잠언'], ['gospel', '복음서'], ['paul', '바울 서신'], ['cath', '일반 서신'], ['prop', '예언·계시'], ['act', '사도행전']];
  var MEM_BOOKS = { psa: ['psa'], pro: ['pro'], gospel: ['mat', 'mrk', 'luk', 'jhn'], paul: ['rom', '1co', 'gal', 'eph', 'php'], cath: ['heb', 'jas', '1jn'], prop: ['isa', 'rev'], act: ['act'] };
  var MEM_GAMES = { blank: ['🟨', '빈칸 채우기', '빠진 단어를 보기에서 골라 채웁니다'], order: ['🧩', '순서 맞추기', '흩어진 구절 조각을 순서대로 놓습니다'], find: ['🔎', '절 찾기', '구절을 보고 어느 책·장·절인지 고릅니다'] };
  function memShuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function memPool(scope) {
    var Q = BC.quiz || [];
    if (scope === 'all') return Q;
    var bs = MEM_BOOKS[scope] || [];
    return Q.filter(function (v) { return bs.indexOf(v.b) >= 0; });
  }
  function memRef(v) { var b = byBook[v.b]; return (b ? b.name : v.b) + ' ' + v.ch + ':' + v.v; }
  function memTokens(t) { return String(t).split(/\s+/).filter(Boolean); }
  function memCoreLen(w) { return w.replace(/[^\uAC00-\uD7A3]/g, '').length; }
  function memDistractors(pool, verse, ans, n) {
    var out = [], guard = 0;
    while (out.length < n && guard < 400) {
      guard++;
      var v = pool[Math.floor(Math.random() * pool.length)];
      if (v === verse) continue;
      var ts = memTokens(v.t), w = ts[Math.floor(Math.random() * ts.length)];
      if (!w || memCoreLen(w) < 2 || ans.indexOf(w) >= 0 || out.indexOf(w) >= 0) continue;
      out.push(w);
    }
    return out;
  }
  function memNewQ() {
    var pool = memPool(MEM.scope);
    if (!pool.length) { MEM.view = 'hub'; return; }
    var v = pool[Math.floor(Math.random() * pool.length)];
    MEM.cur = v; MEM.ans = false; MEM.wrong = false;
    if (MEM.game === 'blank') {
      var toks = memTokens(v.t), cand = [];
      toks.forEach(function (t, i) { if (memCoreLen(t) >= 2 && !/[0-9]/.test(t)) cand.push(i); });
      var k = Math.min(cand.length, 1 + Math.min(3, MEM.level || 1));
      memShuffle(cand);
      var bi = cand.slice(0, k).sort(function (a, b) { return a - b; });
      var ans = bi.map(function (i) { return toks[i]; });
      var bank = memShuffle(ans.concat(memDistractors(pool, v, ans, k)));
      MEM.q = { toks: toks, blanks: bi, ans: ans, bank: bank, filled: new Array(ans.length).fill(null) };
    } else if (MEM.game === 'order') {
      var tk = memTokens(v.t), n = tk.length, chunks = [];
      if (n <= 4) chunks = tk.slice();
      else {
        var parts = Math.min(6, Math.max(3, Math.ceil(n / 2.5))), size = Math.ceil(n / parts), acc = 0;
        for (var i = 0; i < n; i += size) chunks.push(tk.slice(i, i + size).join(' '));
      }
      var orig = chunks.slice();
      var sh = chunks.slice();
      if (sh.length > 1) { while (sh.join('|') === orig.join('|')) memShuffle(sh); }
      MEM.q = { orig: orig, pool: sh, picked: [] };
    } else if (MEM.game === 'find') {
      var other = [];
      for (var g = 0; g < 300 && other.length < 3; g++) {
        var o = pool[Math.floor(Math.random() * pool.length)];
        if (o === v) continue;
        var lbl = memRef(o);
        if (lbl === memRef(v) || other.indexOf(lbl) >= 0) continue;
        other.push(lbl);
      }
      var opts = memShuffle([memRef(v)].concat(other));
      MEM.q = { opts: opts, correct: memRef(v) };
    }
  }
  function memFinish() {
    var acc = Math.round(MEM.correct / MEM.total * 100);
    var g = V.games || { best: 0, level: 1, plays: 0 };
    g.plays = (g.plays || 0) + 1;
    if (MEM.score > (g.best || 0)) g.best = MEM.score;
    if (acc >= 80) g.level = Math.min(5, (g.level || 1) + 1);
    else if (acc < 40) g.level = Math.max(1, (g.level || 1) - 1);
    g.last = { game: MEM.game, score: MEM.score, acc: acc, at: new Date().toISOString(), scope: MEM.scope };
    V.games = g; saveV();
    MEM.view = 'done'; MEM.result = { acc: acc, score: MEM.score };
  }
  function v12MemoryView() {
    if (!BC.quiz) {
      v12Ensure('v12quiz');
      return '<div class="skel" style="padding:40px 16px;text-align:center"><span class="spin"></span> 암송 문제를 불러오는 중…</div>';
    }
    var g = V.games || { best: 0, level: 1, plays: 0 };
    var pool = memPool(MEM.scope);
    if (MEM.view === 'hub') {
      var html = headBlock({ back: '#/notes', kicker: '스터디 · 암송', title: '🎯 암송 게임', sub: '개역한글 본문 ' + (BC.quiz || []).length.toLocaleString() + '절 · 범위 선택 · 점수와 레벨 저장' });
      html += '<div class="card memstat"><div class="meml"><b>레벨 ' + (g.level || 1) + '</b><span>최고 점수 ' + (g.best || 0) + ' · 플레이 ' + (g.plays || 0) + '회</span></div>' +
        (g.last ? '<div class="memlast">최근: ' + esc((MEM_GAMES[g.last.game] || ['', '게임'])[1]) + ' · ' + g.last.score + '점 · 정답률 ' + g.last.acc + '%</div>' : '') + '</div>';
      html += '<div class="slabel">출제 범위</div><div class="chips memscopes">' + MEM_SCOPES.map(function (s) {
        return '<button class="chip' + (MEM.scope === s[0] ? ' on' : '') + '" data-act="v12mem-scope" data-s="' + s[0] + '">' + s[1] + ' <span class="n">' + memPool(s[0]).length + '</span></button>';
      }).join('') + '</div>';
      html += '<div class="memgames">' + Object.keys(MEM_GAMES).map(function (id) {
        var m = MEM_GAMES[id];
        return '<button class="memg" data-act="v12mem-start" data-g="' + id + '"><span class="e">' + m[0] + '</span><b>' + m[1] + '</b><span>' + m[2] + '</span></button>';
      }).join('') + '</div>';
      html += '<div class="v12note">한 판은 5문제입니다. 빈칸은 레벨이 오를수록 늘어나고, 정답률 80% 이상이면 레벨이 오릅니다. 점수와 레벨은 이 기기에 저장됩니다. 문제 풀은 주요 장(시편·잠언·복음서·바울·일반서신·사도행전·예언서)의 개역한글 본문 절입니다.</div>';
      return html;
    }
    if (MEM.view === 'done') {
      var r = MEM.result || { acc: 0, score: 0 };
      var d = '<div class="card memdone"><div class="memscore">' + r.score + '<span>점</span></div>' +
        '<div class="memacc">정답 ' + MEM.correct + ' / ' + MEM.total + ' · ' + r.acc + '%</div>' +
        '<div class="memmsg">' + (r.acc >= 80 ? '🎉 훌륭해요! 레벨이 올랐습니다 (현재 레벨 ' + (V.games.level || 1) + ')' : (r.acc >= 40 ? '좋아요 — 조금만 더 다듬어 봅시다 (레벨 ' + (V.games.level || 1) + ')' : '괜찮아요, 다시 도전해 봅시다 (레벨 ' + (V.games.level || 1) + ')')) + '</div></div>' +
        '<div class="sacts"><button class="btn primary" data-act="v12mem-start" data-g="' + MEM.game + '">한 판 더</button>' +
        '<button class="btn" data-act="v12mem-quit">게임 목록으로</button></div>';
      return headBlock({ back: '#/notes', kicker: '스터디 · 암송', title: '🎯 결과', sub: (MEM_GAMES[MEM.game] || ['', ''])[1] + ' · 범위 ' + MEM.scope }) + d;
    }
    /* 진행 중 */
    if (!MEM.cur) memNewQ();
    var head = '<div class="memtop"><span class="memqn">' + (MEM.qn + 1) + ' / ' + MEM.total + '</span>' +
      '<span class="memsc">' + esc((MEM_GAMES[MEM.game] || ['', ''])[1]) + ' · ' + esc(memRef(MEM.cur)) + '</span>' +
      '<span class="mempts">' + MEM.score + '점</span>' +
      '<button class="rbtn small" data-act="v12mem-quit">그만</button></div>';
    var body = '';
    if (MEM.game === 'blank') {
      var q = MEM.q, bi = 0, blankMap = {};
      q.blanks.forEach(function (i, k) { blankMap[i] = k; });
      var verse = q.toks.map(function (t, i) {
        if (blankMap[i] === undefined) return '<span class="mtok">' + esc(t) + '</span>';
        var k2 = blankMap[i], f = q.filled[k2];
        return '<button class="mblank' + (f ? ' filled' : '') + (MEM.ans && f === q.ans[k2] ? ' ok' : '') + (MEM.ans && f !== q.ans[k2] ? ' no' : '') + '" data-act="v12mem-blank" data-i="' + k2 + '">' + (f ? esc(f) : '＿＿') + '</button>';
      }).join(' ');
      body += '<div class="card memq"><p class="memverse">' + verse + '</p></div>';
      if (MEM.ans) {
        body += '<div class="memfb ' + (MEM.wrong ? 'no' : 'ok') + '">' + (MEM.wrong ? '아쉬워요 — 정답: <b>' + esc(q.ans.join(' · ')) + '</b>' : '✓ 정답입니다!') + '</div>';
        body += '<div class="sacts"><button class="btn primary" data-act="v12mem-next">다음 문제 →</button></div>';
      } else {
        body += '<div class="slabel">보기 — 빈칸을 누르면 지워집니다</div><div class="memwords">' + q.bank.map(function (w) {
          var used = q.filled.indexOf(w) >= 0;
          return '<button class="mword' + (used ? ' used' : '') + '" data-act="v12mem-word" data-w="' + esc(w) + '">' + esc(w) + '</button>';
        }).join('') + '</div>';
        body += '<div class="sacts"><button class="btn primary" data-act="v12mem-check"' + (q.filled.indexOf(null) >= 0 ? ' disabled' : '') + '>확인</button></div>';
      }
    } else if (MEM.game === 'order') {
      var qo = MEM.q;
      var pickedHtml = qo.picked.map(function (pi, j) {
        return '<button class="mchunk picked" data-act="v12mem-unpick" data-j="' + j + '">' + esc(qo.pool[pi]) + '</button>';
      }).join(' ');
      body += '<div class="card memq"><div class="morder">' + (pickedHtml || '<span class="mchint">아래 조각을 순서대로 눌러 구절을 만듭니다</span>') + '</div></div>';
      if (MEM.ans) {
        body += '<div class="memfb ' + (MEM.wrong ? 'no' : 'ok') + '">' + (MEM.wrong ? '아쉬워요 — 바른 순서: <b>' + esc(qo.orig.join(' ')) + '</b>' : '✓ 정답입니다!') + '</div>';
        body += '<div class="sacts"><button class="btn primary" data-act="v12mem-next">다음 문제 →</button></div>';
      } else {
        var rim = qo.pool.map(function (c, i) {
          return qo.picked.indexOf(i) >= 0 ? '' : '<button class="mchunk" data-act="v12mem-pick" data-i="' + i + '">' + esc(c) + '</button>';
        }).join(' ');
        body += '<div class="slabel">조각</div><div class="mchunks">' + rim + '</div>';
        body += '<div class="sacts"><button class="btn primary" data-act="v12mem-check"' + (qo.picked.length !== qo.pool.length ? ' disabled' : '') + '>확인</button></div>';
      }
    } else if (MEM.game === 'find') {
      var qf = MEM.q;
      body += '<div class="card memq"><p class="memverse">' + esc(MEM.cur.t) + '</p></div><div class="slabel">이 구절은 어디일까요?</div><div class="memopts">' +
        qf.opts.map(function (o, i) {
          var cls = '';
          if (MEM.ans) { if (o === qf.correct) cls = ' ok'; else if (o === MEM.pickedOpt) cls = ' no'; }
          return '<button class="mopt' + cls + '" data-act="v12mem-opt" data-o="' + esc(o) + '"' + (MEM.ans ? ' disabled' : '') + '>' + esc(o) + '</button>';
        }).join('') + '</div>';
      if (MEM.ans) body += '<div class="sacts"><button class="btn primary" data-act="v12mem-next">다음 문제 →</button></div>';
    }
    return headBlock({ back: '#/notes', kicker: '스터디 · 암송', title: '🎯 ' + (MEM_GAMES[MEM.game] || ['', ''])[1], sub: '범위 ' + MEM.scope + ' · 레벨 ' + (V.games.level || 1) }) + head + body;
  }

  /* ---------- C12. 말씀카드 (canvas 이미지) ---------- */
  var CARD = { tpl: 0, ratio: 0 };
  var CARD_TPL = [
    { name: '새벽', bg: ['#f8f3e9', '#e8dac4'], ink: '#2c2721', sub: '#7b6f61', accent: '#b58b52' },
    { name: '밤', bg: ['#221d18', '#0d0b09'], ink: '#f3ead9', sub: '#b8a892', accent: '#d3ab77' },
    { name: '바다', bg: ['#dde9f0', '#a8c4d6'], ink: '#1b2a35', sub: '#456070', accent: '#3e6b84' },
    { name: '올리브', bg: ['#e9eedf', '#c4d1b0'], ink: '#232b1c', sub: '#4f6044', accent: '#5a7346' },
    { name: '장미', bg: ['#f8eae5', '#e7c5b8'], ink: '#3a2520', sub: '#7c5b51', accent: '#a96552' },
    { name: '쪽빛', bg: ['#252a42', '#11131f'], ink: '#eef0ff', sub: '#a4a9c8', accent: '#9aa4e0' }
  ];
  function cardWrap(ctx, text, maxW, fs) {
    var lines = [], cur = '';
    var words = String(text).split(/\s+/).filter(Boolean);
    function pushCur() { if (cur) { lines.push(cur); cur = ''; } }
    words.forEach(function (w) {
      var test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW) { cur = test; return; }
      pushCur();
      if (ctx.measureText(w).width <= maxW) { cur = w; return; }
      /* 한 단어가 한 줄을 넘으면 글자 단위로 자른다 */
      var part = '';
      for (var i = 0; i < w.length; i++) {
        if (ctx.measureText(part + w.charAt(i)).width > maxW) { lines.push(part); part = w.charAt(i); }
        else part += w.charAt(i);
      }
      cur = part;
    });
    pushCur();
    return lines;
  }
  function v12DrawCard(b, ch, v) {
    var cv = document.getElementById('cardcv');
    if (!cv) return;
    var tpl = CARD_TPL[CARD.tpl] || CARD_TPL[0];
    var W = 1080, H = CARD.ratio ? 1350 : 1080;
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, tpl.bg[0]); g.addColorStop(1, tpl.bg[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.strokeStyle = tpl.accent; ctx.globalAlpha = 0.5; ctx.lineWidth = 4;
    ctx.strokeRect(44, 44, W - 88, H - 88);
    ctx.globalAlpha = 0.22; ctx.fillStyle = tpl.accent; ctx.font = 'bold 220px Georgia, "Times New Roman", serif'; ctx.textAlign = 'left';
    ctx.fillText('“', 76, 270);
    ctx.restore();
    var text = verseTextOf(b, ch, v);
    var maxW = W - 230, fs = 60;
    var font = '600 ' + fs + 'px "Noto Serif KR", "Nanum Myeongjo", "Apple SD Gothic Neo", Georgia, serif';
    ctx.font = font;
    var lines = cardWrap(ctx, text, maxW, fs);
    if (lines.length > 8) { fs = 48; font = '600 ' + fs + 'px "Noto Serif KR", "Nanum Myeongjo", "Apple SD Gothic Neo", Georgia, serif'; ctx.font = font; lines = cardWrap(ctx, text, maxW, fs); }
    if (lines.length > 12) { fs = 38; font = '600 ' + fs + 'px "Noto Serif KR", "Nanum Myeongjo", "Apple SD Gothic Neo", Georgia, serif'; ctx.font = font; lines = cardWrap(ctx, text, maxW, fs); }
    var lh = Math.round(fs * 1.62);
    var blockH = lines.length * lh;
    var refH = 120;
    var startY = Math.round((H - blockH - refH) / 2 + fs * 0.8);
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = tpl.ink; ctx.font = font;
    lines.forEach(function (ln, i) { ctx.fillText(ln, W / 2, startY + i * lh); });
    var refY = startY + blockH + 36;
    ctx.fillStyle = tpl.accent; ctx.fillRect(W / 2 - 42, refY - 18, 84, 3);
    ctx.fillStyle = tpl.ink; ctx.font = '600 34px "Noto Sans KR", system-ui, sans-serif';
    ctx.fillText(b.name + ' ' + ch + ':' + v, W / 2, refY + 34);
    ctx.fillStyle = tpl.sub; ctx.font = '400 24px system-ui, sans-serif';
    ctx.fillText('개역한글판 · 바이블 컴패니언', W / 2, H - 84);
  }
  function v12CardView(bs, chs, vs) {
    var b = byBook[bs];
    var ch = Math.min(b ? b.ch : 1, Math.max(1, parseInt(chs, 10) || 1));
    var v = Math.max(1, parseInt(vs, 10) || 1);
    if (!b) return '<div class="empty">구절을 찾지 못했습니다.</div>';
    if (!BB.done[b.id]) {
      var atHash = location.hash;
      AFTER.push(function () { loadBook(b).then(function () { if (location.hash === atHash) render({ keepScroll: true }); }, function () { }); });
      return headBlock({ back: '#/bible/' + b.id + '/' + ch, kicker: '말씀카드', title: b.name + ' ' + ch + ':' + v }) + '<div class="skel"><span class="spin"></span> 본문을 불러오는 중…</div>';
    }
    var txt = verseTextOf(b, ch, v);
    if (!txt) return headBlock({ back: '#/bible/' + b.id + '/' + ch, kicker: '말씀카드', title: b.name + ' ' + ch + ':' + v }) + '<div class="empty">이 절의 본문이 없습니다.</div>';
    AFTER.push(function () { v12DrawCard(b, ch, v); });
    var html = headBlock({ back: '#/bible/' + b.id + '/' + ch + '?v=' + v, kicker: '말씀카드', title: '🖼 ' + b.name + ' ' + ch + ':' + v, sub: '배경과 문구 템플릿으로 이미지를 만들어 저장·공유합니다' });
    html += '<div class="cardprev"><canvas id="cardcv" aria-label="말씀카드 미리보기"></canvas></div>';
    html += '<div class="slabel">배경 템플릿</div><div class="chips cardtpl">' + CARD_TPL.map(function (t, i) {
      return '<button class="ctpl' + (CARD.tpl === i ? ' on' : '') + '" data-act="v12cardtpl" data-i="' + i + '" style="background:linear-gradient(140deg,' + t.bg[0] + ',' + t.bg[1] + '); color:' + t.ink + '">' + t.name + '</button>';
    }).join('') + '</div>';
    html += '<div class="slabel">크기</div><div class="seg cardratio"><button class="' + (!CARD.ratio ? 'on' : '') + '" data-act="v12cardratio" data-v="0">정사각 1080×1080</button><button class="' + (CARD.ratio ? 'on' : '') + '" data-act="v12cardratio" data-v="1">세로 1080×1350</button></div>';
    html += '<div class="sacts"><button class="btn primary" data-act="v12cardsave">⬇ 이미지로 저장</button>' +
      '<button class="btn" data-act="v12cardshare">📤 공유</button></div>';
    html += '<div class="v12note">본문은 개역한글판(퍼블릭 도메인)을 그대로 넣습니다. 저장한 이미지는 이 기기 다운로드 폴더에 들어갑니다. 공유를 지원하지 않는 브라우저에서는 저장 버튼을 씁니다.</div>';
    return html;
  }
  function cardFileName() {
    var r2 = parseRoute();
    var b = byBook[r2.parts[1]] || { id: 'verse' };
    return 'verse-' + b.id + '-' + (r2.parts[2] || '1') + '-' + (r2.parts[3] || '1') + '.png';
  }
  function v12CardDownload() {
    var cv = document.getElementById('cardcv');
    if (!cv) { toast('카드를 먼저 불러와 주세요'); return; }
    try {
      var url = cv.toDataURL('image/png');
      var link = document.createElement('a');
      link.href = url; link.download = cardFileName();
      document.body.appendChild(link); link.click(); link.remove();
      toast('말씀카드를 저장했어요');
    } catch (e) { toast('이미지를 만들지 못했습니다'); }
  }
  function v12CardShare() {
    var cv = document.getElementById('cardcv');
    if (!cv) return;
    if (!navigator.share || !cv.toBlob) { toast('이 브라우저는 공유를 지원하지 않아 저장으로 대체합니다'); v12CardDownload(); return; }
    cv.toBlob(function (blob) {
      if (!blob) { v12CardDownload(); return; }
      try {
        var file = new File([blob], cardFileName(), { type: 'image/png' });
        if (navigator.canShare && !navigator.canShare({ files: [file] })) { v12CardDownload(); return; }
        navigator.share({ files: [file], title: '말씀카드', text: '바이블 컴패니언 · 개역한글판' }).catch(function () { });
      } catch (e) { v12CardDownload(); }
    }, 'image/png');
  }

  /* ---------- C13. 기록 텍스트 내보내기 · 불러오기 ---------- */
  function v12ExportText() {
    var L = [];
    L.push('바이블 컴패니언 텍스트 백업');
    L.push('내보낸 시각: ' + new Date().toISOString());
    L.push('');
    L.push('[북마크]');
    S.bookmarks.forEach(function (b) {
      var r = refInfo(b.ref);
      L.push('- ' + b.ref + ' | ' + (r ? r.title : '') + ' | ' + (b.at || ''));
    });
    L.push('');
    L.push('[형광펜]');
    S.hl.forEach(function (h) {
      var r = refInfo(h.ref);
      L.push('- ' + h.ref + ' | ' + (h.c || '') + ' | ' + String(h.n || '').replace(/\|/g, '/') + ' | ' + (r ? r.title : '') + ' | ' + (h.at || '') + ' | ' + String(h.t || '').replace(/\s+/g, ' '));
    });
    L.push('');
    L.push('[노트]');
    S.notes.forEach(function (n) {
      L.push('### ' + String(n.title || '제목 없음').replace(/\|/g, '/') + ' | ref=' + (n.ref || '') + ' | id=' + n.id + ' | created=' + (n.createdAt || '') + ' | updated=' + (n.updatedAt || ''));
      L.push(String(n.body || '').replace(/\r/g, ''));
      L.push('');
    });
    return L.join('\n');
  }
  function v12ImportText(txt) {
    var lines = String(txt || '').replace(/\r/g, '').split('\n');
    var sec = '', note = null, res = { bm: 0, hl: 0, nt: 0 };
    function flushNote() {
      if (!note) return;
      var body = note.body.join('\n').replace(/\s+$/, '');
      if (!note.title && !body) { note = null; return; }
      var exists = S.notes.some(function (n) { return (note.id && n.id === note.id) || ((n.title || '') === (note.title || '') && (n.body || '') === body); });
      if (!exists) {
        var now = new Date().toISOString();
        S.notes.push({ id: note.id || uid(), ref: note.ref || '', title: note.title || '제목 없음', body: body, createdAt: note.created || now, updatedAt: note.updated || now });
        res.nt++;
      }
      note = null;
    }
    lines.forEach(function (ln) {
      var m = ln.match(/^\[(북마크|형광펜|노트)\]\s*$/);
      if (m) { flushNote(); sec = m[1]; return; }
      if (sec === '북마크' && /^- /.test(ln)) {
        var p = ln.slice(2).split(' | ');
        var ref = (p[0] || '').trim();
        if (ref && !isBm(ref)) { S.bookmarks.push({ ref: ref, at: p[2] || new Date().toISOString() }); res.bm++; }
        return;
      }
      if (sec === '형광펜' && /^- /.test(ln)) {
        var q = ln.slice(2).split(' | ');
        var href = (q[0] || '').trim(), hc = (q[1] || '').trim(), hn = (q[2] || '').trim(), ht = (q[5] || '').trim();
        if (href && hc && HL_COLORS[hc] && !hlOf(href)) {
          S.hl.push({ ref: href, c: hc, n: hn, t: ht, at: q[4] || new Date().toISOString() });
          res.hl++;
        }
        return;
      }
      if (sec === '노트') {
        if (/^### /.test(ln)) {
          flushNote();
          var parts = ln.slice(4).split(' | ');
          note = { title: parts[0] || '', ref: '', id: '', created: '', updated: '', body: [] };
          for (var i = 1; i < parts.length; i++) {
            var kv = parts[i].match(/^(\w+)=(.*)$/);
            if (kv) { if (kv[1] === 'ref') note.ref = kv[2]; else if (kv[1] === 'id') note.id = kv[2]; else if (kv[1] === 'created') note.created = kv[2]; else if (kv[1] === 'updated') note.updated = kv[2]; }
          }
          return;
        }
        if (note) note.body.push(ln);
      }
    });
    flushNote();
    saveState();
    return res;
  }

  /* ---------- C14. 펜슬 모드 (본문 위 손글씨) ---------- */
  var PENK = VK + ':pen';
  var PEN = { cur: null, color: '#' };
  function pencilLoadAll() { try { var o = JSON.parse(localStorage.getItem(PENK) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
  function pencilSaveAll(o) { try { localStorage.setItem(PENK, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function pencilRowHtml() {
    if (!V.pencil) return '';
    return '<div class="pencilrow" id="pencilrow"><span class="pencilbl">✏️ 펜 모드 — 본문 위에 손으로 씁니다(스크롤은 끄고 사용). 다시 누르면 지워집니다.</span>' +
      '<button class="rbtn small" data-act="v12penclear">모두 지우기</button></div>';
  }
  function v12PencilInit(b, ch) {
    var art = document.getElementById('chapbody');
    if (!art) return;
    var old = document.getElementById('penc');
    if (old) old.remove();
    if (!V.pencil) return;
    if (!art.style.position) art.style.position = 'relative';
    var cv = document.createElement('canvas');
    cv.id = 'penc'; cv.className = 'penc';
    cv.width = art.offsetWidth; cv.height = Math.max(art.offsetHeight, art.scrollHeight);
    art.appendChild(cv);
    var all = pencilLoadAll();
    var strokes = (all[b.id + ':' + ch] || []).map(function (st) { return st.slice(); });
    function redraw() {
      var ctx = cv.getContext('2d'); if (!ctx) return;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.strokeStyle = '#b0452f'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      strokes.forEach(function (st) {
        if (st.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(st[0][0] * cv.width, st[0][1] * cv.height);
        for (var i = 1; i < st.length; i++) ctx.lineTo(st[i][0] * cv.width, st[i][1] * cv.height);
        ctx.stroke();
      });
    }
    redraw();
    var drawing = false;
    function pos(e) {
      var r = cv.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      return [Math.round(Math.max(0, Math.min(1, px)) * 1000) / 1000, Math.round(Math.max(0, Math.min(1, py)) * 1000) / 1000];
    }
    function commit() {
      var all2 = pencilLoadAll();
      var s2 = JSON.stringify(strokes);
      if (s2.length > 300000) { toast('이 장의 펜 기록이 너무 많아 저장하지 못했습니다'); return; }
      all2[b.id + ':' + ch] = strokes;
      if (!pencilSaveAll(all2)) toast('펜 기록을 저장하지 못했습니다');
    }
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      drawing = true;
      PEN.cur = [pos(e)];
      strokes.push(PEN.cur);
      try { cv.setPointerCapture(e.pointerId); } catch (er) { }
      redraw();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drawing || !PEN.cur) return;
      e.preventDefault();
      PEN.cur.push(pos(e));
      redraw();
    });
    function endStroke(e) {
      if (!drawing) return;
      drawing = false;
      if (PEN.cur && PEN.cur.length < 2) { strokes.pop(); }
      PEN.cur = null;
      commit();
      redraw();
    }
    cv.addEventListener('pointerup', endStroke);
    cv.addEventListener('pointercancel', endStroke);
    cv.addEventListener('pointerleave', function (e) { if (drawing) endStroke(e); });
  }

  function v12AboutHtml() {
    return '<h3>7. 스터디 성경 자료(v12)와 라이선스</h3>' +
      '<p class="block"><b>역본 병렬·원어 인터리널</b>: 영어 본문은 킹제임스역(KJV, 1769, 공개 도메인)이며 스트롱 번호 태깅을 단어별로 표시합니다. 스트롱 사전 정의는 Strong\'s Exhaustive Concordance(1890/1894, 공개 도메인)의 영어 원문을 그대로 씁니다(한국어 글로스가 없는 항목은 영어 정의만 표시). 기존 원어 사전 109단어는 스트롱 번호와 연결했습니다.</p>' +
      '<p class="block"><b>성경 사전</b>: 이스턴 성경사전(Easton, 1897)과 스미스 성경사전(Smith, 1863) — 둘 다 공개 도메인이며 CCEL(Christian Classics Ethereal Library) 전자문을 표제어·정의로 정리해 합쳤습니다(5,835 표제어). 정의는 영어 원문입니다.</p>' +
      '<p class="block"><b>공관복음 대조</b>: A. T. Robertson, 『A Harmony of the Gospels for Students of the Life of Christ』(Harper &amp; Brothers, 1922; Project Gutenberg #36264) — 공개 도메인. 단락 184개의 번호·제목과 복음서별 본문 범위를 이 하모니의 목차·본문 대조표에서 그대로 가져왔고, 본문은 개역한글판을 씁니다. 저작권이 있는 현대 하모니 배열은 쓰지 않았습니다.</p>' +
      '<p class="block"><b>통독 플랜</b>: 로버트 머리 맥체인(R. M. M\'Cheyne)의 1842년 일정표(공개 도메인)를 장 단위로 옮겼습니다. 그 밖의 코스(역사순·모세오경·역사서·대소선지서·바울·일반서신 등)는 개역한글 66권의 장 목록을 앱이 계산한 것입니다. 역사순 배열은 사건 순서에 따른 대략적 배열이며 시편은 한 구간에 모았습니다.</p>' +
      '<p class="block"><b>배경 자료</b>: 연대기 타임라인·절기표·예수님 족보·신구약 중간기 400년은 레위기 23장, 신명기 16장, 마태복음 1:1-17, 누가복음 3:23-38 등 성경 본문(개역한글판)을 1차 근거로 정리했습니다. 연대는 성경 수치에 근거한 전통 연대와 학계 추정을 함께 적었고, 학계 견해가 갈리는 곳은 본문에 밝혔습니다. 요세푸스·마카비서 같은 성경 외 문헌은 역사 배경으로만 언급하며 정경처럼 다루지 않습니다.</p>' +
      '<p class="block"><b>암송 게임·말씀카드</b>: 문제 풀과 카드 본문은 모두 개역한글판(공개 도메인)이며, 카드에 “개역한글판 · 바이블 컴패니언” 출처를 넣습니다.</p>' +
      '<p class="block"><b>넣지 않은 것</b>: 개역개정·새번역 등 저작권이 있는 역본, 사도교부·외경·위경, 출처가 확인되지 않은 블로그 자료는 담지 않았습니다. 사용자가 자기 소유의 역본 파일을 “내 역본 파일 불러오기”로 넣는 경우에만 그 파일이 이 기기의 브라우저 저장소(IndexedDB)에 저장되어 개역한글과 병렬로 보입니다(서버로 보내지 않음).</p>';
  }

  /* ---------- v12.2 동작 처리 ---------- */
  document.addEventListener('click', function (e) {
    var act = e.target.closest('[data-act]');
    if (!act) return;
    var a = act.getAttribute('data-act');
    if (!a) return;
    if (a === 'v12hmall') { HM_ALL = act.getAttribute('data-v') === '1'; render({ keepScroll: true }); return; }
    /* 암송 게임 */
    if (a === 'v12mem-scope') { MEM.scope = act.getAttribute('data-s') || 'all'; render({ keepScroll: true }); return; }
    if (a === 'v12mem-start') {
      MEM.game = act.getAttribute('data-g') || 'blank'; MEM.view = 'play'; MEM.qn = 0; MEM.score = 0; MEM.correct = 0;
      MEM.level = (V.games && V.games.level) || 1; MEM.cur = null; MEM.cur2 = null;
      memNewQ(); render({ keepScroll: true });
      return;
    }
    if (a === 'v12mem-quit') { MEM.view = 'hub'; render({ keepScroll: true }); return; }
    if (a === 'v12mem-word') {
      var q = MEM.q; if (!q || MEM.ans) return;
      var w = act.getAttribute('data-w');
      var slot = q.filled.indexOf(null);
      if (slot < 0) return;
      q.filled[slot] = w; render({ keepScroll: true });
      return;
    }
    if (a === 'v12mem-blank') {
      var qb = MEM.q; if (!qb || MEM.ans) return;
      qb.filled[parseInt(act.getAttribute('data-i'), 10) || 0] = null;
      render({ keepScroll: true });
      return;
    }
    if (a === 'v12mem-pick') {
      var qo = MEM.q; if (!qo || MEM.ans) return;
      qo.picked.push(parseInt(act.getAttribute('data-i'), 10) || 0);
      render({ keepScroll: true });
      return;
    }
    if (a === 'v12mem-unpick') {
      var qu = MEM.q; if (!qu || MEM.ans) return;
      qu.picked.splice(parseInt(act.getAttribute('data-j'), 10) || 0, 1);
      render({ keepScroll: true });
      return;
    }
    if (a === 'v12mem-opt') {
      if (!MEM.q || MEM.ans) return;
      var opt = act.getAttribute('data-o');
      MEM.pickedOpt = opt;
      MEM.ans = true;
      if (opt === MEM.q.correct) { MEM.correct++; MEM.score += 10 + (MEM.level || 1) * 5; }
      else MEM.wrong = true;
      render({ keepScroll: true });
      return;
    }
    if (a === 'v12mem-check') {
      var qc = MEM.q; if (!qc || MEM.ans) return;
      var ok = false;
      if (MEM.game === 'blank') ok = qc.filled.every(function (f, i) { return f === qc.ans[i]; });
      else if (MEM.game === 'order') ok = qc.picked.map(function (pi) { return qc.pool[pi]; }).join(' ') === qc.orig.join(' ');
      MEM.ans = true;
      if (ok) { MEM.wrong = false; MEM.correct++; MEM.score += 10 + (MEM.level || 1) * 5; } else MEM.wrong = true;
      render({ keepScroll: true });
      return;
    }
    if (a === 'v12mem-next') {
      if (MEM.qn + 1 >= MEM.total) { memFinish(); render({ keepScroll: true }); return; }
      MEM.qn++; memNewQ(); render({ keepScroll: true });
      return;
    }
    /* 말씀카드 */
    if (a === 'v12card') {
      var cb = act.getAttribute('data-b'), cc = act.getAttribute('data-ch'), cv = act.getAttribute('data-v');
      var dest = '#/card/' + cb + '/' + cc + '/' + cv;
      if (SHEET_OPEN) { closeSheet(true); setTimeout(function () { goTo(dest); }, 240); } else goTo(dest);
      return;
    }
    if (a === 'v12cardtpl') { CARD.tpl = parseInt(act.getAttribute('data-i'), 10) || 0; render({ keepScroll: true }); return; }
    if (a === 'v12cardratio') { CARD.ratio = act.getAttribute('data-v') === '1' ? 1 : 0; render({ keepScroll: true }); return; }
    if (a === 'v12cardsave') { v12CardDownload(); return; }
    if (a === 'v12cardshare') { v12CardShare(); return; }
    /* 텍스트 백업 */
    if (a === 'v12exporttxt') {
      var blob = new Blob([v12ExportText()], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob), link = document.createElement('a');
      var d = new Date();
      var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
      link.href = url; link.download = 'bible-companion-' + stamp + '.txt';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
      toast('텍스트 백업 파일을 내려받았어요');
      return;
    }
    if (a === 'v12importtxt') { var tf = document.getElementById('impTxt'); if (tf) tf.click(); return; }
    /* 펜슬 */
    if (a === 'v12pencil') {
      V.pencil = !V.pencil; saveV();
      render({ keepScroll: true });
      toast(V.pencil ? '펜 모드 — 본문 위에 손으로 씁니다' : '펜 모드를 껐어요');
      return;
    }
    if (a === 'v12penclear') {
      var pc = v12CurChapter(); if (!pc) return;
      var allp = pencilLoadAll(); delete allp[pc.b.id + ':' + pc.ch]; pencilSaveAll(allp);
      v12PencilInit(pc.b, pc.ch);
      toast('이 장의 펜 기록을 지웠어요');
      return;
    }
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'impTxt') {
      var f = e.target.files && e.target.files[0];
      if (f) {
        var rd = new FileReader();
        rd.onload = function () {
          try {
            var r = v12ImportText(String(rd.result || ''));
            toast('텍스트에서 가져왔어요 · ' + (r.bm + r.hl + r.nt ? '책갈피 ' + r.bm + ' · 형광펜 ' + r.hl + ' · 노트 ' + r.nt : '새로 더한 항목 없음'));
            render({ keepScroll: true });
          } catch (err) { toast('텍스트 파일을 읽을 수 없습니다'); }
        };
        rd.readAsText(f);
      }
      e.target.value = '';
    }
  });


  /* ======================================================================
     v13.0 — 스터디 성경 워크벤치: 홈 허브·템플릿 전환·성경지도 아틀라스·원어 인터리니어
     · 관주·스플릿뷰/다단 워크벤치·다색 펜/레이저·마인드맵
     ====================================================================== */
  var V13K = QA_MODE ? 'bc.v13.v1:qa' : 'bc.v13.v1';
  var MMK = V13K + ':mm';
  /* V 기본값 보정 (v12 저장값에는 없는 새 필드) */
  (function () {
    if (V.tpl !== 'text') V.tpl = 'std';
    ['inter', 'xrefOn', 'dock'].forEach(function (k) { V[k] = !!V[k]; });
    if (V.sync === undefined) V.sync = true;
    V.layout = (V.layout === 2 || V.layout === 3) ? V.layout : 1;
    if (['k', 'r', 'b', 'y'].indexOf(V.penC) < 0) V.penC = 'r';
    if ([1, 2, 3].indexOf(V.penW) < 0) V.penW = 2;
    if (['pen', 'eraser', 'laser'].indexOf(V.penTool) < 0) V.penTool = 'pen';
    if (['bg', 'word', 'xref', 'note', 'dict', 'map'].indexOf(V.auxTab) < 0) V.auxTab = 'bg';
    if (['word', 'map', 'xref', 'note', 'dict'].indexOf(V.dockTab) < 0) V.dockTab = 'xref';
  })();
  var V13_PENDING = { tts: 0 };

  /* ---------- 레이지 그룹 편의 ---------- */
  function v13Ensure(g) {
    if (LAZY_AT[g]) return Promise.resolve();
    needGroup(g).then(function () { render({ keepScroll: true }); }, function () { });
    return null;
  }
  function v13CurIs(bid, ch) {
    var r = parseRoute();
    return r.parts[0] === 'bible' && r.parts[1] === bid && (parseInt(r.parts[2], 10) || 1) === ch;
  }
  function v13Wide() { return window.matchMedia ? window.matchMedia('(min-width:900px)').matches : window.innerWidth >= 900; }
  function v13Download(blob, name) {
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
  }
  function v13Stamp() {
    var d = new Date();
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
  }
  function v13ShortEn(desc) {
    var s = String(desc || '');
    var i = s.lastIndexOf(':--'); if (i >= 0) s = s.slice(i + 3);
    s = s.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ').split(';')[0].split(',')[0].replace(/\s+/g, ' ').trim();
    return s.length > 24 ? s.slice(0, 24) + '…' : s;
  }
  function v13NormGr(s) {
    try {
      s = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    } catch (e) { s = String(s || ''); }
    return s.replace(/ς/g, 'σ').toLowerCase().replace(/[^a-z\u03b1-\u03c9]/g, '');
  }

  /* ---------- v13.0 템플릿: 기본 ↔ 본문 중심 ---------- */
  function v13ApplyTpl() {
    var txt = V.tpl === 'text';
    document.body.classList.toggle('tpl-text', txt);
    var b = document.getElementById('tplBtn');
    if (b) {
      b.textContent = txt ? '📐 본문' : '📐 기본';
      b.classList.toggle('on', txt);
      b.setAttribute('aria-pressed', txt ? 'true' : 'false');
      b.title = txt ? '본문 중심 템플릿 (누르면 기본으로)' : '기본 템플릿 (누르면 본문 중심으로)';
    }
  }
  function v13SetTpl(t) {
    V.tpl = t === 'text' ? 'text' : 'std';
    saveV(); v13ApplyTpl();
    render({ keepScroll: true });
    toast(V.tpl === 'text' ? '본문 중심 템플릿 — 메뉴가 위로, 본문이 커집니다' : '기본 템플릿');
  }

  /* ---------- v13.0 홈 스터디 런처 허브 ---------- */
  function v13LastChapter() {
    if (S.last && byBook[S.last.b]) return { b: S.last.b, ch: Math.min(byBook[S.last.b].ch, Math.max(1, S.last.ch || 1)) };
    return null;
  }
  function v13HubHtml() {
    var t = [
      ['read', '📖', '이어 읽기', 1],
      ['tts', '🔊', '낭독 시작', 0],
      ['kjv', '🌍', 'KJV 병렬', 0],
      ['inter', '🔤', '원어 보기', 0],
      ['atlas', '🗺', '성경 지도', 0],
      ['harmony', '📊', '공관복음', 0],
      ['memory', '🎯', '암송 게임', 0],
      ['card', '🖼', '말씀카드', 0],
      ['mindmap', '🧠', '마인드맵', 0],
      ['plan', '📅', '통독 ' + COURSES.length + '종', 0]
    ];
    return '<section class="hub card" id="hub" aria-label="스터디 런처">' +
      '<div class="hub-h"><span class="hub-k">오늘의 말씀 · 스터디 런처</span>' +
      '<div class="tplsw" role="group" aria-label="화면 템플릿">' +
      '<button class="' + (V.tpl !== 'text' ? 'on' : '') + '" data-act="v13tpl" data-v="std" aria-pressed="' + (V.tpl !== 'text' ? 'true' : 'false') + '">기본</button>' +
      '<button class="' + (V.tpl === 'text' ? 'on' : '') + '" data-act="v13tpl" data-v="text" aria-pressed="' + (V.tpl === 'text' ? 'true' : 'false') + '">본문 중심</button>' +
      '</div></div>' +
      '<div class="hub-g">' + t.map(function (x) {
        return '<button class="htile' + (x[3] ? ' acc' : '') + '" data-act="v13hub" data-h="' + x[0] + '"><span class="he">' + x[1] + '</span><span class="hl">' + x[2] + '</span></button>';
      }).join('') + '</div></section>';
  }
  function v13HubGo(h) {
    var lb = v13LastChapter();
    var href = lb ? '#/bible/' + lb.b + '/' + lb.ch : '#/bible';
    if (h === 'read') { goTo(href); return; }
    if (h === 'atlas') { goTo('#/atlas'); return; }
    if (h === 'harmony') { goTo('#/harmony'); return; }
    if (h === 'memory') { goTo('#/memory'); return; }
    if (h === 'mindmap') { goTo('#/mindmap'); return; }
    if (h === 'plan') { openPlanSheet(); return; }
    if (h === 'tts') {
      var r = parseRoute();
      if (lb && r.parts[0] === 'bible' && r.parts[1] === lb.b && (parseInt(r.parts[2], 10) || 1) === lb.ch) { ttsPlay(byBook[lb.b], lb.ch, 1); return; }
      V13_PENDING.tts = 1; goTo(href); return;
    }
    if (h === 'kjv') {
      V.par = (V.par && V.par !== 'off') ? 'off' : 'vert'; saveV();
      var r2 = parseRoute();
      if (lb && r2.parts[0] === 'bible' && r2.parts[1] === lb.b && (parseInt(r2.parts[2], 10) || 1) === lb.ch) render({ keepScroll: true });
      else goTo(href);
      toast(V.par === 'off' ? 'KJV 병렬을 껐어요' : 'KJV 병렬 — 개역한글 아래에 영어 KJV를 함께 봅니다');
      return;
    }
    if (h === 'inter') {
      V.inter = true; saveV(); goTo('#/interlinear'); return;
    }
    if (h === 'card') { goTo(lb ? '#/card/' + lb.b + '/' + lb.ch + '/1' : '#/card/psa/23/1'); return; }
  }

  /* ---------- v13.0 원어 인터리니어 (읽기 화면 + 원어 탭) ---------- */
  function v13KoGloss(num, lemma) {
    var K = BC.strongsKo; if (!K) return '';
    num = strongNum(num);
    if (num.charAt(0) === 'H') { var a = K.h[String(parseInt(num.slice(1), 10))]; if (a) return a; }
    else { var g = K.g[v13NormGr(lemma)]; if (g) return g; }
    return '';
  }
  function v13EnsureKo() {
    if (BC.strongsKo) return Promise.resolve(BC.strongsKo);
    return needGroup('v13ko').then(function () { return BC.strongsKo; });
  }
  function v13IlChip(num) {
    var e = strongEntry(num); if (!e) return '';
    var ko = v13KoGloss(num, e.lemma);
    var gl = ko || v13ShortEn(e.desc);
    var he = num.charAt(0) === 'H';
    return '<button class="ilc' + (he ? '' : ' g') + '" data-act="v13strong" data-n="' + num + '" aria-label="' + esc(num + ' ' + e.lemma + ' ' + gl) + '">' +
      '<span class="ilh">' + esc(e.lemma) + '</span>' +
      '<span class="ilk' + (ko ? '' : ' en') + '">' + esc(gl) + '</span>' +
      '<span class="iln">' + num + '</span></button>';
  }
  function v13IlForVerse(bid, ch, v) {
    var raw = kjvRaw(bid, ch, v);
    if (!raw) return '';
    var toks = kjvTokens(raw), out = '';
    for (var i = 0; i < toks.length; i++) {
      var tk = toks[i]; if (tk.sp || !tk.n || !tk.n.length) continue;
      var nn = tk.n.slice(0, 2);
      for (var j = 0; j < nn.length; j++) out += v13IlChip(nn[j]);
    }
    return out;
  }
  function v13VerseNums(bid, ch) {
    var d = KJV.done[bid]; if (!d || !d.ch || !d.ch[ch - 1]) return [];
    var arr = d.ch[ch - 1], set = {};
    arr.forEach(function (raw) {
      var re = /\{([HG]\d+)\}/g, m;
      while ((m = re.exec(raw))) set[m[1]] = 1;
    });
    return Object.keys(set);
  }
  function v13LoadStrongNums(nums) {
    var files = {};
    nums.forEach(function (n) { files[strongChunkFile(n)] = 1; });
    return Promise.all(Object.keys(files).map(function (f) { return strongLoadFile(f).catch(function () { }); }));
  }
  function v13InterlinearFill(b, ch) {
    var body = document.getElementById('chapbody'); if (!body) return;
    if (!body.querySelector('.ilnote')) {
      var note = document.createElement('div'); note.className = 'ilnote'; note.id = 'ilnote';
      note.innerHTML = '🔤 <b>원어 인터리니어</b> — 절마다 히브리어/헬라어 원어 표제어와 기본 뜻을 펼칩니다. 단어 칩을 누르면 스트롱 사전이 열립니다. 한국어 기본 뜻은 <b>자동 번역·검토 전</b>(lingard09/bible-original, CC BY 4.0)이며, 뜻이 없는 단어는 Strong\'s 영어 정의를 짧게 줄여 보여 줍니다.';
      body.insertBefore(note, body.firstChild);
    }
    Promise.all([loadKjv(b).catch(function () { }), v13EnsureKo().catch(function () { })]).then(function () {
      if (!v13CurIs(b.id, ch)) return;
      var nums = v13VerseNums(b.id, ch);
      if (!nums.length) { var n0 = document.getElementById('ilnote'); if (n0) n0.textContent = '이 장의 KJV 원어 태깅을 불러오지 못했습니다.'; return; }
      return v13LoadStrongNums(nums).then(function () {
        if (!v13CurIs(b.id, ch)) return;
        var body2 = document.getElementById('chapbody'); if (!body2) return;
        Array.prototype.forEach.call(body2.querySelectorAll('.iline'), function (el) { el.remove(); });
        Array.prototype.forEach.call(body2.querySelectorAll('.vblock[data-v]'), function (vb) {
          var n = parseInt(vb.getAttribute('data-v'), 10) || 1;
          var chips = v13IlForVerse(b.id, ch, n);
          if (!chips) return;
          var div = document.createElement('div'); div.className = 'iline'; div.setAttribute('data-il', n);
          div.innerHTML = chips;
          var row = vb.querySelector('.vrow');
          if (row && row.nextSibling) vb.insertBefore(div, row.nextSibling); else vb.appendChild(div);
        });
      });
    }).catch(function () { });
  }
  function v13StrongKoHtml(k, e) {
    return '<div class="strko" data-strko="' + esc(k) + '" style="margin-top:8px;font-size:13px;line-height:1.6"></div>';
  }
  function v13FillStrongKo() {
    var els = document.querySelectorAll('[data-strko]');
    if (!els.length) return;
    v13EnsureKo().then(function () {
      Array.prototype.forEach.call(els, function (el) {
        var k = el.getAttribute('data-strko'), e = strongEntry(k); if (!e) return;
        var ko = v13KoGloss(k, e.lemma);
        if (ko) el.innerHTML = '<b style="color:var(--accent)">한국어 기본 뜻</b> · ' + esc(ko) + '<div class="v12note" style="margin-top:2px">위 한국어 기본 뜻은 Strong\'s 영어 정의를 바탕으로 자동 번역된 것으로 <b>검토 전</b>입니다(lingard09/bible-original, CC BY 4.0).</div>';
        else el.innerHTML = '<div class="v12note">이 항목에는 한국어 기본 뜻이 아직 없습니다(자동 번역 데이터 범위 밖). 아래 영어 정의를 참고하세요.</div>';
      });
    }, function () { });
  }

  /* ---------- v13.0 관주(상호참조 · TSK/CrossReferences.org CC0) ---------- */
  var XREF = { done: {}, p: {} };
  function v13LoadXref(bid) {
    if (XREF.done[bid]) return Promise.resolve(XREF.done[bid]);
    if (XREF.p[bid]) return XREF.p[bid];
    var p = fetch('./data/xref/' + bid + '.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
    }).then(function (d) { XREF.done[bid] = d; return d; }, function (e) { delete XREF.p[bid]; throw e; });
    XREF.p[bid] = p; return p;
  }
  function v13RefLabel(code) {
    var bk = BOOKS[code[0]] || {}; var ab = bk.abbr || bk.id || '';
    if (code.length === 3) return ab + ' ' + code[1] + ':' + code[2];
    if (code.length === 4) return ab + ' ' + code[1] + ':' + code[2] + '-' + code[3];
    if (code.length === 5) return ab + ' ' + code[1] + ':' + code[2] + '-' + code[3] + ':' + code[4];
    return '';
  }
  function v13XrefChip(code) {
    return '<button class="xrchip" data-act="v13xr" data-c="' + code.join(',') + '">' + esc(v13RefLabel(code)) + '</button>';
  }
  function v13XrefFill(b, ch) {
    var body = document.getElementById('chapbody'); if (!body) return;
    if (!body.querySelector('.xrnote')) {
      var note = document.createElement('div'); note.className = 'ilnote xrnote'; note.id = 'xrnote';
      note.innerHTML = '🔗 <b>관주</b> — 절마다 구약·신약 상호참조를 칩으로 붙입니다. 칩을 누르면 해당 구절 미리보기가 열립니다. <span class="xrinfo">불러오는 중…</span>';
      body.insertBefore(note, body.firstChild);
    }
    var r = parseRoute();
    var fv = parseInt(r.q && r.q.v, 10) || 0;
    v13LoadXref(b.id).then(function (map) {
      if (!v13CurIs(b.id, ch)) return;
      var body2 = document.getElementById('chapbody'); if (!body2) return;
      var info = body2.querySelector('.xrinfo'); if (info) info.textContent = '';
      Array.prototype.forEach.call(body2.querySelectorAll('.xrline'), function (el) { el.remove(); });
      Array.prototype.forEach.call(body2.querySelectorAll('.vblock[data-v]'), function (vb) {
        var n = parseInt(vb.getAttribute('data-v'), 10) || 1;
        var refs = map[ch + ':' + n]; if (!refs || !refs.length) return;
        var div = document.createElement('div'); div.className = 'xrline';
        div.innerHTML = '<span class="xrlbl">관주</span>' + refs.map(v13XrefChip).join('');
        var row = vb.querySelector('.vrow');
        if (row && row.nextSibling) vb.insertBefore(div, row.nextSibling); else vb.appendChild(div);
      });
    }, function () {
      var info = document.getElementById('xrnote');
      if (info) info.innerHTML = '🔗 <b>관주</b> — 이 권의 관주를 불러오지 못했습니다. 연결을 확인해 주세요.';
    });
  }
  function v13OpenXrefSheet(codeStr) {
    var c = String(codeStr || '').split(',').map(function (x) { return parseInt(x, 10); });
    if (c.length < 3) return;
    var bk = BOOKS[c[0]]; if (!bk) return;
    var label = v13RefLabel(c);
    var c1 = c[1], v1 = c[2], c2 = c.length === 5 ? c[3] : c1, v2 = c.length === 5 ? c[4] : (c.length === 4 ? c[3] : v1);
    openSheetRaw(sheetShell(label, '관주 · 상호참조 미리보기', '<div id="xrsheet"><div class="skel"><span class="spin"></span> 본문을 불러오는 중…</div></div>'));
    loadBook(bk).then(function (d) {
      var box = document.getElementById('xrsheet'); if (!box) return;
      var rows = '', n = 0;
      for (var cc = c1; cc <= c2 && n < 8; cc++) {
        var arr = (d.ch[cc - 1] || []);
        var from = cc === c1 ? v1 : 1, to = cc === c2 ? Math.min(v2, arr.length) : Math.min(arr.length, from + 7);
        for (var v = from; v <= to && n < 8; v++) {
          rows += '<div class="xrrow"><span class="xrn">' + cc + ':' + v + '</span><p class="serif">' + esc(arr[v - 1] || '') + '</p></div>'; n++;
        }
      }
      box.innerHTML = '<div class="xrsh">' + rows + '</div>' +
        '<p class="v12note">본문: 개역한글판(퍼블릭 도메인). 관주 배열: Treasury of Scripture Knowledge 기반 CrossReferences.org 데이터(CC0 1.0).</p>' +
        '<div class="actrow"><button class="btn primary" data-go="#/bible/' + bk.id + '/' + c1 + '?v=' + v1 + '">📖 ' + esc(bk.name + ' ' + c1 + '장 ' + v1 + '절') + '에서 열기</button></div>';
    }, function () {
      var box = document.getElementById('xrsheet'); if (box) box.innerHTML = '<div class="empty">본문을 불러오지 못했습니다.</div>';
    });
  }

  /* ---------- v13.0 성경지도 아틀라스 (OpenBible.info 좌표 CC BY 4.0 + Natural Earth) ---------- */
  var ATLAS = { mode: 'bible', route: '', step: -1, timer: null, playing: false, sel: '', vb: [1200, 150, 2500, 1450], ink: [], pen: false, inkOpen: false };
  function v13Ax(lon) { return Math.round((lon - 10) * 100); }
  function v13Ay(lat) { return Math.round((44.5 - lat) * 100); }
  function v13AtlasA() { return BC.atlas; }
  function v13PlaceById(id) { var A = BC.atlas; if (!A) return null; for (var i = 0; i < A.places.length; i++) if (A.places[i].id === id) return A.places[i]; return null; }
  function v13PlaceIdx(id) { var A = BC.atlas; if (!A) return -1; for (var i = 0; i < A.places.length; i++) if (A.places[i].id === id) return i; return -1; }
  function v13RouteById(id) { var A = BC.atlas; if (!A) return null; for (var i = 0; i < A.routes.length; i++) if (A.routes[i].id === id) return A.routes[i]; return null; }
  function v13TypeKo(t) {
    return { settlement: '성읍', region: '지역', mountain: '산', 'body of water': '물', island: '섬', hill: '언덕', garden: '동산', campsite: '진영', pool: '못', spring: '샘', well: '우물' }[t] || '지명';
  }
  function v13RingD(ring) {
    var s = '';
    for (var i = 0; i < ring.length; i++) s += (i ? 'L' : 'M') + v13Ax(ring[i][0]) + ',' + v13Ay(ring[i][1]);
    return s + 'Z';
  }
  function v13LineD(pts) {
    var s = '';
    for (var i = 0; i < pts.length; i++) s += (i ? 'L' : 'M') + v13Ax(pts[i][0]) + ',' + v13Ay(pts[i][1]);
    return s;
  }
  function v13AtlasIsMajor(pl) { return pl.n >= 45 || pl.t === 'region' || pl.t === 'mountain' || pl.t === 'body of water'; }
  function v13AtlasSvg() {
    var A = BC.atlas, vb = ATLAS.vb, s = '';
    s += '<svg id="atlas" viewBox="' + vb.join(' ') + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="성경 지도">';
    s += '<defs>' +
      '<linearGradient id="terrsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b7d6e8"/><stop offset="1" stop-color="#8fb8d0"/></linearGradient>' +
      '<linearGradient id="terrland" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stop-color="#d9d6a8"/><stop offset=".45" stop-color="#b8c48a"/><stop offset="1" stop-color="#cbb98a"/></linearGradient>' +
      '<marker id="arw" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>' +
      '</defs>';
    s += '<rect class="sea" x="-800" y="-600" width="7200" height="3600"/>';
    for (var i = 0; i < A.land.length; i++) s += '<path class="land" d="' + v13RingD(A.land[i]) + '" fill-rule="evenodd"/>';
    for (i = 0; i < A.lakes.length; i++) s += '<path class="lake" d="' + v13RingD(A.lakes[i].p) + '"/>';
    for (i = 0; i < A.rivers.length; i++) s += '<path class="river" d="' + v13LineD(A.rivers[i].p) + '"/>';
    for (i = 0; i < A.mtn.length; i++) {
      var m = A.mtn[i], cx = v13Ax(m[1]), cy = v13Ay(m[2]);
      s += '<ellipse class="mtn" cx="' + cx + '" cy="' + cy + '" rx="' + Math.round(m[3] * 100) + '" ry="' + Math.round(m[4] * 100) + '" transform="rotate(' + m[5] + ' ' + cx + ' ' + cy + ')"/>';
    }
    s += '<g id="atlasRoutes">';
    if (ATLAS.route) {
      var R = v13RouteById(ATLAS.route);
      if (R) {
        var pts = R.steps.map(function (st) { var pl = v13PlaceById(st.p); return pl ? (v13Ax(pl.lon) + ',' + v13Ay(pl.lat)) : ''; }).filter(Boolean).join(' ');
        s += '<polyline class="rr" stroke="' + R.color + '" points="' + pts + '" marker-end="url(#arw)"/>';
        R.steps.forEach(function (st, k) {
          var pl = v13PlaceById(st.p); if (!pl) return;
          s += '<circle class="rstep" cx="' + v13Ax(pl.lon) + '" cy="' + v13Ay(pl.lat) + '" r="34" fill="' + R.color + '"/>' +
            '<text class="rstnum" x="' + v13Ax(pl.lon) + '" y="' + (v13Ay(pl.lat) + 15) + '">' + (k + 1) + '</text>';
        });
      }
    }
    s += '</g><g id="atlasPlaces">';
    A.places.forEach(function (pl, idx) {
      var tier = (pl.n >= 250) ? ' top' : (pl.n >= 100 ? ' mid' : (pl.n >= 60 ? ' major' : ' minor'));
      var cls = 'pl' + tier + (pl.est ? ' est' : '') + (String(ATLAS.sel) === String(idx) ? ' sel' : '');
      if (ATLAS.route) {
        var R2 = v13RouteById(ATLAS.route), inR = false;
        if (R2) { var ids = R2.steps.map(function (x) { return x.p; }); inR = ids.indexOf(pl.id) >= 0; }
        if (!inR && v13AtlasIsMajor(pl)) cls += ' dim';
      }
      var curMark = '';
      if (ATLAS.route && ATLAS.step >= 0) {
        var R3 = v13RouteById(ATLAS.route);
        if (R3 && R3.steps[ATLAS.step] && R3.steps[ATLAS.step].p === pl.id) cls += ' cur';
      }
      s += '<g class="' + cls + '" data-pl="' + idx + '"><circle cx="' + v13Ax(pl.lon) + '" cy="' + v13Ay(pl.lat) + '" r="14"/>' +
        '<text x="' + v13Ax(pl.lon) + '" y="' + v13Ay(pl.lat) + '" dx="0.75em" dy="-0.55em">' + esc(pl.ko) + '</text></g>';
    });
    s += '</g>';
    if (BC.atlasAll) {
      s += '<g id="atlasAll">';
      BC.atlasAll.places.forEach(function (a, i) {
        s += '<g' + (String(ATLAS.sel) === ('x' + i) ? ' class="sel"' : '') + ' data-plx="' + i + '"><circle cx="' + v13Ax(a[1]) + '" cy="' + v13Ay(a[2]) + '" r="12"/></g>';
      });
      s += '</g>';
    }
    s += '</svg>';
    return s;
  }
  function v13PlaceCardHtml(pl, idx) {
    var rchips = (pl.r || []).map(function (c) {
      var bk = BOOKS[c[0]] || {};
      return '<button class="rchip" data-go="#/bible/' + bk.id + '/' + c[1] + '?v=' + c[2] + '">' + esc(v13RefLabel(c.slice(0, 3))) + '</button>';
    }).join('');
    return '<div class="ach"><b>' + esc(pl.ko) + '</b><span>' + esc(pl.en) + '</span>' + (pl.est ? '<span class="aest">추정 위치</span>' : '') + '</div>' +
      '<div class="ameta">' + esc(v13TypeKo(pl.t)) + (pl.mod ? ' · 현재 지명 <b>' + esc(pl.mod) + '</b>' : '') + ' · ' + pl.lat.toFixed(2) + '°N ' + pl.lon.toFixed(2) + '°E · 성경 출현 ' + Number(pl.n || 0).toLocaleString() + '회</div>' +
      '<p>' + esc(pl.d) + '</p>' +
      (rchips ? '<div class="arefs">' + rchips + '</div>' : '') +
      '<div class="adict" id="atlasdict">사전 항목(이스턴·스미스)을 찾는 중…</div>' +
      '<div class="arefs"><button class="rchip" data-act="v13apick" data-i="' + idx + '">🗺 지도에서 보기</button>' +
      '<button class="rchip" data-act="v13mapmm" data-i="' + idx + '">🧠 마인드맵에 넣기</button></div>';
  }
  function v13AtlasCardHtml() {
    var A = BC.atlas; if (!A) return '';
    if (ATLAS.route && ATLAS.step >= 0) {
      var R = v13RouteById(ATLAS.route); var st = R && R.steps[ATLAS.step];
      if (st) {
        var pl = v13PlaceById(st.p);
        if (pl) {
          return '<div class="ach"><b>' + (ATLAS.step + 1) + '. ' + esc(pl.ko) + '</b><span>' + esc(R.name) + ' · ' + (ATLAS.step + 1) + '/' + R.steps.length + '</span></div>' +
            '<p>' + esc(st.note) + '</p>' +
            '<div class="ameta">' + esc(pl.en) + (pl.est ? ' · 추정 위치' : '') + ' · ' + pl.lat.toFixed(2) + '°N ' + pl.lon.toFixed(2) + '°E</div>' +
            '<div class="arefs">' + (pl.r || []).map(function (c) { var bk = BOOKS[c[0]] || {}; return '<button class="rchip" data-go="#/bible/' + bk.id + '/' + c[1] + '?v=' + c[2] + '">' + esc(v13RefLabel(c.slice(0, 3))) + '</button>'; }).join('') + '</div>';
        }
      }
    }
    if (String(ATLAS.sel).charAt(0) === 'x') {
      var xp = v13AtlasAllPlace(parseInt(String(ATLAS.sel).slice(1), 10));
      if (xp) return v13PlaceCardHtml(xp, ATLAS.sel);
    }
    if (ATLAS.sel !== '') {
      var pl2 = A.places[parseInt(ATLAS.sel, 10)];
      if (pl2) return v13PlaceCardHtml(pl2, parseInt(ATLAS.sel, 10));
    }
    return '지도의 <b>지명</b>을 누르거나 위에서 검색하면 설명·관련 구절·사전이 여기에 표시됩니다. 여정을 고르고 <b>▶ 따라가기</b>를 누르면 한 거점씩 따라갑니다.';
  }
  function v13AtlasRoutePanelHtml() {
    var R = ATLAS.route ? v13RouteById(ATLAS.route) : null;
    if (!R) return '';
    var steps = R.steps.map(function (s, i) {
      var pl = v13PlaceById(s.p);
      return '<button class="astep' + (ATLAS.step === i ? ' on' : '') + (ATLAS.step > i ? ' done' : '') + '" data-act="v13astep" data-i="' + i + '">' +
        '<span class="an">' + (i + 1) + '</span><span class="an2"><span class="ap">' + esc(pl ? pl.ko : s.p) + '</span>' + esc(s.note) + '</span></button>';
    }).join('');
    return '<div class="atlascard routecard"><div class="ach"><b>' + esc(R.name) + '</b><span>' + esc(R.who) + '</span></div><p>' + esc(R.desc) + '</p>' +
      '<div class="followbar"><button class="btn primary" data-act="v13afollow" id="followBtn">' + (ATLAS.playing ? '⏸ 멈추기' : '▶ 따라가기') + '</button>' +
      '<button class="btn" data-act="v13aroute" data-r="">여정 닫기</button></div></div>' +
      '<div class="atlassteps" id="atlassteps">' + steps + '</div>';
  }
  function v13AtlasView() {
    if (!BC.atlas) {
      v13Ensure('v13atlas');
      return headBlock({ back: '#/bg', kicker: '스터디 · 성경 지도', title: '🗺 성경지도 아틀라스', sub: '지명 91곳 · 여정 7개' }) +
        '<div class="skel" style="padding:40px 16px;text-align:center"><span class="spin"></span> 성경지도 데이터를 불러오는 중…</div>';
    }
    var A = BC.atlas;
    if (!BC.atlasAll) v13Ensure('v13atlasall');
    var parts = parseRoute().parts;
    if (parts[1] !== undefined && parts[1] !== '') {
      var ix = parseInt(parts[1], 10);
      if (ix >= 0 && ix < A.places.length) { ATLAS.sel = String(ix); ATLAS.route = ''; ATLAS.step = -1; }
    }
    var modes = [['bible', '📜 성경 지도'], ['terrain', '⛰ 지형도'], ['mono', '⬛ 단색 지도']];
    var html = headBlock({ back: '#/bg', kicker: '스터디 · 성경 지도', title: '🗺 성경지도 아틀라스', sub: '지명 ' + (A.places.length + (BC.atlasAll ? BC.atlasAll.places.length : 0)) + '곳 · 여정 ' + A.routes.length + '개 · 확대·축소·드래그 지원' });
    html += '<div class="atlas-tools">' +
      '<div class="chips" role="group" aria-label="지도 모드">' + modes.map(function (m) {
        return '<button class="chip' + (ATLAS.mode === m[0] ? ' on' : '') + '" data-act="v13amode" data-m="' + m[0] + '">' + m[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="chips routechips" role="group" aria-label="여정 따라가기">' + A.routes.map(function (r) {
        return '<button class="chip' + (ATLAS.route === r.id ? ' on' : '') + '" data-act="v13aroute" data-r="' + r.id + '">' + esc(r.name) + '</button>';
      }).join('') + '</div></div>';
    html += '<div class="atlas-search"><input id="atlasq" type="search" inputmode="search" autocomplete="off" placeholder="지명 검색 (한글·영어: 하란, Haran, 예루살렘)" aria-label="지명 검색"><div class="atlasres" id="atlasres"></div></div>';
    html += '<div class="atlaswrap mode-' + ATLAS.mode + (ATLAS.pen ? ' pen' : '') + '" id="atlaswrap">' +
      v13AtlasSvg() +
      '<svg class="atlasink" id="atlasink" viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg>' +
      '<div class="atlas-ctrl">' +
      '<button data-act="v13az" data-d="in" aria-label="확대">＋</button>' +
      '<button data-act="v13az" data-d="out" aria-label="축소">－</button>' +
      '<button data-act="v13az" data-d="reset" aria-label="전체 보기" title="전체 보기">⤢</button>' +
      '<button data-act="v13apen" id="apenBtn" class="' + (ATLAS.pen ? 'on' : '') + '" aria-label="지도 위 펜">✏️</button>' +
      (ATLAS.pen ? '<button data-act="v13ainkclear" aria-label="지도 펜 지우기">🧽</button>' : '') +
      '</div>' +
      '<div class="atlas-legend">비교: 축척 미표시 · 지명 좌표 OpenBible.info(CC BY 4.0) · 지형 Natural Earth<br>‘추정 위치’ = 학계에 이견이 있는 지명</div>' +
      '</div>';
    html += '<div class="atlascard' + (ATLAS.route && ATLAS.step >= 0 || ATLAS.sel !== '' ? '' : ' empty') + '" id="atlascard">' + v13AtlasCardHtml() + '</div>';
    html += '<div id="atlasroute">' + v13AtlasRoutePanelHtml() + '</div>';
    html += '<div class="src"><b>출처</b> ' + esc(A.src) + '</div>';
    return html;
  }
  function v13AtlasStop() {
    if (ATLAS.timer) { clearTimeout(ATLAS.timer); ATLAS.timer = null; }
    ATLAS.playing = false;
  }
  function v13AtlasApplyVB(svg, vb) {
    ATLAS.vb = vb;
    if (svg) {
      svg.setAttribute('viewBox', vb.join(' '));
      var rw = svg.getBoundingClientRect().width || 360;
      var lbl = Math.max(9, Math.min(95, Math.round(11 * vb[2] / rw)));
      svg.style.setProperty('--lbl', lbl + 'px');
      var pr = Math.max(1.0, 4.4 * vb[2] / rw), prAll = Math.max(0.4, 1.7 * vb[2] / rw);
      Array.prototype.forEach.call(svg.querySelectorAll('.pl circle'), function (c) {
        var rr = c.parentNode.classList.contains('sel') ? pr * 1.45 : pr;
        c.setAttribute('r', rr.toFixed(2));
        c.setAttribute('stroke-width', Math.max(0.3, rr * 0.22).toFixed(2));
      });
      Array.prototype.forEach.call(svg.querySelectorAll('#atlasAll circle'), function (c) {
        c.setAttribute('r', prAll.toFixed(2));
        c.setAttribute('stroke-width', Math.max(0.15, prAll * 0.28).toFixed(2));
      });
    }
    var wrap = document.getElementById('atlaswrap');
    if (wrap) { wrap.classList.toggle('zoomed', vb[2] < 1700); wrap.classList.toggle('deep', vb[2] < 300); }
  }
  function v13AtlasSvgEl() { return document.getElementById('atlas'); }
  function v13AtlasPanTo(lon, lat, w, h) {
    var vb = [v13Ax(lon) - w / 2, v13Ay(lat) - h / 2, w, h];
    v13AtlasApplyVB(v13AtlasSvgEl(), vb);
  }
  function v13AtlasSelect(idx) {
    var A = BC.atlas; if (!A) return;
    var pl = A.places[idx]; if (!pl) return;
    ATLAS.sel = String(idx);
    var svg = v13AtlasSvgEl();
    if (svg) {
      Array.prototype.forEach.call(svg.querySelectorAll('.pl'), function (g) { g.classList.toggle('sel', g.getAttribute('data-pl') === String(idx)); });
    }
    v13AtlasPanTo(pl.lon, pl.lat, 260, 180);
    var rs2 = document.getElementById('atlasres'); if (rs2) { rs2.classList.remove('on'); rs2.innerHTML = ''; }
    var card = document.getElementById('atlascard');
    if (card) { card.classList.remove('empty'); card.innerHTML = v13PlaceCardHtml(pl, idx); v13AtlasDict(pl, idx); }
  }
  function v13AtlasDict(pl, idx) {
    var host = document.getElementById('atlasdict'); if (!host) return;
    var names = (pl.dk && pl.dk.length ? pl.dk : [pl.en]).map(function (s) { return String(s).toLowerCase(); });
    loadDictIdx().then(function (idxArr) {
      var hit = null;
      for (var i = 0; i < idxArr.length && !hit; i++) {
        var nm = String(idxArr[i][0]).toLowerCase();
        for (var j = 0; j < names.length; j++) if (nm === names[j]) { hit = idxArr[i]; break; }
      }
      if (!hit) { for (var i2 = 0; i2 < idxArr.length && !hit; i2++) { var nm2 = String(idxArr[i2][0]).toLowerCase(); for (var j2 = 0; j2 < names.length; j2++) if (nm2.indexOf(names[j2]) === 0) { hit = idxArr[i2]; break; } } }
      if (!hit) { host.innerHTML = '<b>성경 사전</b> · 이 지명의 이스턴·스미스 사전 표제어가 없습니다.'; return; }
      return loadDictLetter(hit[1]).then(function (map) {
        var h2 = document.getElementById('atlasdict'); if (!h2) return;
        var e = map[hit[0]] || {}, txt = (e[0] || e[1] || '').replace(/\s+/g, ' ');
        if (txt.length > 330) txt = txt.slice(0, 330) + '…';
        h2.innerHTML = '<b>성경 사전 · ' + esc(hit[0]) + '</b> (' + (e[0] ? '이스턴 1897' : '') + (e[0] && e[1] ? ' · ' : '') + (e[1] ? '스미스 1863' : '') + ')' +
          '<div class="adbody">' + esc(txt) + '</div>' +
          '<button class="rchip" data-go="#/dict/' + encodeURIComponent(hit[0]) + '">📚 사전 항목 전체 보기 ›</button>';
      });
    }).catch(function () { });
  }
  function v13AtlasStepShow(i) {
    var R = v13RouteById(ATLAS.route); if (!R) return;
    if (i >= R.steps.length) { v13AtlasStop(); var fb = document.getElementById('followBtn'); if (fb) fb.textContent = '▶ 다시 따라가기'; return; }
    ATLAS.step = i;
    var st = R.steps[i], pl = v13PlaceById(st.p);
    if (pl) v13AtlasPanTo(pl.lon, pl.lat, 520, 340);
    var svg = v13AtlasSvgEl();
    if (svg) Array.prototype.forEach.call(svg.querySelectorAll('.pl'), function (g) { g.classList.toggle('cur', g.getAttribute('data-pl') === String(v13PlaceIdx(st.p))); });
    Array.prototype.forEach.call(document.querySelectorAll('#atlassteps .astep'), function (b, k) { b.classList.toggle('on', k === i); b.classList.toggle('done', k < i); });
    var card = document.getElementById('atlascard');
    if (card) { card.classList.remove('empty'); card.innerHTML = v13AtlasCardHtml(); }
    if (ATLAS.playing) {
      ATLAS.timer = setTimeout(function () {
        if (!ATLAS.playing) return;
        if (ATLAS.step + 1 >= R.steps.length) { ATLAS.playing = false; ATLAS.timer = null; var fb2 = document.getElementById('followBtn'); if (fb2) fb2.textContent = '▶ 처음부터 다시'; }
        else v13AtlasStepShow(ATLAS.step + 1);
      }, 2300);
    }
  }
  function v13AtlasMount() {
    var svg = v13AtlasSvgEl(); if (!svg) return;
    var drag = null;
    function toVB(e) {
      var r = svg.getBoundingClientRect();
      // preserveAspectRatio meet 보정
      var vb = ATLAS.vb.slice();
      var sc = Math.min(r.width / vb[2], r.height / vb[3]);
      var ox = (r.width - vb[2] * sc) / 2, oy = (r.height - vb[3] * sc) / 2;
      return { sc: sc, ox: ox, oy: oy, r: r };
    }
    v13AtlasApplyVB(svg, ATLAS.vb);
    svg.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, vb: ATLAS.vb.slice(), moved: false, g: toVB(e) };
      try { svg.setPointerCapture(e.pointerId); } catch (er) { }
    });
    svg.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      drag.moved = true;
      var vb = drag.vb.slice();
      vb[0] = drag.vb[0] - dx / drag.g.sc; vb[1] = drag.vb[1] - dy / drag.g.sc;
      v13AtlasApplyVB(svg, vb);
    });
    function endDrag(e) { if (drag && drag.moved) { suppressClick = true; setTimeout(function () { suppressClick = false; }, 60); } drag = null; }
    svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var g = toVB(e), r = g.r;
      var px = (e.clientX - r.left - g.ox) / g.sc + ATLAS.vb[0];
      var py = (e.clientY - r.top - g.oy) / g.sc + ATLAS.vb[1];
      var f = e.deltaY > 0 ? 1.18 : 1 / 1.18;
      var w = Math.max(200, Math.min(4300, ATLAS.vb[2] * f)), h = ATLAS.vb[3] * f;
      var vb = [px - (px - ATLAS.vb[0]) * f, py - (py - ATLAS.vb[1]) * f, w, h];
      v13AtlasApplyVB(svg, vb);
    }, { passive: false });
    /* 지도 위 펜 */
    var ink = document.getElementById('atlasink');
    if (ink) {
      function drawInk() {
        ink.innerHTML = ATLAS.ink.map(function (st) { return '<polyline points="' + st.map(function (p) { return p[0] + ',' + p[1]; }).join(' ') + '" fill="none" stroke="#d23b2f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'; }).join('');
      }
      drawInk();
      var cur = null;
      function ip(e) { var r = ink.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 1000), Math.round((e.clientY - r.top) / r.height * 1000)]; }
      ink.addEventListener('pointerdown', function (e) {
        if (!ATLAS.pen) return; e.preventDefault();
        cur = [ip(e)]; ATLAS.ink.push(cur);
        try { ink.setPointerCapture(e.pointerId); } catch (er) { }
        drawInk();
      });
      ink.addEventListener('pointermove', function (e) { if (!cur) return; e.preventDefault(); cur.push(ip(e)); drawInk(); });
      function iend() { cur = null; }
      ink.addEventListener('pointerup', iend); ink.addEventListener('pointercancel', iend);
    }
  }
  var suppressClick = false;

  /* ---------- v13.0 스플릿뷰 · 다단 워크벤치 + 모바일 도크 ---------- */
  var WB2 = { kind: 'kjv', b: '', ch: 0 };
  var AUXQ = '';
  function v13MainChapter() {
    var r = parseRoute();
    if (r.parts[0] !== 'bible' || !byBook[r.parts[1]] || !r.parts[2]) return null;
    var b = byBook[r.parts[1]];
    return { b: b, ch: Math.min(b.ch, Math.max(1, parseInt(r.parts[2], 10) || 1)) };
  }
  function v13BuildWB(b, ch) {
    var view = document.getElementById('view'); if (!view || document.getElementById('wb')) return;
    var wb = document.createElement('div'); wb.id = 'wb'; wb.className = 'wb wb-' + V.layout;
    var main = document.createElement('div'); main.className = 'wb-main';
    while (view.firstChild) main.appendChild(view.firstChild);
    wb.appendChild(main);
    if (V.layout >= 2) { var s2 = document.createElement('div'); s2.className = 'wb-side'; s2.id = 'wbside2'; wb.appendChild(s2); }
    if (V.layout >= 3) { var s3 = document.createElement('div'); s3.className = 'wb-side'; s3.id = 'wbside3'; wb.appendChild(s3); }
    view.appendChild(wb);
    if (V.layout >= 2) v13FillSide2(b, ch);
    if (V.layout >= 3) v13FillSide3(b, ch);
  }
  function v13ChOpts(n, sel) {
    var s = '';
    for (var i = 1; i <= n; i++) s += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + i + '장</option>';
    return s;
  }
  function v13FillSide2(mainB, mainCh) {
    var host = document.getElementById('wbside2'); if (!host) return;
    var sync = V.sync !== false;
    var cur = sync ? { kind: (WB2.kind === 'px' ? 'px' : 'kjv'), b: mainB.id, ch: mainCh } : { kind: WB2.kind, b: WB2.b || mainB.id, ch: WB2.ch || mainCh };
    var bk = byBook[cur.b] || mainB;
    host.innerHTML = '<div class="pane pane2"><div class="panehd"><b>병렬 성경</b>' +
      '<select id="wb2book" aria-label="병렬 성경 책">' +
      '<option value="kjv"' + (cur.kind === 'kjv' ? ' selected' : '') + '>KJV · 같은 장</option>' +
      '<option value="px"' + (cur.kind === 'px' ? ' selected' : '') + '>PLAY X · 같은 장</option>' +
      BOOKS.map(function (x) { return '<option value="' + x.id + '"' + (cur.kind === 'ko' && cur.b === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') +
      '</select>' +
      '<select id="wb2ch" aria-label="병렬 성경 장"' + ((cur.kind === 'kjv' || cur.kind === 'px') ? ' disabled' : '') + '>' + v13ChOpts(bk.ch, cur.ch) + '</select>' +
      '<button class="mini' + (sync ? ' on' : '') + '" data-act="v13sync">' + (sync ? '🔗 함께 넘기기' : '🔓 따로 넘기기') + '</button></div>' +
      '<div class="panebody" id="wb2body"><div class="skel"><span class="spin"></span> 불러오는 중…</div></div></div>';
    v13LoadSide2(host, cur, bk);
  }
  function v13LoadSide2(host, cur, bk) {
    var box = host.querySelector('#wb2body'); if (!box) return;
    if (cur.kind === 'px') {
      v13LoadPx(byBook[cur.b] || bk).then(function (d) {
        var boxp = document.getElementById('wb2body'); if (!boxp) return;
        var arrp = (d.ch && d.ch[cur.ch - 1]) || [];
        if (!arrp.length) { boxp.innerHTML = '<div class="empty">본문이 없습니다.</div>'; return; }
        boxp.innerHTML = arrp.map(function (t, i) { return '<div class="s2v ko"><i>' + (i + 1) + '</i><span>' + esc(t) + '</span></div>'; }).join('') +
          '<div class="v12note">PLAY X 번역(플레이엑스) · 번역: 김무송 · CC BY 4.0</div>';
      }, function () { var bp = document.getElementById('wb2body'); if (bp) bp.innerHTML = '<div class="empty">불러오지 못했습니다.</div>'; });
      return;
    }
    if (cur.kind === 'kjv') {
      loadKjv(byBook[cur.b] || bk).then(function (d) {
        var box2 = document.getElementById('wb2body'); if (!box2) return;
        var arr = (d.ch && d.ch[cur.ch - 1]) || [];
        if (!arr.length) { box2.innerHTML = '<div class="empty">본문이 없습니다.</div>'; return; }
        box2.innerHTML = arr.map(function (t, i) { return '<div class="s2v"><i>' + (i + 1) + '</i><span>' + esc(kjvPlain(t)) + '</span></div>'; }).join('') +
          '<div class="v12note">KJV(1769, 공개 도메인) · 개역한글과 절 구분이 다른 장은 순서대로 맞춰 보여 줍니다.</div>';
      }, function () { var b2 = document.getElementById('wb2body'); if (b2) b2.innerHTML = '<div class="empty">불러오지 못했습니다.</div>'; });
    } else {
      var b = byBook[cur.b] || bk;
      loadBook(b).then(function (d) {
        var box2 = document.getElementById('wb2body'); if (!box2) return;
        var arr = (d.ch && d.ch[cur.ch - 1]) || [];
        box2.innerHTML = '<div class="v12note" style="margin:0 0 6px">' + esc(b.name + ' ' + cur.ch + '장 · 개역한글판') + '</div>' +
          arr.map(function (t, i) { return '<div class="s2v ko"><i>' + (i + 1) + '</i><span>' + esc(t) + '</span></div>'; }).join('');
      }, function () { var b2 = document.getElementById('wb2body'); if (b2) b2.innerHTML = '<div class="empty">불러오지 못했습니다.</div>'; });
    }
  }
  function v13RefreshWB() {
    var mc = v13MainChapter(); if (!mc) return;
    if (V.layout >= 2) v13FillSide2(mc.b, mc.ch);
    if (V.layout >= 3) v13FillSide3(mc.b, mc.ch);
  }
  function v13FillSide3(b, ch) {
    var host = document.getElementById('wbside3'); if (!host) return;
    var tabs = [['bg', '배경'], ['word', '원어'], ['xref', '관주'], ['note', '노트'], ['dict', '사전'], ['map', '지도']];
    host.innerHTML = '<div class="pane pane3"><div class="panehd"><b>보조 패널</b></div>' +
      '<div class="auxtabs" role="tablist">' + tabs.map(function (t) {
        return '<button class="' + (V.auxTab === t[0] ? 'on' : '') + '" data-act="v13aux" data-t="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div><div class="panebody" id="auxbody"></div></div>';
    v13AuxFill(document.getElementById('auxbody'), b, ch, V.auxTab);
  }
  function v13BuildDock(b, ch) {
    var view = document.getElementById('view'); if (!view) return;
    var old = document.getElementById('dock'); if (old) old.remove();
    var tabs = [['word', '🔤 원어'], ['xref', '🔗 관주'], ['note', '📝 노트'], ['dict', '📚 사전'], ['map', '🗺 지도']];
    var dock = document.createElement('div'); dock.id = 'dock'; dock.className = 'dock';
    dock.innerHTML = '<div class="dockhd"><span class="dt">분할 도크</span>' + tabs.map(function (t) {
      return '<button class="tab' + (V.dockTab === t[0] ? ' on' : '') + '" data-act="v13docktab" data-t="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '<button class="dx" data-act="v13dock" aria-label="분할 닫기">✕</button></div>' +
      '<div class="dockbody" id="dockbody"></div>';
    document.body.appendChild(dock);
    v13AuxFill(document.getElementById('dockbody'), b, ch, V.dockTab);
    syncBarHeight();
  }
  function v13AuxFill(el, b, ch, tab) {
    if (!el) return;
    if (tab === 'bg') {
      loadIntro(b).then(function () {
        var it = introOf(b, ch);
        if (!it) { el.innerHTML = '<div class="empty">장 배경이 없습니다.</div>'; return; }
        el.innerHTML = '<div class="v12note" style="margin:0 0 6px"><b>' + esc(b.name + ' ' + ch + '장') + '</b> 한눈에</div>' +
          '<div class="auxrow"><span class="axt"><b>주요 내용</b><br>' + esc(it.s) + '</span></div>' +
          '<div class="auxrow"><span class="axt"><b>시대·지리·문화 배경</b><br>' + esc(it.g) + '</span></div>' +
          '<div class="auxrow"><span class="axt"><b>읽기 포인트</b><br>' + esc(it.p) + '</span></div>';
      }, function () { el.innerHTML = '<div class="empty">배경을 불러오지 못했습니다.</div>'; });
      return;
    }
    if (tab === 'note') {
      var map = noteByVerse(b.id, ch), keys = Object.keys(map).map(Number).sort(function (x, y) { return x - y; });
      if (!keys.length) { el.innerHTML = '<div class="empty">이 장에 남긴 묵상 노트가 없습니다.</div>'; return; }
      el.innerHTML = '<div class="auxlist">' + keys.map(function (n) {
        return map[n].map(function (nt) {
          return '<div class="auxrow"><span class="axn">' + n + '</span><span class="axt"><b>' + esc(nt.title || '제목 없음') + '</b><br>' + esc(nt.body || '') +
            ' <button class="rchip" data-go="#/edit/' + esc(nt.id) + '">✎ 수정</button></span></div>';
        }).join('');
      }).join('') + '</div>';
      return;
    }
    if (tab === 'dict') {
      el.innerHTML = '<div class="search" style="margin:0 0 6px"><span class="ic">🔍</span><input id="auxdictq" type="search" autocomplete="off" placeholder="사전 표제어 검색 (영어: Grace, Jerusalem)" value="' + esc(AUXQ) + '"></div><div id="auxdictlist"><div class="v12note">이스턴(1897)·스미스(1863) 성경사전 5,835 표제어</div></div>';
      if (AUXQ) v13AuxDictList();
      return;
    }
    if (tab === 'map') {
      el.innerHTML = '<div class="v12note" style="margin:0 0 6px">성경지도 아틀라스 — <b>' + esc(b.name) + '</b> 관련 지명을 지도에서 봅니다.</div>' +
        '<div class="auxmap" id="auxmap" style="border:1px solid var(--line);border-radius:10px;overflow:hidden"></div>' +
        '<div class="actrow" style="margin-top:6px"><button class="btn primary" data-go="#/atlas">🗺 아틀라스 전체 열기</button></div>';
      loadAtlasForMap(function () {
        var host = document.getElementById('auxmap'); if (!host) return;
        host.innerHTML = v13MiniMapSvg();
        host.querySelectorAll('[data-mp]').forEach ? Array.prototype.forEach.call(host.querySelectorAll('[data-mp]'), function (g) {
          g.addEventListener('click', function () { goTo('#/atlas/' + g.getAttribute('data-mp')); });
        }) : null;
      });
      return;
    }
    if (tab === 'word') {
      el.innerHTML = '<div class="skel"><span class="spin"></span> 원어를 불러오는 중…</div>';
      Promise.all([loadKjv(b).catch(function () { }), v13EnsureKo().catch(function () { })]).then(function () {
        if (el.getAttribute('data-dead')) return;
        var nums = v13VerseNums(b.id, ch);
        if (!nums.length) { el.innerHTML = '<div class="empty">원어 태깅을 불러오지 못했습니다.</div>'; return; }
        return v13LoadStrongNums(nums).then(function () {
          var html = '<div class="v12note" style="margin:0 0 6px">절별 원어 표제어 · 한국어 기본 뜻은 <b>자동 번역·검토 전</b>(lingard09/bible-original, CC BY 4.0)</div><div class="auxlist">';
          Array.prototype.forEach.call([], function () { });
          var n = (BB.done[b.id] && BB.done[b.id].ch && BB.done[b.id].ch[ch - 1]) ? BB.done[b.id].ch[ch - 1].length : 0;
          for (var v = 1; v <= n; v++) {
            var chips = v13IlForVerse(b.id, ch, v); if (!chips) continue;
            html += '<div class="auxrow"><span class="axn">' + v + '</span><span class="axt">' + chips + '</span></div>';
          }
          html += '</div>';
          el.innerHTML = html;
        });
      }).catch(function () { });
      return;
    }
    if (tab === 'xref') {
      el.innerHTML = '<div class="skel"><span class="spin"></span> 관주를 불러오는 중…</div>';
      v13LoadXref(b.id).then(function (map) {
        var html = '<div class="v12note" style="margin:0 0 6px">장 전체 관주 — 누르면 구절 미리보기 · TSK/CrossReferences.org(CC0)</div><div class="auxlist">';
        var n = (BB.done[b.id] && BB.done[b.id].ch && BB.done[b.id].ch[ch - 1]) ? BB.done[b.id].ch[ch - 1].length : 0;
        for (var v = 1; v <= n; v++) {
          var refs = map[ch + ':' + v]; if (!refs || !refs.length) continue;
          html += '<div class="auxrow"><span class="axn">' + v + '</span><span class="axt">' + refs.map(v13XrefChip).join('') + '</span></div>';
        }
        html += '</div>';
        el.innerHTML = html;
      }, function () { el.innerHTML = '<div class="empty">관주를 불러오지 못했습니다.</div>'; });
      return;
    }
  }
  function v13AuxDictList() {
    var box = document.getElementById('auxdictlist'); if (!box) return;
    loadDictIdx().then(function (idx) {
      var q = String(AUXQ || '').trim().toLowerCase();
      if (!q) { box.innerHTML = '<div class="v12note">표제어를 입력하세요.</div>'; return; }
      var hits = idx.filter(function (e) { return String(e[0]).toLowerCase().indexOf(q) >= 0; }).slice(0, 24);
      box.innerHTML = hits.length ? '<div class="auxlist">' + hits.map(function (e) {
        return '<button class="item" data-go="#/dict/' + encodeURIComponent(e[0]) + '"><span class="b"><span class="t">' + esc(e[0]) + '</span><span class="s">' + esc(e[3] || '') + '</span></span></button>';
      }).join('') + '</div>' : '<div class="empty">‘' + esc(AUXQ) + '’ 표제어가 없습니다.</div>';
    }, function () { box.innerHTML = '<div class="empty">사전 색인을 불러오지 못했습니다.</div>'; });
  }
  function loadAtlasForMap(cb) {
    if (BC.atlas) { cb(); return; }
    needGroup('v13atlas').then(cb, function () { });
  }
  function v13MiniMapSvg() {
    var A = BC.atlas; if (!A) return '<div class="empty">지도를 불러오지 못했습니다.</div>';
    var vb = [2150, 820, 1100, 800];
    var s = '<svg viewBox="' + vb.join(' ') + '" style="width:100%;display:block;background:#dfe9ee" aria-label="지역 미니 지도">';
    s += '<rect x="1500" y="0" width="2000" height="1900" fill="#cfe2ec"/>';
    A.land.forEach(function (r) { s += '<path d="' + v13RingD(r) + '" fill="#efe2c6" stroke="#c9b48c" stroke-width="6" fill-rule="evenodd"/>'; });
    A.lakes.forEach(function (l) { s += '<path d="' + v13RingD(l.p) + '" fill="#cfe2ec" stroke="#8fb4c9" stroke-width="4"/>'; });
    A.rivers.forEach(function (rv) { s += '<path d="' + v13LineD(rv.p) + '" fill="none" stroke="#7fa9c4" stroke-width="9" stroke-linecap="round"/>'; });
    A.places.forEach(function (pl, i) {
      var x = v13Ax(pl.lon), y = v13Ay(pl.lat);
      if (x < vb[0] || x > vb[0] + vb[2] || y < vb[1] || y > vb[1] + vb[3]) return;
      if (!v13AtlasIsMajor(pl) && pl.n < 20) return;
      s += '<g data-mp="' + i + '" style="cursor:pointer"><circle cx="' + x + '" cy="' + y + '" r="14" fill="#8a5a2b" stroke="#fffdf8" stroke-width="6"/>' +
        '<text x="' + (x + 18) + '" y="' + (y - 12) + '" font-size="42" font-weight="700" fill="#3b2c1b" paint-order="stroke" stroke="#fffdf8" stroke-width="10" style="pointer-events:none">' + esc(pl.ko) + '</text></g>';
    });
    return s + '</svg>';
  }
  function v13AuxCurrent() {
    var mc = v13MainChapter(); if (!mc) return;
    if (V.layout >= 3) { var host = document.getElementById('auxbody'); if (host) v13AuxFill(host, mc.b, mc.ch, V.auxTab); }
    if (V.dock) { var db = document.getElementById('dockbody'); if (db) v13AuxFill(db, mc.b, mc.ch, V.dockTab); }
  }

  /* ---------- v13.0 펜슬 업그레이드: 다색·굵기·지우개·실행 취소·레이저 포인터 ---------- */
  var PENC = { k: '#1f1b16', r: '#d23b2f', b: '#2f5fd0', y: '#f2c400' };
  var PENW = { 1: 1.8, 2: 2.8, 3: 4.2 };
  function v13PencilRow() {
    if (!V.pencil) return '';
    var tool = V.penTool || 'pen', col = V.penC || 'r', w = V.penW || 2;
    return '<div class="pencilrow" id="pencilrow">' +
      '<button class="ptool' + (tool === 'pen' ? ' on' : '') + '" data-act="v13pentool" data-t="pen">✏️ 펜</button>' +
      '<button class="ptool' + (tool === 'eraser' ? ' on' : '') + '" data-act="v13pentool" data-t="eraser">🧽 지우개</button>' +
      '<button class="ptool' + (tool === 'laser' ? ' on' : '') + '" data-act="v13pentool" data-t="laser">✨ 레이저</button>' +
      '<span class="psep"></span>' +
      ['k', 'r', 'b', 'y'].map(function (c) { return '<button class="psw ' + c + (col === c ? ' on' : '') + '" data-act="v13penc" data-c="' + c + '" aria-label="펜 색 ' + c + '"></button>'; }).join('') +
      '<span class="psep"></span>' +
      [1, 2, 3].map(function (n) { return '<button class="pwbtn' + (w === n ? ' on' : '') + '" data-act="v13penw" data-w="' + n + '">' + ['', '얇게', '보통', '굵게'][n] + '</button>'; }).join('') +
      '<span class="psep"></span>' +
      '<button class="pwbtn" data-act="v13penundo">↩ 실행 취소</button>' +
      '<button class="pwbtn" data-act="v13penclear">모두 지우기</button>' +
      '<span class="pstat">' + (tool === 'laser' ? '✨ 레이저 포인터 — 손을 따라 발광선이 그려지고 1.8초 뒤 서서히 사라집니다 (저장 안 함)' :
        tool === 'eraser' ? '🧽 지우개 — 문지른 펜 선을 지웁니다' : '✏️ 펜 — 본문 위에 씁니다(스크롤은 끄고 사용). 색·굵기 선택, 스크롤해도 표시 유지') + '</span></div>';
  }
  function v13PencilInit(b, ch) {
    var art = document.getElementById('chapbody'); if (!art) return;
    var old = document.getElementById('penc'); if (old) old.remove();
    if (!V.pencil) return;
    if (!art.style.position) art.style.position = 'relative';
    var cv = document.createElement('canvas'); cv.id = 'penc'; cv.className = 'penc';
    cv.width = art.offsetWidth; cv.height = Math.max(art.offsetHeight, art.scrollHeight);
    cv.style.height = cv.height + 'px';
    art.appendChild(cv);
    var all = pencilLoadAll();
    var raw = all[b.id + ':' + ch] || [];
    var strokes = raw.map(function (st) {
      if (Array.isArray(st)) return { c: 'r', w: 2, p: st.map(function (q) { return [q[0], q[1]]; }) };
      return { c: st.c || 'r', w: st.w || 2, p: (st.p || []).map(function (q) { return [q[0], q[1]]; }) };
    });
    var laser = [], laserRaf = 0, drawing = false, mode = '', cur = null;
    function drawOne(ctx, st, alpha) {
      if (!st.p || st.p.length < 2) return;
      var col = PENC[st.c] || PENC.r, lw = PENW[st.w] || 2.8;
      ctx.save();
      ctx.globalAlpha = alpha * (st.c === 'y' ? 0.42 : 1);
      if (st.c === 'y') { lw = lw * 3.2; ctx.lineCap = 'butt'; } else ctx.lineCap = 'round';
      ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(st.p[0][0] * cv.width, st.p[0][1] * cv.height);
      for (var i = 1; i < st.p.length; i++) ctx.lineTo(st.p[i][0] * cv.width, st.p[i][1] * cv.height);
      ctx.stroke();
      ctx.restore();
    }
    function redraw() {
      var ctx = cv.getContext('2d'); if (!ctx) return;
      ctx.clearRect(0, 0, cv.width, cv.height);
      strokes.forEach(function (st) { drawOne(ctx, st, 1); });
      var now = Date.now(), active = false, before = laser.length;
      laser = laser.filter(function (ls) { return now - ls.t0 < 1800; });
      laser.forEach(function (ls) {
        if (ls.p.length < 2) return;
        active = true;
        var age = (now - ls.t0) / 1800;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - age);
        ctx.strokeStyle = '#ff3b30'; ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = 18;
        ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(ls.p[0][0] * cv.width, ls.p[0][1] * cv.height);
        for (var i = 1; i < ls.p.length; i++) ctx.lineTo(ls.p[i][0] * cv.width, ls.p[i][1] * cv.height);
        ctx.stroke(); ctx.restore();
      });
      if (active && !laserRaf) {
        laserRaf = requestAnimationFrame(function () { laserRaf = 0; redraw(); });
      } else if (!active && before) {
        if (!laserRaf) laserRaf = requestAnimationFrame(function () { laserRaf = 0; redraw(); });
      }
    }
    function commit() {
      var all2 = pencilLoadAll();
      var s2 = JSON.stringify(strokes);
      if (s2.length > 400000) { toast('이 장의 펜 기록이 너무 많아 저장하지 못했습니다'); return; }
      all2[b.id + ':' + ch] = strokes;
      if (!pencilSaveAll(all2)) toast('펜 기록을 저장하지 못했습니다');
    }
    function pos(e) {
      var r = cv.getBoundingClientRect();
      return [Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 1000) / 1000, Math.round(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * 1000) / 1000];
    }
    function eraseAt(e) {
      var r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, hit = false;
      for (var i = strokes.length - 1; i >= 0; i--) {
        var pts = strokes[i].p, near = false;
        for (var j = 0; j < pts.length; j++) {
          var dx = pts[j][0] * r.width - px, dy = pts[j][1] * r.height - py;
          if (dx * dx + dy * dy < 18 * 18) { near = true; break; }
        }
        if (near) { strokes.splice(i, 1); hit = true; }
      }
      if (hit) redraw();
    }
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var tool = V.penTool || 'pen';
      mode = tool; drawing = true;
      try { cv.setPointerCapture(e.pointerId); } catch (er) { }
      if (tool === 'laser') { cur = { p: [pos(e)], t0: Date.now() }; laser.push(cur); redraw(); return; }
      if (tool === 'eraser') { eraseAt(e); return; }
      cur = { c: V.penC || 'r', w: V.penW || 2, p: [pos(e)] };
      strokes.push(cur); redraw();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drawing) return;
      e.preventDefault();
      if (mode === 'eraser') { eraseAt(e); return; }
      if (!cur) return;
      cur.p.push(pos(e));
      if (mode === 'laser') { cur.t0 = Date.now(); }
      redraw();
    });
    function endStroke() {
      if (!drawing) return;
      drawing = false;
      if (mode === 'pen' && cur) { if (cur.p.length < 2) strokes.pop(); commit(); }
      cur = null; mode = '';
      redraw();
    }
    cv.addEventListener('pointerup', endStroke);
    cv.addEventListener('pointercancel', endStroke);
    cv.addEventListener('pointerleave', function () { if (drawing) endStroke(); });
    if (window.ResizeObserver) {
      try {
        if (cv._ro) cv._ro.disconnect();
        var ro = new ResizeObserver(function () {
          var w = art.offsetWidth, h = Math.max(art.offsetHeight, art.scrollHeight);
          if (w === cv.width && h === cv.height) return;
          cv.width = w; cv.height = h; cv.style.height = h + 'px'; redraw();
        });
        ro.observe(art); cv._ro = ro;
      } catch (e) { }
    }
  }

  /* ---------- v13.0 마인드맵 ---------- */
  var MM = null, MM_TEMPLATES = null;
  function v13MmTemplates() {
    if (MM_TEMPLATES) return MM_TEMPLATES;
    function nd(id, t, x, y, lv) { return { id: id, t: t, x: x, y: y }; }
    MM_TEMPLATES = {
      gen1: {
        title: '창세기 1장 — 창조 구조',
        nodes: [
          { id: 'r', t: '창세기 1장 · 창조', x: 500, y: 350 },
          { id: 'a', t: '1-2절 혼돈과 흑암 위의 영', x: 230, y: 110 },
          { id: 'b', t: '3-5절 첫째 날 · 빛', x: 500, y: 80 },
          { id: 'c', t: '6-8절 둘째 날 · 궁창', x: 760, y: 110 },
          { id: 'd', t: '9-13절 셋째 날 · 땅과 식물', x: 840, y: 280 },
          { id: 'e', t: '14-19절 넷째 날 · 해 달 별', x: 820, y: 450 },
          { id: 'f', t: '20-23절 다섯째 날 · 새와 물고기', x: 700, y: 580 },
          { id: 'g', t: '24-31절 여섯째 날 · 사람', x: 330, y: 590 },
          { id: 'h', t: '1:26-27 하나님의 형상', x: 150, y: 420 },
          { id: 'i', t: '2:1-3 안식 · 창조의 완성', x: 500, y: 650 }
        ],
        edges: [['r', 'a'], ['r', 'b'], ['r', 'c'], ['r', 'd'], ['r', 'e'], ['r', 'f'], ['r', 'g'], ['r', 'h'], ['r', 'i'], ['h', 'g', 1]]
      },
      psa23: {
        title: '시편 23편 묵상',
        nodes: [
          { id: 'r', t: '시편 23편 · 여호와는 나의 목자', x: 500, y: 350 },
          { id: 'a', t: '1절 부족함이 없다', x: 250, y: 110 },
          { id: 'b', t: '2절 푸른 초장 · 쉴 만한 물가', x: 520, y: 80 },
          { id: 'c', t: '3절 영혼을 소생 · 의의 길', x: 780, y: 120 },
          { id: 'd', t: '4절 사망의 음침한 골짜기', x: 820, y: 360 },
          { id: 'e', t: '5절 원수 앞의 상 · 넘치는 잔', x: 700, y: 580 },
          { id: 'f', t: '6절 선하심과 인자하심 · 영원한 집', x: 330, y: 590 }
        ],
        edges: [['r', 'a'], ['r', 'b'], ['r', 'c'], ['r', 'd'], ['r', 'e'], ['r', 'f'], ['f', 'a', 1]]
      },
      rom: {
        title: '로마서 복음의 흐름',
        nodes: [
          { id: 'r', t: '로마서 · 복음의 흐름', x: 500, y: 350 },
          { id: 'a', t: '1-3장 모든 사람의 죄', x: 230, y: 120 },
          { id: 'b', t: '3:21-5장 믿음으로 의롭다 하심', x: 520, y: 85 },
          { id: 'c', t: '6-8장 성화와 성령', x: 800, y: 140 },
          { id: 'd', t: '9-11장 이스라엘과 이방인', x: 830, y: 400 },
          { id: 'e', t: '12-16장 새 생명의 삶', x: 620, y: 600 },
          { id: 'f', t: '1:16-17 복음은 하나님의 능력', x: 250, y: 560 }
        ],
        edges: [['r', 'a'], ['r', 'b'], ['r', 'c'], ['r', 'd'], ['r', 'e'], ['r', 'f'], ['a', 'b'], ['b', 'c'], ['c', 'e']]
      }
    };
    return MM_TEMPLATES;
  }
  function mmTpl(id) {
    var T = v13MmTemplates()[id] || v13MmTemplates().gen1;
    var o = JSON.parse(JSON.stringify(T));
    return { title: o.title, nodes: o.nodes, edges: o.edges.map(function (e) { return { a: e[0], b: e[1], r: e[2] ? 1 : 0 }; }), sel: '', linkFrom: '', tpl: id };
  }
  function mmBlank() {
    var lb = v13LastChapter();
    var t = lb ? (byBook[lb.b].name + ' ' + lb.ch + '장') : '새 주제';
    return { title: t + ' — 마인드맵', nodes: [{ id: 'r', t: t, x: 500, y: 350 }], edges: [], sel: 'r', linkFrom: '', tpl: 'new' };
  }
  function mmLoad() {
    try { var o = JSON.parse(localStorage.getItem(MMK) || 'null'); if (o && o.nodes && o.nodes.length) return o; } catch (e) { }
    return mmTpl('gen1');
  }
  function mmSave() { try { localStorage.setItem(MMK, JSON.stringify(MM)); } catch (e) { } }
  function mmLvl() {
    var lv = {}; if (!MM || !MM.nodes.length) return lv;
    var root = MM.nodes[0]; lv[root.id] = 0;
    var adj = {};
    MM.edges.forEach(function (e) { if (e.r) return; (adj[e.a] = adj[e.a] || []).push(e.b); (adj[e.b] = adj[e.b] || []).push(e.a); });
    var q = [root.id];
    while (q.length) { var cur = q.shift(); (adj[cur] || []).forEach(function (n) { if (lv[n] === undefined) { lv[n] = (lv[cur] || 0) + 1; q.push(n); } }); }
    return lv;
  }
  function mmNodeW(n, lvl) { return Math.max(110, String(n.t || '').length * (lvl === 0 ? 19 : 16.5) + 40); }
  function mmSvgHtml() {
    if (!MM) MM = mmLoad();
    var lv = mmLvl(), byId = {}, pos = {};
    MM.nodes.forEach(function (n) {
      byId[n.id] = n;
      var l0 = lv[n.id] === undefined ? 2 : Math.min(lv[n.id], 2);
      var w0 = mmNodeW(n, l0), h0 = l0 === 0 ? 54 : 44;
      pos[n.id] = [Math.max(w0 / 2 + 6, Math.min(994 - w0 / 2, n.x)), Math.max(h0 / 2 + 6, Math.min(694 - h0 / 2, n.y))];
    });
    var s = '';
    MM.edges.forEach(function (e) {
      var a = byId[e.a], b = byId[e.b]; if (!a || !b) return;
      var pa = pos[e.a], pb = pos[e.b];
      var mx = (pa[0] + pb[0]) / 2, my = (pa[1] + pb[1]) / 2;
      var d = e.r ? ('M' + pa[0] + ',' + pa[1] + ' L' + pb[0] + ',' + pb[1]) : ('M' + pa[0] + ',' + pa[1] + ' Q' + mx + ',' + my + ' ' + pb[0] + ',' + pb[1]);
      s += '<path class="mmedge' + (e.r ? ' rel' : '') + '" d="' + d + '" stroke="' + (e.r ? '#8a4a8a' : '#a8947a') + '" stroke-width="' + (e.r ? 2.5 : 3) + '" ' + (e.r ? 'stroke-dasharray="8 6"' : '') + ' fill="none"/>';
    });
    MM.nodes.forEach(function (n) {
      var l = lv[n.id] === undefined ? 2 : Math.min(lv[n.id], 2);
      var w = mmNodeW(n, l), h = l === 0 ? 54 : 44;
      var fill = l === 0 ? '#7a5c3a' : (l === 1 ? '#fffdf8' : '#f3ece0');
      if (n.c) fill = n.c;
      var stroke = l === 0 ? '#5a4128' : (l === 1 ? '#7a5c3a' : '#b58b52');
      var tcol = l === 0 ? '#fffdf8' : '#2c2721';
      var p = pos[n.id];
      s += '<g class="mmnode lvl' + l + (MM.sel === n.id ? ' sel' : '') + '" data-mm="' + esc(n.id) + '" transform="translate(' + p[0] + ',' + p[1] + ')">' +
        '<rect x="' + (-w / 2) + '" y="' + (-h / 2) + '" width="' + w + '" height="' + h + '" rx="12" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>' +
        '<text x="0" y="' + (l === 0 ? 7 : 6) + '" text-anchor="middle" fill="' + (n.c ? '#fffdf8' : tcol) + '" font-size="' + (l === 0 ? 19 : 17) + '" font-weight="700">' + esc(n.t) + '</text></g>';
    });
    if (MM.linkFrom && pos[MM.linkFrom]) {
      var pf = pos[MM.linkFrom];
      s += '<circle cx="' + pf[0] + '" cy="' + pf[1] + '" r="40" fill="none" stroke="#c0392b" stroke-width="3" stroke-dasharray="6 6"/>';
    }
    return s;
  }
  function v13MindmapView() {
    if (!MM) MM = mmLoad();
    var T = v13MmTemplates();
    var html = headBlock({ back: '#/home', kicker: '스터디 · 마인드맵', title: '🧠 마인드맵', sub: '노드를 끌어 배치하고 · 가지를 더하고 · 관계선을 그어 정리합니다 (자동 저장)' });
    html += '<div class="chips mmtpl" role="group" aria-label="기본 템플릿">' +
      '<span class="chipinfo">템플릿</span>' +
      '<button class="chip' + (MM.tpl === 'gen1' ? ' on' : '') + '" data-act="v13mmtpl" data-t="gen1">창세기 1장 창조 구조</button>' +
      '<button class="chip' + (MM.tpl === 'psa23' ? ' on' : '') + '" data-act="v13mmtpl" data-t="psa23">시편 23편 묵상</button>' +
      '<button class="chip' + (MM.tpl === 'rom' ? ' on' : '') + '" data-act="v13mmtpl" data-t="rom">로마서 복음의 흐름</button>' +
      '<button class="chip' + (MM.tpl === 'new' ? ' on' : '') + '" data-act="v13mmtpl" data-t="new">＋ 새 주제</button></div>';
    html += '<div class="mmwrap"><svg id="mmsvg" viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid meet" role="img" aria-label="마인드맵">' + mmSvgHtml() + '</svg></div>';
    html += '<div class="mmbar">' +
      '<button class="rbtn" data-act="v13mmadd">＋ 가지 추가</button>' +
      '<button class="rbtn" data-act="v13mmdel">✕ 선택 삭제</button>' +
      '<button class="rbtn" data-act="v13mmlink">🔗 관계선</button>' +
      '<span class="psep" style="width:1px;align-self:stretch;background:var(--line)"></span>' +
      ['c1', 'c2', 'c3', 'c4', 'c5'].map(function (c) { return '<button class="psw ' + c + '" data-act="v13mmcol" data-c="' + c + '" aria-label="노드 색"></button>'; }).join('') +
      '</div>';
    html += '<div class="mmedit"><input id="mmtext" type="text" maxlength="40" placeholder="노드를 누르고 이름을 바꾸세요" value="' + esc((MM.nodes.filter(function (n) { return n.id === MM.sel; })[0] || {}).t || '') + '"><button class="btn" data-act="v13mmrename">이름 바꾸기</button></div>';
    html += '<div class="mmbar" style="margin-top:10px">' +
      '<button class="rbtn" data-act="v13mmpng">⬇ PNG 내보내기</button>' +
      '<button class="rbtn" data-act="v13mmjson">⬇ JSON</button>' +
      '<button class="rbtn" data-act="v13mmimport">⬆ JSON 불러오기</button>' +
      '<button class="rbtn" data-act="v13mmdelall">🗑 비우기</button>' +
      '<input type="file" id="mmFile" accept=".json,application/json" style="display:none"></div>';
    html += '<div class="mmnote">💡 노드를 <b>눌러 선택</b>하고 끌어 배치합니다. <b>＋ 가지 추가</b>는 선택한 노드의 자식으로 붙습니다. <b>🔗 관계선</b>을 누른 뒤 다른 노드를 누르면 점선 관계선이 생깁니다. 모든 변경은 이 기기에 자동 저장됩니다.</div>';
    return html;
  }
  function mmRenderSvg() {
    var svg = document.getElementById('mmsvg'); if (!svg) return;
    svg.innerHTML = mmSvgHtml();
  }
  function mmSelect(id) {
    if (!MM) return;
    if (MM.linkFrom && id && id !== MM.linkFrom) {
      var ex = MM.edges.some(function (e) { return (e.a === MM.linkFrom && e.b === id) || (e.a === id && e.b === MM.linkFrom); });
      if (!ex) MM.edges.push({ a: MM.linkFrom, b: id, r: 1 });
      MM.linkFrom = ''; mmSave(); mmRenderSvg(); toast('관계선을 연결했어요');
      return;
    }
    MM.sel = id || ''; mmSave(); mmRenderSvg();
    var inp = document.getElementById('mmtext');
    var n = MM.nodes.filter(function (x) { return x.id === MM.sel; })[0];
    if (inp && n) inp.value = n.t;
  }
  function v13MmMount() {
    var svg = document.getElementById('mmsvg'); if (!svg) return;
    var drag = null;
    function toPt(e) {
      var r = svg.getBoundingClientRect();
      return [Math.round((e.clientX - r.left) / r.width * 1000), Math.round((e.clientY - r.top) / r.height * 700)];
    }
    svg.addEventListener('pointerdown', function (e) {
      var g = e.target.closest ? e.target.closest('.mmnode') : null; if (!g) return;
      var n = MM.nodes.filter(function (x) { return x.id === g.getAttribute('data-mm'); })[0]; if (!n) return;
      var p = toPt(e);
      drag = { id: n.id, dx: n.x - p[0], dy: n.y - p[1], moved: false, x0: e.clientX, y0: e.clientY };
      try { svg.setPointerCapture(e.pointerId); } catch (er) { }
    });
    svg.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (!drag.moved && Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) < 5) return;
      drag.moved = true;
      var n = MM.nodes.filter(function (x) { return x.id === drag.id; })[0]; if (!n) return;
      var p = toPt(e);
      n.x = Math.max(40, Math.min(960, p[0] + drag.dx)); n.y = Math.max(30, Math.min(670, p[1] + drag.dy));
      mmRenderSvg();
    });
    function endDrag() {
      if (!drag) return;
      var d = drag; drag = null;
      if (d.moved) { mmSave(); }
      else mmSelect(d.id);
    }
    svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag);
  }
  function v13MmPng() {
    var svg = document.getElementById('mmsvg'); if (!svg || !MM) return;
    var clone = svg.cloneNode(true);
    clone.setAttribute('width', '1400'); clone.setAttribute('height', '980');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    var bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', '0'); bg.setAttribute('y', '0'); bg.setAttribute('width', '1000'); bg.setAttribute('height', '700'); bg.setAttribute('fill', '#fffdf8');
    clone.insertBefore(bg, clone.firstChild);
    var ttl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    ttl.setAttribute('x', '24'); ttl.setAttribute('y', '40'); ttl.setAttribute('font-size', '24'); ttl.setAttribute('font-weight', '700'); ttl.setAttribute('fill', '#7a5c3a');
    ttl.textContent = MM.title || '마인드맵'; clone.appendChild(ttl);
    var str = new XMLSerializer().serializeToString(clone);
    var url = URL.createObjectURL(new Blob([str], { type: 'image/svg+xml;charset=utf-8' }));
    var img = new Image();
    img.onload = function () {
      var cv = document.createElement('canvas'); cv.width = 1400; cv.height = 980;
      var ctx = cv.getContext('2d'); ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, 1400, 980);
      ctx.drawImage(img, 0, 0, 1400, 980);
      URL.revokeObjectURL(url);
      cv.toBlob(function (bl) { v13Download(bl, 'mindmap-' + v13Stamp() + '.png'); toast('마인드맵 PNG를 내려받았어요'); });
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast('PNG를 만들지 못했습니다'); };
    img.src = url;
  }

  /* ---------- v13.0 원어 인터리니어 전용 화면 (#/interlinear) ---------- */
  var ILV_QUICK = [['gen', 1, 1], ['psa', 23, 1], ['isa', 40, 31], ['jhn', 1, 1], ['jhn', 3, 16], ['rom', 8, 28], ['mat', 6, 9], ['php', 4, 13]];
  function v13InterlinearView() {
    var parts = parseRoute().parts;
    var b = byBook[parts[1]] || byBook['gen'];
    var ch = Math.min(b.ch, Math.max(1, parseInt(parts[2], 10) || 1));
    var data = BB.done[b.id], nvs = (data && data.ch && data.ch[ch - 1]) ? data.ch[ch - 1].length : 0;
    var v = Math.max(1, parseInt(parts[3], 10) || 1);
    if (nvs && v > nvs) v = nvs;
    var html = headBlock({ back: '#/word', kicker: '원어 · 인터리니어', title: '🔤 원어 인터리니어', sub: '히브리어·헬라어 표제어 + Strong\'s 번호 + 한국어 기본 뜻(자동 번역·검토 전)' });
    html += '<div class="chips">' + ILV_QUICK.map(function (q) {
      return '<button class="chip' + (b.id === q[0] && ch === q[1] && v === q[2] ? ' on' : '') + '" data-go="#/interlinear/' + q[0] + '/' + q[1] + '/' + q[2] + '">' + esc(byBook[q[0]].abbr + ' ' + q[1] + ':' + q[2]) + '</button>';
    }).join('') + '</div>';
    html += '<div class="search"><span class="ic">🔍</span><input id="ilq" type="search" autocomplete="off" placeholder="구절을 입력해 여세요 (예: 요 3:16, 시 23:1, 창 1:1)"><button class="btn sm" data-act="v13ilgo" style="position:absolute;right:6px;top:50%;transform:translateY(-50%)">열기</button></div>';
    var prevCh = ch > 1 ? [b.id, ch - 1, 1] : null, nextCh = ch < b.ch ? [b.id, ch + 1, 1] : null;
    html += '<div class="chapnav"><button class="btn"' + (v > 1 ? ' data-go="#/interlinear/' + b.id + '/' + ch + '/' + (v - 1) + '"' : ' disabled') + '>‹ ' + (v - 1) + '절</button>' +
      '<button class="btn" data-go="#/interlinear/' + b.id + '/' + ch + '/1">' + esc(b.name + ' ' + ch + '장') + ' 1절</button>' +
      '<button class="btn"' + (nvs && v < nvs ? ' data-go="#/interlinear/' + b.id + '/' + ch + '/' + (v + 1) + '"' : (nextCh ? ' data-go="#/interlinear/' + nextCh[0] + '/' + nextCh[1] + '/1"' : ' disabled')) + '>' + (nvs && v < nvs ? (v + 1) + '절 ›' : '다음 장 ›') + '</button></div>';
    html += '<div class="card" id="ilcard" style="padding:14px 14px 10px"><div class="skel"><span class="spin"></span> 원어를 불러오는 중…</div></div>';
    html += '<div class="actrow"><button class="btn" data-go="#/bible/' + b.id + '/' + ch + '?v=' + v + '">📖 장에서 읽기</button><button class="btn" data-go="#/word">← 원어 탐구</button></div>';
    html += '<div class="v12note">원어 표제어·번호·정의: Strong\'s Exhaustive Concordance(1890/1894, 공개 도메인) · KJV Strong\'s 태깅(1769, 공개 도메인) · 한국어 기본 뜻: lingard09/bible-original(CC BY 4.0), Strong\'s 영어 정의를 자동 번역한 것으로 <b>검토 전</b>입니다. 본문은 개역한글판(퍼블릭 도메인).</div>';
    AFTER.push(function () {
      loadIntro(b).then(function () { }, function () { });
      loadBook(b).then(function (d) {
        Promise.all([v13EnsureKo().catch(function () { }), loadKjv(b).catch(function () { })]).then(function () {
          var raw0 = kjvRaw(b.id, ch, v), nums = [], mm;
          var re0 = /\{([HG]\d+)\}/g;
          while ((mm = re0.exec(raw0))) if (nums.indexOf(mm[1]) < 0) nums.push(mm[1]);
          return v13LoadStrongNums(nums);
        }).then(function () {
          var tex = (d.ch[ch - 1] || [])[v - 1] || '';
          var toks = kjvTokens(kjvRaw(b.id, ch, v));
          var chips = '';
          for (var i = 0; i < toks.length; i++) {
            var tk = toks[i]; if (tk.sp || !tk.n || !tk.n.length) continue;
            for (var j = 0; j < Math.min(2, tk.n.length); j++) chips += v13IlChip(tk.n[j]);
          }
          var box = document.getElementById('ilcard'); if (!box) return;
          var rows = '';
          toks.forEach(function (tk) {
            if (tk.sp) { rows += ' '; return; }
            var cc = '';
            (tk.n || []).forEach(function (num) { cc += v13IlChip(num); });
            if (!cc) cc = '<span class="ilc"><span class="ilk en">' + esc(tk.w) + '</span></span>';
            rows += cc;
          });
          box.innerHTML = '<div class="dh-kick" style="font-size:11px;color:var(--accent);font-weight:800">' + esc(b.name + ' ' + ch + ':' + v) + ' · 개역한글판</div>' +
            '<p class="serif" style="font-size:17px;line-height:1.8;margin:6px 0 10px">' + esc(tex) + '</p>' +
            '<div class="v12note" style="margin:0 0 6px">KJV · ' + esc(kjvPlain(kjvRaw(b.id, ch, v))) + '</div>' +
            (chips ? '<div class="iline" style="padding-left:0">' + rows + '</div>' : '<div class="empty">이 절의 KJV 원어 태깅이 없습니다.</div>') +
            '<div class="v12note">칩을 누르면 스트롱 사전(정의·한국어 기본 뜻)이 열립니다.</div>' +
            '<div id="ilmorph" class="ilmorph"><div class="skel"><span class="spin"></span> 형태론을 불러오는 중…</div></div>';
          v13InterlinearMorphBlock(b, ch, v).then(function (mh) { var mw = document.getElementById('ilmorph'); if (mw) mw.innerHTML = mh || ''; }, function () { var mw = document.getElementById('ilmorph'); if (mw) mw.innerHTML = ''; });
        });
      }, function () { });
    });
    return html;
  }
  function v13WordTopHtml() {
    var q = ILV_QUICK.slice(0, 4);
    return '<section class="card" style="padding:11px 12px;margin:0 0 10px">' +
      '<div style="font-size:11px;font-weight:800;color:var(--accent);letter-spacing:.04em">🔤 원어 인터리니어 바로 열기</div>' +
      '<div class="chips" style="padding:6px 0 2px">' + q.map(function (x) {
        return '<button class="chip" data-go="#/interlinear/' + x[0] + '/' + x[1] + '/' + x[2] + '">' + esc(byBook[x[0]].abbr + ' ' + x[1] + ':' + x[2]) + '</button>';
      }).join('') + '<button class="chip" data-go="#/interlinear">직접 고르기 ›</button></div>' +
      '<div class="v12note">스트롱 번호·영어·한국어 뜻 검색은 아래 <b>스트롱 사전</b>에서, 히브리어·헬라어 표제어는 스트롱 사전과 인터리니어에서 크게 볼 수 있습니다.</div></section>';
  }

  /* ---------- v13.0 장 렌더 직후 후처리 ---------- */
  function v13ChapterRendered(b, ch) {
    v13ApplyTpl();
    if (V13_PENDING.tts) { V13_PENDING.tts = 0; try { ttsPlay(b, ch, 1); } catch (e) { } }
    if (V.pencil) v13PencilInit(b, ch);
    if (V.inter) v13InterlinearFill(b, ch);
    if (V.xrefOn) v13XrefFill(b, ch);
    if (V.par === 'px' || V.par === 'pxk') v13PxFill(b, ch);
    if (V.morph) v13MorphFill(b, ch);
    if (V.layout > 1) v13BuildWB(b, ch);
    if (V.dock) v13BuildDock(b, ch);
    v13FillStrongKo();
  }

  /* ---------- v13.0 렌더 · 클릭 · 입력 라우팅 ---------- */
  function v13OnRender(p) {
    v13ApplyTpl();
    var chap = p[0] === 'bible' && p[1] && byBook[p[1]] && p[2];
    document.body.classList.toggle('wb-on', !!(chap && V.layout > 1));
    document.body.classList.toggle('dock-on', !!(chap && V.dock));
    if (p[0] !== 'atlas') { v13AtlasStop(); ATLAS.playing = false; }
    if (p[0] === 'atlas') AFTER.push(v13AtlasMount);
    if (p[0] === 'mindmap') AFTER.push(v13MmMount);
    v13FillStrongKo();
  }
  document.addEventListener('click', function (e) {
    if (suppressClick) return;
    /* 아틀라스 지명 클릭 */
    var pl = e.target.closest ? e.target.closest('.pl[data-pl]') : null;
    if (pl && document.getElementById('atlas')) { v13AtlasSelect(parseInt(pl.getAttribute('data-pl'), 10)); return; }
    var plx = e.target.closest ? e.target.closest('[data-plx]') : null;
    if (plx && document.getElementById('atlas')) { v13AtlasSelectX(parseInt(plx.getAttribute('data-plx'), 10)); return; }
    var act = e.target.closest('[data-act]'); if (!act) return;
    var a = act.getAttribute('data-act'); if (!a || a.indexOf('v13') !== 0) return;
    if (a === 'v13tpl') { v13SetTpl(act.getAttribute('data-v')); return; }
    if (a === 'v13hub') { v13HubGo(act.getAttribute('data-h')); return; }
    if (a === 'v13strong') { openStrongSheet(act.getAttribute('data-n')); return; }
    if (a === 'v13xr') { v13OpenXrefSheet(act.getAttribute('data-c')); return; }
    if (a === 'v13inter') {
      V.inter = !V.inter; saveV(); render({ keepScroll: true });
      toast(V.inter ? '원어 인터리니어를 펼쳤어요' : '원어 인터리니어를 접었어요'); return;
    }
    if (a === 'v13xref') {
      V.xrefOn = !V.xrefOn; saveV(); render({ keepScroll: true });
      toast(V.xrefOn ? '관주를 표시합니다' : '관주를 껐어요'); return;
    }
    if (a === 'v13dock') {
      V.dock = !V.dock; saveV(); render({ keepScroll: true });
      toast(V.dock ? '분할 도크 — 아래 패널에서 원어·관주·노트·사전·지도를 봅니다' : '분할 도크를 닫았어요'); return;
    }
    if (a === 'v13layout') {
      V.layout = V.layout === 1 ? 2 : (V.layout === 2 ? 3 : 1);
      saveV(); render({ keepScroll: true });
      toast(V.layout === 1 ? '1단 — 기본 읽기' : (V.layout === 2 ? '2단 — 성경 | 병렬 성경' : '3단 — 성경 | 병렬 | 보조 패널 (넓은 화면)'));
      return;
    }
    if (a === 'v13sync') {
      V.sync = !(V.sync !== false); saveV();
      if (V.sync) WB2 = { kind: 'kjv', b: '', ch: 0 };
      v13RefreshWB(); toast(V.sync ? '함께 넘기기 켜짐 — 패널이 본문 장을 따라갑니다' : '함께 넘기기 꺼짐 — 이 패널은 따로 넘깁니다'); return;
    }
    if (a === 'v13aux') { V.auxTab = act.getAttribute('data-t') || 'bg'; saveV(); v13RefreshWB(); return; }
    if (a === 'v13docktab') { V.dockTab = act.getAttribute('data-t') || 'xref'; saveV(); var c = v13MainChapter(); if (c) v13BuildDock(c.b, c.ch); return; }
    if (a === 'v13ilgo') { var iq = document.getElementById('ilq'); var r = parseRef(iq && iq.value); if (!r) { toast('구절 형식을 확인하세요 (예: 요 3:16)'); return; } goTo('#/interlinear/' + r.book.id + '/' + r.ch + '/' + (r.v || 1)); return; }
    /* 아틀라스 */
    if (a === 'v13amode') { ATLAS.mode = act.getAttribute('data-m') || 'bible'; var w = document.getElementById('atlaswrap'); if (w) w.className = 'atlaswrap mode-' + ATLAS.mode + (ATLAS.pen ? ' pen' : ''); return; }
    if (a === 'v13aroute') {
      var rid = act.getAttribute('data-r') || '';
      v13AtlasStop();
      ATLAS.route = (ATLAS.route === rid) ? '' : rid; ATLAS.step = -1; ATLAS.playing = false; ATLAS.sel = '';
      render({ keepScroll: true }); return;
    }
    if (a === 'v13apick') {
      var rawI = String(act.getAttribute('data-i') || '0');
      var rs = document.getElementById('atlasres'); if (rs) { rs.classList.remove('on'); rs.innerHTML = ''; }
      ATLAS.route = ''; ATLAS.step = -1; ATLAS.playing = false;
      var rr = document.getElementById('atlasroute'); if (rr) rr.innerHTML = '';
      if (rawI.charAt(0) === 'x') { v13AtlasSelectX(parseInt(rawI.slice(1), 10)); return; }
      v13AtlasSelect(parseInt(rawI, 10) || 0); return;
    }
    if (a === 'v13az') {
      var d = act.getAttribute('data-d'), vb = ATLAS.vb.slice();
      if (d === 'reset') vb = [0, 0, 4300, 1900];
      else {
        var f = d === 'in' ? 0.78 : 1.28;
        var cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2, w2 = Math.max(200, Math.min(4300, vb[2] * f)), h2 = vb[3] * f;
        vb = [cx - w2 / 2, cy - h2 / 2, w2, h2];
      }
      v13AtlasApplyVB(v13AtlasSvgEl(), vb); return;
    }
    if (a === 'v13apen') {
      ATLAS.pen = !ATLAS.pen;
      var w2 = document.getElementById('atlaswrap'); if (w2) w2.classList.toggle('pen', ATLAS.pen);
      var ab = document.getElementById('apenBtn'); if (ab) ab.classList.toggle('on', ATLAS.pen);
      toast(ATLAS.pen ? '지도 위 펜 — 지도에 손으로 표시합니다' : '지도 펜을 껐어요'); return;
    }
    if (a === 'v13ainkclear') { ATLAS.ink = []; var ink = document.getElementById('atlasink'); if (ink) ink.innerHTML = ''; toast('지도 펜 표시를 지웠어요'); return; }
    if (a === 'v13afollow') {
      var R = v13RouteById(ATLAS.route); if (!R) return;
      if (ATLAS.playing) { v13AtlasStop(); act.textContent = '▶ 이어 따라가기'; return; }
      ATLAS.playing = true; act.textContent = '⏸ 멈추기';
      var start = (ATLAS.step + 1 >= R.steps.length) ? 0 : Math.max(0, ATLAS.step + 1);
      v13AtlasStepShow(start); return;
    }
    if (a === 'v13astep') {
      var i = parseInt(act.getAttribute('data-i'), 10) || 0;
      v13AtlasStop(); ATLAS.playing = false; var fb = document.getElementById('followBtn'); if (fb) fb.textContent = '▶ 따라가기';
      v13AtlasStepShow(i); return;
    }
    if (a === 'v13mapmm') {
      var rawM = String(act.getAttribute('data-i') || '0');
      var p2 = rawM.charAt(0) === 'x' ? v13AtlasAllPlace(parseInt(rawM.slice(1), 10)) : BC.atlas.places[parseInt(rawM, 10) || 0];
      if (!p2) return;
      if (!MM) MM = mmLoad();
      var idn = 'p' + Date.now().toString(36);
      var root = MM.nodes[0];
      MM.nodes.push({ id: idn, t: p2.ko, x: Math.min(900, root.x + 220), y: Math.min(640, root.y + (MM.nodes.length % 5 - 2) * 64) });
      MM.edges.push({ a: root.id, b: idn, r: 0 }); mmSave();
      toast('마인드맵에 “' + p2.ko + '”를 넣었어요'); goTo('#/mindmap'); return;
    }
    /* 펜 */
    if (a === 'v13pentool') { V.penTool = act.getAttribute('data-t') || 'pen'; saveV(); render({ keepScroll: true }); return; }
    if (a === 'v13penc') { V.penC = act.getAttribute('data-c') || 'r'; saveV(); render({ keepScroll: true }); return; }
    if (a === 'v13penw') { V.penW = parseInt(act.getAttribute('data-w'), 10) || 2; saveV(); render({ keepScroll: true }); return; }
    if (a === 'v13penundo') {
      var pc = v12CurChapter(); if (!pc) return;
      var allp = pencilLoadAll(), arr = allp[pc.b.id + ':' + pc.ch] || [];
      if (!arr.length) { toast('되돌릴 펜 기록이 없어요'); return; }
      arr.pop(); allp[pc.b.id + ':' + pc.ch] = arr; pencilSaveAll(allp); v13PencilInit(pc.b, pc.ch); toast('마지막 선을 되돌렸어요'); return;
    }
    if (a === 'v13penclear') {
      var pc2 = v12CurChapter(); if (!pc2) return;
      var allp2 = pencilLoadAll(); delete allp2[pc2.b.id + ':' + pc2.ch]; pencilSaveAll(allp2);
      v13PencilInit(pc2.b, pc2.ch); toast('이 장의 펜 기록을 지웠어요'); return;
    }
    /* 마인드맵 */
    if (a === 'v13mmtpl') {
      var t = act.getAttribute('data-t');
      MM = t === 'new' ? mmBlank() : mmTpl(t); mmSave(); render({ keepScroll: true });
      toast(t === 'new' ? '새 마인드맵 — 중심 노드의 이름을 바꿔 시작하세요' : '템플릿: ' + MM.title); return;
    }
    if (a === 'v13mmadd') {
      if (!MM) MM = mmLoad();
      var sel = MM.nodes.filter(function (n) { return n.id === MM.sel; })[0] || MM.nodes[0];
      var kids = MM.edges.filter(function (e) { return e.a === sel.id && !e.r; }).length;
      var nid = 'n' + Date.now().toString(36);
      var kx = sel.x + 190, ky = Math.max(40, Math.min(660, sel.y + (kids % 2 === 0 ? 1 : -1) * (60 + Math.floor(kids / 2) * 56)));
      if (kx > 880) kx = sel.x - 190;
      MM.nodes.push({ id: nid, t: '새 가지', x: kx, y: ky });
      MM.edges.push({ a: sel.id, b: nid, r: 0 });
      MM.sel = nid; mmSave(); render({ keepScroll: true });
      var inp = document.getElementById('mmtext'); if (inp) { inp.focus(); inp.select(); }
      return;
    }
    if (a === 'v13mmdel') {
      if (!MM) return;
      if (!MM.sel || MM.sel === MM.nodes[0].id) { toast('중심 노드는 지울 수 없습니다'); return; }
      MM.nodes = MM.nodes.filter(function (n) { return n.id !== MM.sel; });
      MM.edges = MM.edges.filter(function (e) { return e.a !== MM.sel && e.b !== MM.sel; });
      MM.sel = MM.nodes[0].id; mmSave(); render({ keepScroll: true }); toast('노드를 지웠어요'); return;
    }
    if (a === 'v13mmlink') {
      if (!MM) return;
      if (!MM.sel) { toast('먼저 연결을 시작할 노드를 누르세요'); return; }
      MM.linkFrom = MM.linkFrom ? '' : MM.sel; mmRenderSvg();
      toast(MM.linkFrom ? '연결할 다른 노드를 누르세요' : '관계선 연결을 취소했어요'); return;
    }
    if (a === 'v13mmcol') {
      var COL = { c1: '#7a5c3a', c2: '#2f6b4f', c3: '#4a5fa0', c4: '#a0522d', c5: '#8a4a8a' };
      var cc = act.getAttribute('data-c');
      if (MM && MM.sel) {
        var nn = MM.nodes.filter(function (n) { return n.id === MM.sel; })[0];
        if (nn) { nn.c = COL[cc] || ''; }
      }
      mmSave(); mmRenderSvg(); return;
    }
    if (a === 'v13mmrename') {
      var inp2 = document.getElementById('mmtext'); if (!MM || !MM.sel || !inp2) return;
      var v2 = String(inp2.value || '').trim().slice(0, 40); if (!v2) return;
      var n2 = MM.nodes.filter(function (n) { return n.id === MM.sel; })[0]; if (!n2) return;
      n2.t = v2; mmSave(); mmRenderSvg(); toast('이름을 바꿨어요'); return;
    }
    if (a === 'v13mmpng') { v13MmPng(); return; }
    if (a === 'v13mmjson') {
      if (!MM) return;
      v13Download(new Blob([JSON.stringify(MM, null, 1)], { type: 'application/json' }), 'mindmap-' + v13Stamp() + '.json');
      toast('마인드맵 JSON을 내려받았어요'); return;
    }
    if (a === 'v13mmimport') { var f = document.getElementById('mmFile'); if (f) f.click(); return; }
    if (a === 'v13mmdelall') { MM = { title: '새 마인드맵', nodes: [{ id: 'r', t: '새 주제', x: 500, y: 350 }], edges: [], sel: 'r', linkFrom: '', tpl: 'new' }; mmSave(); render({ keepScroll: true }); toast('마인드맵을 비웠어요'); return; }
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.id === 'atlasq') {
      var q = String(t.value || '').trim().toLowerCase(), box = document.getElementById('atlasres');
      if (!box) return;
      if (!q) { box.classList.remove('on'); box.innerHTML = ''; return; }
      var A = BC.atlas; if (!A) return;
      var hits = [];
      for (var i = 0; i < A.places.length && hits.length < 9; i++) {
        var p = A.places[i];
        if ((p.ko || '').toLowerCase().indexOf(q) >= 0 || (p.en || '').toLowerCase().indexOf(q) >= 0 || (p.mod || '').toLowerCase().indexOf(q) >= 0 || (p.dk || []).join(' ').toLowerCase().indexOf(q) >= 0) hits.push(i);
      }
      var hitsX = [];
      if (BC.atlasAll) {
        for (var j = 0; j < BC.atlasAll.places.length && hitsX.length < 9; j++) {
          var aa = BC.atlasAll.places[j];
          if (String(aa[0]).toLowerCase().indexOf(q) >= 0 || String(aa[5] || '').toLowerCase().indexOf(q) >= 0) hitsX.push(j);
        }
      }
      var hh = hits.map(function (ix) {
        var p2 = A.places[ix];
        return '<button data-act="v13apick" data-i="' + ix + '"><b>' + esc(p2.ko) + '</b><span>' + esc(p2.en) + (p2.mod ? ' · ' + esc(p2.mod) : '') + '</span></button>';
      }).join('') + hitsX.map(function (jx) {
        var ax2 = BC.atlasAll.places[jx];
        return '<button data-act="v13apick" data-i="x' + jx + '"><b>' + esc(ax2[0]) + '</b><span>' + esc(ax2[5] || '') + ' · ' + esc(v13TypeKo(ax2[4])) + ' · 출현 ' + ax2[6] + '회</span></button>';
      }).join('');
      box.innerHTML = hh || '<button><span>‘' + esc(t.value) + '’에 해당하는 지명이 없습니다.</span></button>';
      box.classList.add('on');
      return;
    }
    if (t && t.id === 'auxdictq') { AUXQ = t.value; debounceQ('auxdict', function () { v13AuxDictList(); }); return; }
    if (t && t.id === 'mmtext') { return; }
  });
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t) return;
    if (t.id === 'wb2book') {
      var mc = v13MainChapter(); if (!mc) return;
      if (t.value === 'kjv') { WB2 = { kind: 'kjv', b: '', ch: 0 }; V.sync = true; }
      else if (t.value === 'px') { WB2 = { kind: 'px', b: '', ch: 0 }; V.sync = true; }
      else { WB2 = { kind: 'ko', b: t.value, ch: 1 }; V.sync = false; }
      saveV(); v13FillSide2(mc.b, mc.ch);
      toast(V.sync ? '함께 넘기기 — ' + (WB2.kind === 'px' ? 'PLAY X 같은 장' : 'KJV 같은 장') : byBook[t.value].name + ' 1장 (따로 넘김)');
      return;
    }
    if (t.id === 'wb2ch') {
      WB2.ch = parseInt(t.value, 10) || 1; v13RefreshWB(); return;
    }
    if (t.id === 'mmFile') {
      var f = t.files && t.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var o = JSON.parse(String(rd.result || ''));
          if (!o || !o.nodes || !o.nodes.length) throw new Error('bad');
          MM = { title: o.title || '불러온 마인드맵', nodes: o.nodes, edges: (o.edges || []).map(function (e) { return { a: e.a, b: e.b, r: e.r ? 1 : 0 }; }), sel: '', linkFrom: '', tpl: 'import' };
          mmSave(); render({ keepScroll: true }); toast('마인드맵 JSON을 불러왔어요');
        } catch (er) { toast('마인드맵 JSON을 읽을 수 없습니다'); }
      };
      rd.readAsText(f); t.value = '';
      return;
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'ilq' && e.key === 'Enter') {
      var r = parseRef(e.target.value); if (!r) { toast('구절 형식을 확인하세요 (예: 요 3:16)'); return; }
      goTo('#/interlinear/' + r.book.id + '/' + r.ch + '/' + (r.v || 1));
    }
    if (e.target && e.target.id === 'mmtext' && e.key === 'Enter') {
      var btn = document.querySelector('[data-act="v13mmrename"]'); if (btn) btn.click();
    }
  });
  /* 헤더 템플릿 버튼 · 상단 메뉴 (본문 중심 템플릿) */
  (function () {
    var tb = document.getElementById('tplBtn');
    if (tb) tb.addEventListener('click', function () { v13SetTpl(V.tpl === 'text' ? 'std' : 'text'); });
    v13ApplyTpl();
  })();
  function v13AboutHtml() {
    return '<h3>8. 스터디 워크벤치 자료(v13)와 라이선스</h3>' +
      '<p class="block"><b>성경지도 아틀라스</b>: 지명 좌표·현대 지명·출현 구절은 <b>OpenBible.info Bible-Geocoding-Data</b>(CC BY 4.0, https://github.com/openbibleinfo/Bible-Geocoding-Data)를 사용했습니다. 해안선·강·호수 지형은 <b>Natural Earth</b> 1:50m 공개 도메인 데이터를 지도 범위(동경 10°~53°, 북위 25.5°~44.5°)로 잘라 단순화했습니다. 지명 설명은 본 앱이 개역한글 본문과 정통 지리·배경 자료를 근거로 직접 작성했습니다. 지명 위치는 실제 좌표를 쓰지만 고대 지명의 현대 위치는 학계에 이견이 있는 곳이 있어(시내산·골고다·가데스바네아 등) “추정 위치”로 표시했습니다. 여정 노선은 성경 본문의 이동 순서를 요약한 것입니다.</p>' +
      '<p class="block"><b>관주(상호참조)</b>: <b>CrossReferences.org</b>의 성경 상호참조 데이터를 사용했습니다. 이는 Treasury of Scripture Knowledge(TSK)를 바탕으로 재정리된 <b>CC0 1.0(공개 도메인)</b> 데이터입니다(https://github.com/CrossReferences-org/bible-cross-references). 절마다 최대 12개의 상호참조를 담았고, 66권 1,189장 31,102절 중 29,031절에 관주가 있습니다. 참조 방향과 배열은 원 데이터를 따랐으며 앱이 임의로 추론한 참조는 없습니다.</p>' +
      '<p class="block"><b>원어 한국어 기본 뜻</b>: <b>lingard09/bible-original</b>(CC BY 4.0, https://github.com/lingard09/bible-original)의 Strong 번호별 한국어 기본 뜻(히브리어 8,632항목·헬라어 5,430표제어)을 인터리니어와 스트롱 사전에 붙였습니다. 이 한국어 뜻은 Strong\'s 영어 정의를 바탕으로 <b>자동 번역된 것으로 검토 전</b>입니다. 성경 해석의 권위로 삼지 말고, 원어 글자(표제어)와 Strong\'s 원문 정의·정통 어휘 사전(BDB·HALOT·BDAG·TDNT)으로 확인하세요.</p>' +
      '<p class="block"><b>마인드맵·워크벤치</b>: 마인드맵과 분할 패널 설정은 이 기기의 브라우저 저장소에만 저장됩니다. 마인드맵 기본 템플릿 3개(창세기 1장·시편 23편·로마서 복음의 흐름)는 본 앱이 성경 본문 구조를 요약해 만들었습니다.</p>';
  }


  /* ======================================================================
     v13.1 — PLAY X 현대 한국어 역본 · 원어 형태론(TAHOT/TAGNT) · 성경지도 전체 지명 색인
     ====================================================================== */
  /* ---------- PLAY X 현대 한국어 (PLAY X 번역(플레이엑스) · 번역: 김무송 · CC BY 4.0) ---------- */
  var PX = { done: {}, p: {} };
  function v13LoadPx(b) {
    if (PX.done[b.id]) return Promise.resolve(PX.done[b.id]);
    if (PX.p[b.id]) return PX.p[b.id];
    var p = fetch('./data/playx/' + b.id + '.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
    }).then(function (d) { PX.done[b.id] = d; return d; }, function (e) { delete PX.p[b.id]; throw e; });
    PX.p[b.id] = p; return p;
  }
  function v13PxVerse(bid, ch, v) {
    var d = PX.done[bid]; if (!d || !d.ch || !d.ch[ch - 1]) return '';
    return d.ch[ch - 1][v - 1] || '';
  }
  function v13PxFill(b, ch) {
    var body = document.getElementById('chapbody'); if (!body) return;
    if (!body.querySelector('.pxnote')) {
      var note = document.createElement('div'); note.className = 'ilnote pxnote'; note.id = 'pxnote';
      note.innerHTML = '🆕 <b>PLAY X 현대 한국어</b> — PLAY X 번역(플레이엑스) · 번역: 김무송 · CC BY 4.0 · 개역한글·KJV와 절 번호를 맞춰 지연 로딩합니다. <span class="pxinfo">불러오는 중…</span>';
      body.insertBefore(note, body.firstChild);
    }
    var wantKjv = V.par === 'pxk';
    Promise.all([v13LoadPx(b), wantKjv ? loadKjv(b).catch(function () { }) : Promise.resolve()]).then(function () {
      if (!v13CurIs(b.id, ch)) return;
      var body2 = document.getElementById('chapbody'); if (!body2) return;
      Array.prototype.forEach.call(body2.querySelectorAll('.pxline,.pxkjv,.pxextra'), function (el) { el.remove(); });
      var info = body2.querySelector('.pxinfo'); if (info) info.textContent = '';
      var extraN = 0;
      Array.prototype.forEach.call(body2.querySelectorAll('.vblock[data-v]'), function (vb) {
        var n = parseInt(vb.getAttribute('data-v'), 10) || 1;
        var t = v13PxVerse(b.id, ch, n);
        var row = vb.querySelector('.vrow'); var anchor = row;
        var d1 = document.createElement('div'); d1.className = 'pxline';
        d1.innerHTML = '<span class="kjvtag">PLAY X</span>' + esc(t || '—');
        if (anchor && anchor.nextSibling) vb.insertBefore(d1, anchor.nextSibling); else vb.appendChild(d1);
        anchor = d1;
        if (/^\[\d+절\]/.test(t || '')) extraN++;
        if (wantKjv) {
          var kt = kjvVerse(b.id, ch, n);
          if (kt) {
            var d2 = document.createElement('div'); d2.className = 'kjvline pxkjv';
            d2.innerHTML = '<span class="kjvtag">KJV</span>' + esc(kt);
            vb.insertBefore(d2, anchor.nextSibling); anchor = d2;
          }
        }
      });
      if (extraN) {
        var en = document.createElement('div'); en.className = 'parnote pxextra';
        en.textContent = '이 장은 개역한글과 PLAY X의 절 구분이 달라, 남는 절은 절 번호와 함께 덧붙여 보여 줍니다.';
        var art = document.getElementById('chapbody'); if (art) art.insertBefore(en, art.querySelector('.vblock'));
      }
    }, function () {
      var info2 = document.querySelector('.pxinfo');
      if (info2) info2.textContent = 'PLAY X 본문을 불러오지 못했습니다.';
    });
  }

  /* ---------- 원어 형태론 (STEPBible TAHOT 히브리어 · TAGNT 헬라어, CC BY 4.0) ---------- */
  var MORPH = { done: {}, p: {} };
  function v13LoadMorph(b) {
    if (MORPH.done[b.id]) return Promise.resolve(MORPH.done[b.id]);
    if (MORPH.p[b.id]) return MORPH.p[b.id];
    var p = fetch('./data/morph/' + b.id + '.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
    }).then(function (d) { MORPH.done[b.id] = d; return d; }, function (e) { delete MORPH.p[b.id]; throw e; });
    MORPH.p[b.id] = p; return p;
  }
  var V13_HE = {
    stem: { q: '칼(Qal)', N: '니팔(Niphal)', p: '피엘(Piel)', P: '푸알(Pual)', h: '히필(Hiphil)', H: '호팔(Hophal)', t: '히트파엘(Hithpael)', d: '히트파엘(드)', o: '폴렐(Polel)', r: '호트파엘' },
    conj: { q: '완료', w: '연속 미완료(와이크톨)', i: '미완료', v: '명령형', c: '분사', a: '부정사 절대형', s: '부정사 연접형', r: '분사', j: '유시브'},
    gn: { m: '남성', f: '여성', b: '양성' }, num: { s: '단수', p: '복수', d: '쌍수' }, st: { a: '절대형', c: '연접형', d: '정형' },
    cls: { V: '동사', N: '명사', A: '형용사', T: '관사·소사', R: '전치사', C: '접속사', S: '접미 대명사', P: '대명사', M: '수사', D: '부사', K: '전치사(카프)', I: '감탄사', O: '목적격 표지', G: '부정사' }
  };
  var V13_GR = {
    pos: { V: '동사', N: '명사', A: '형용사', T: '관사', P: '인칭대명사', D: '지시대명사', R: '관계대명사', C: '접속사', CONJ: '접속사', ADV: '부사', PREP: '전치사', PRT: '소사', COND: '조건', INJ: '감탄사', ARAM: '아람어', HEB: '히브리어', N: '명사', M: '명사' },
    tense: { P: '현재', I: '미완료', A: '아오리스트', F: '미래', R: '완료', L: '과거완료', X: '무시제' },
    voice: { A: '능동태', M: '중간태', P: '수동태', D: '중간·수동태', E: '중간·수동태', O: '중간·수동태' },
    mood: { I: '직설법', S: '가정법', O: '희구법', M: '명령법', N: '부정사', P: '분사' },
    case: { N: '주격', G: '속격', D: '여격', A: '대격', V: '호격' },
    num: { S: '단수', P: '복수' }, gen: { M: '남성', F: '여성', N: '중성' },
    pers: { 1: '1인칭', 2: '2인칭', 3: '3인칭' }
  };
  function v13HeParse(code) {
    var out = [];
    String(code || '').split('/').forEach(function (raw) {
      var c = String(raw || '').replace(/^H/, '');
      if (!c) return;
      var head = c.charAt(0);
      if (head === 'T') {
        if (c.charAt(1) === 'd') out.push('관사');
        else if (c.charAt(1) === 'n') out.push('부정 소사');
        else out.push('소사');
        return;
      }
      if (head === 'V') {
        var st = V13_HE.stem[c.charAt(1)] || '', cj = V13_HE.conj[c.charAt(2)] || '';
        var pe = /([123])/.exec(c.slice(3)); var g = c.charAt(3) === 'c' ? '' : '';
        var g2 = /[123]([mfb])/.exec(c.slice(3)); var n2 = /[123][mfb]([spd])/.exec(c.slice(3));
        out.push('동사' + (st ? ' · ' + st : '') + (cj ? ' · ' + cj : '') +
          (pe ? ' · ' + pe[1] + '인칭' : '') + (g2 ? ' ' + (V13_HE.gn[g2[1]] || '') : '') + (n2 ? ' ' + (V13_HE.num[n2[1]] || '') : ''));
        return;
      }
      if (head === 'N' || head === 'A') {
        var typ = c.charAt(1), g3 = c.charAt(2), n3 = c.charAt(3), s3 = c.charAt(4);
        out.push((head === 'N' ? '명사' : '형용사') + (typ === 'p' ? ' 고유' : (head === 'N' && typ === 'c' ? ' 보통' : '')) +
          (V13_HE.gn[g3] ? ' · ' + V13_HE.gn[g3] : '') + (V13_HE.num[n3] ? ' ' + V13_HE.num[n3] : '') + (V13_HE.st[s3] ? ' ' + V13_HE.st[s3] : ''));
        return;
      }
      if (head === 'S') {
        var m4 = /p(\d)([mfb])([sp])/.exec(c);
        out.push('접미 대명사' + (m4 ? ' · ' + m4[1] + '인칭 ' + (V13_HE.gn[m4[2]] || '') + ' ' + (V13_HE.num[m4[3]] || '') : ''));
        return;
      }
      if (head === 'R') { out.push('전치사'); return; }
      if (head === 'C') { out.push('접속사'); return; }
      if (head === 'P') { out.push('대명사'); return; }
      if (head === 'M') { out.push('수사'); return; }
      if (head === 'D') { out.push('부사'); return; }
      if (head === 'G') { out.push('부정사'); return; }
      out.push(c);
    });
    return out.join(' + ');
  }
  function v13GrParse(code) {
    var c = String(code || '').trim();
    if (!c) return '';
    if (c.indexOf('-') < 0) return (V13_GR.pos[c] || '');
    var parts = c.split('-');
    var pos = parts[0].toUpperCase();
    if (pos === 'V' && parts.length >= 3) {
      var t = parts[1], pn = parts[2] || '';
      var out = [V13_GR.pos.V || '동사'];
      var ten = V13_GR.tense[t.charAt(0)] || '', vo = V13_GR.voice[t.charAt(1)] || '', mo = V13_GR.mood[t.charAt(2)] || '';
      out.push([ten, vo, mo].filter(Boolean).join(' '));
      var mm = /^([123])([SP])/.exec(pn);
      if (mm) out.push(V13_GR.pers[mm[1]] + ' ' + (V13_GR.num[mm[2]] || ''));
      return out.filter(Boolean).join(' · ');
    }
    if (['N', 'A', 'T', 'P', 'D', 'R'].indexOf(pos) >= 0) {
      var k = parts[1] || '';
      var out2 = [V13_GR.pos[pos] || ''];
      if (k.length >= 1) out2.push(V13_GR.case[k.charAt(0)] || '');
      if (k.length >= 2) out2.push(V13_GR.num[k.charAt(1)] || '');
      if (k.length >= 3) out2.push(V13_GR.gen[k.charAt(2)] || '');
      if (parts.indexOf('P') >= 0) out2.push('고유·지명 표시');
      return out2.filter(Boolean).join(' ');
    }
    return V13_GR.pos[pos] || '';
  }
  function v13MorphTok(wd) {
    var surf = wd[0] || '', tr = wd[1] || '', gl = wd[2] || '', st = wd[3] || '', gr = wd[4] || '';
    var he = /^H/.test(st) || /[\u0590-\u05FF]/.test(surf);
    var parse = he ? v13HeParse(gr) : v13GrParse(gr);
    var kg = st ? v13KoGloss(st, '') : '';
    return '<span class="mtok' + (he ? ' he' : ' gr') + '">' +
      '<b class="msurf" lang="' + (he ? 'he' : 'el') + '"' + (he ? ' dir="rtl"' : '') + '>' + esc(surf) + '</b>' +
      '<i class="mtr">' + esc(tr) + '</i>' +
      '<em class="mgl">' + esc(gl) + '</em>' +
      (st ? '<button class="mstr" data-act="v13strong" data-n="' + esc(st) + '">' + esc(st) + (kg ? ' ' + esc(kg.length > 10 ? kg.slice(0, 10) + '…' : kg) : '') + '</button>' : '') +
      '<span class="mgr" title="' + esc(gr + (parse ? ' — ' + parse : '')) + '">' + esc(gr) + (parse ? '<br><span class="mgrk">' + esc(parse) + '</span>' : '') + '</span></span>';
  }
  function v13MorphLine(words) {
    if (!words || !words.length) return '';
    return '<div class="mline">' + words.map(v13MorphTok).join('') + '</div>';
  }
  function v13MorphFill(b, ch) {
    var body = document.getElementById('chapbody'); if (!body) return;
    if (!body.querySelector('.mnote')) {
      var note = document.createElement('div'); note.className = 'ilnote mnote'; note.id = 'mnote';
      note.innerHTML = '🧬 <b>원어 형태론</b> — 각 단어의 원어 표면형(히브리어·헬라어 글자)과 음역, Strong\'s 번호, 형태론 코드와 풀이를 보여 줍니다. 원천: <b>STEPBible.org / Tyndale House Cambridge</b> TAHOT·TAGNT (CC BY 4.0). 코드 풀이는 주요 항목만 간략히 옮긴 것으로, 정확한 정의는 원 데이터의 형태론 표를 따릅니다. <span class="minfo">불러오는 중…</span>';
      body.insertBefore(note, body.firstChild);
    }
    v13EnsureKo().catch(function () { }).then(function () { return v13LoadMorph(b); }).then(function (d) {
      if (!v13CurIs(b.id, ch)) return;
      var body2 = document.getElementById('chapbody'); if (!body2) return;
      var info = body2.querySelector('.minfo'); if (info) info.textContent = '';
      Array.prototype.forEach.call(body2.querySelectorAll('.mline'), function (el) { el.remove(); });
      var chArr = (d.ch && d.ch[ch - 1]) || [];
      Array.prototype.forEach.call(body2.querySelectorAll('.vblock[data-v]'), function (vb) {
        var n = parseInt(vb.getAttribute('data-v'), 10) || 1;
        var html = v13MorphLine(chArr[n - 1]);
        if (!html) return;
        var div = document.createElement('div'); div.className = 'mline-wrap'; div.innerHTML = html;
        /* 기존 mline 제거 후 삽입 */
        var rows = vb.querySelectorAll('.vrow');
        var ref = rows[rows.length - 1];
        if (ref && ref.nextSibling) vb.insertBefore(div.firstChild, ref.nextSibling); else vb.appendChild(div.firstChild);
      });
    }, function () {
      var info2 = document.querySelector('.minfo');
      if (info2) info2.textContent = '형태론 데이터를 불러오지 못했습니다.';
    });
  }
  function v13InterlinearMorphBlock(b, ch, v) {
    return v13EnsureKo().catch(function () { }).then(function () { return v13LoadMorph(b); }).then(function (d) {
      var words = (d.ch && d.ch[ch - 1] && d.ch[ch - 1][v - 1]) || [];
      if (!words.length) return '<div class="v12note">이 절의 형태론 토큰이 없습니다(원 데이터의 절 구분 차이).</div>';
      return '<div class="mline-wrap" id="ilmorphwrap">' + v13MorphLine(words) + '</div>' +
        '<div class="v12note">원어 표면형·형태론: STEPBible.org / Tyndale House Cambridge — TAHOT(히브리어 구약)·TAGNT(헬라어 신약), CC BY 4.0. 형태론 코드는 ETCBC(히브리어)·로빈슨(헬라어) 체계이며, 아래 풀이는 앱이 주요 항목만 간략히 옮긴 것입니다.</div>';
    }, function () { return ''; });
  }

  /* ---------- v13.1 아틀라스: OpenBible 전체 지명 색인 선택 ---------- */
  function v13AtlasAllPlace(i) {
    if (!BC.atlasAll) return null;
    var a = BC.atlasAll.places[i]; if (!a) return null;
    return {
      id: '__x' + i, ko: a[0], en: a[0], lon: a[1], lat: a[2], t: a[4], sc: a[3], mod: a[5] || '',
      n: a[6], r: a[7] || [], dk: [a[0]], est: (a[3] || 0) < 100,
      d: 'OpenBible.info 지명 색인의 항목입니다. 한국어 해설은 아직 없어 원어·영문 지명, 현대 지명, 좌표, 출현 구절과 성경 사전 표제어만 보여 줍니다.'
    };
  }
  function v13AtlasSelectX(i) {
    if (!BC.atlasAll) return;
    var pl = v13AtlasAllPlace(i); if (!pl) return;
    ATLAS.sel = 'x' + i;
    var svg = v13AtlasSvgEl();
    if (svg) {
      Array.prototype.forEach.call(svg.querySelectorAll('.pl'), function (g) { g.classList.remove('sel'); });
      Array.prototype.forEach.call(svg.querySelectorAll('#atlasAll > g'), function (g) { g.classList.toggle('sel', g.getAttribute('data-plx') === String(i)); });
    }
    v13AtlasPanTo(pl.lon, pl.lat, 260, 180);
    var rs = document.getElementById('atlasres'); if (rs) { rs.classList.remove('on'); rs.innerHTML = ''; }
    var card = document.getElementById('atlascard');
    if (card) { card.classList.remove('empty'); card.innerHTML = v13PlaceCardHtml(pl, 'x' + i); v13AtlasDict(pl, i); }
  }
  function v13_1AboutHtml() {
    return '<h3>9. v13.1 현대 한국어·원어 형태론·지명 색인 자료와 라이선스</h3>' +
      '<p class="block"><b>PLAY X 현대 한국어 병렬</b>: <b>PLAY X 번역(플레이엑스) · 번역: 김무송 · CC BY 4.0</b> (https://github.com/PLAYX1/playx-bible). 66권 31,103절을 권별 파일(data/playx/)로 나누어 지연 로딩하고, 개역한글·KJV와 절 번호를 맞춰 병렬로 보여 줍니다. 절 구분이 다른 3개 장(아가 6장·고후 13장·요삼 1장)은 안내를 띄우고 남는 절을 표시합니다. 출력 형식 변환 외에 본문 내용은 바꾸지 않았습니다.</p>' +
      '<p class="block"><b>원어 형태론(표면형·Strong\'s·형태론 코드)</b>: <b>STEPBible.org / Tyndale House Cambridge — STEPBible-Data</b>의 TAHOT(히브리어 구약 성경 태깅)와 TAGNT(헬라어 신약 성경 태깅), 라이선스 <b>CC BY 4.0</b> (https://github.com/STEPBible/STEPBible-Data, https://STEPBible.github.io/STEPBible-Data). 66권 425,452개 단어 토큰을 권별 파일(data/morph/)로 지연 로딩합니다. 형태론 코드는 원 데이터의 ETCBC(히브리어)·로빈슨(헬라어) 체계를 그대로 보여 주며, 앱이 붙인 한국어 풀이(동사·아오리스트 능동태 직설법 등)는 주요 항목만 간략히 옮긴 참고용입니다. 단어 뜻은 원 데이터의 영어 간략 글로스입니다.</p>' +
      '<p class="block"><b>성경지도 전체 지명 색인</b>: v13.0의 한국어 해설 91곳에 더해, <b>OpenBible.info Bible-Geocoding-Data</b>(CC BY 4.0)의 고대 지명 1,244곳을 추가해 모두 1,335곳을 담았습니다(좌표·신뢰도 점수·현대 지명·출현 구절 3개). 한국어 해설이 없는 지명은 원어·영문 이름과 기본 정보만 보여 줍니다. 지도에서 확대하면 전체 지명 점이 표시됩니다.</p>' +
      '<p class="block"><b>참고(아직 넣지 않은 것)</b>: crizin/bible-db의 의미 카테고리(18도메인) 분류는 용량·검증 일정상 v13.2 후속 과제로 남겼습니다.</p>';
  }
  document.addEventListener('click', function (e) {
    var act = e.target.closest('[data-act]'); if (!act) return;
    var a = act.getAttribute('data-act'); if (!a) return;
    if (a === 'v13pxquick') {
      V.par = (V.par === 'px') ? 'off' : 'px'; saveV();
      render({ keepScroll: true });
      toast(V.par === 'px' ? 'PLAY X 현대 한국어 병렬 — 개역한글 아래에 함께 봅니다' : 'PLAY X 병렬을 껐어요');
      return;
    }
    if (a === 'v13morph') {
      V.morph = !V.morph; saveV();
      render({ keepScroll: true });
      toast(V.morph ? '원어 형태론 — 단어별 표면형·Strong\'s·형태론을 보여 줍니다' : '형태론 표시를 껐어요');
      return;
    }
    if (a === 'v13apickx') {
      var rs = document.getElementById('atlasres'); if (rs) { rs.classList.remove('on'); rs.innerHTML = ''; }
      ATLAS.route = ''; ATLAS.step = -1; ATLAS.playing = false;
      v13AtlasSelectX(parseInt(act.getAttribute('data-i'), 10) || 0); return;
    }
  });

  /* ---------- boot ---------- */
  window.addEventListener('hashchange', function () {
    var cur = routeNow();
    if (NAV[NAV.length - 1] !== cur) { NAV.push(cur); if (NAV.length > 60) NAV.shift(); }
    render();
  });
  window.addEventListener('popstate', function () {
    if (EXITING) return;
    var cur = routeNow();
    if (SHEET_CLOSING) {
      SHEET_CLOSING = false;
      if (AFTER_SHEET_NAV) { var adest = AFTER_SHEET_NAV; AFTER_SHEET_NAV = null; goTo(adest); }
      return;
    }
    if (SHEET_OPEN) { closeSheet(false); return; }
    if (NAV[NAV.length - 1] !== cur) {
      var idx = NAV.lastIndexOf(cur);
      if (idx >= 0) NAV = NAV.slice(0, idx + 1);
      else { NAV.push(cur); if (NAV.length > 60) NAV.shift(); }
      return;
    }
    if (EXIT_ARMED && Date.now() - EXIT_AT < 2000 && cur === '#/home') {
      EXIT_ARMED = false;
      EXITING = true;
      history.back();
      return;
    }
    if (cur !== '#/home') {
      var dest = isRootRoute(cur) ? '#/home' : parentRoute(cur);
      NAV = [dest];
      location.hash = dest;
      pushGuard();
      return;
    }
    EXIT_ARMED = true;
    EXIT_AT = Date.now();
    toast('한 번 더 누르면 앱이 종료됩니다');
    pushGuard();
  });

  applyPref();
  if (!location.hash) location.hash = '#/home';
  NAV = [routeNow()];
  pushGuard();
  render();

  /* 하단 고정 바가 탭 바 위에 정확히 붙도록 탭 실제 높이를 재어 둔다 */
  function syncNavHeight() {
    var nav = document.getElementById('tabs');
    if (!nav) return;
    document.documentElement.style.setProperty('--navh', nav.offsetHeight + 'px');
  }
  /* 코스 줄이 붙은 하단 바는 높이가 달라진다 — 본문 아래 여백을 실제 높이로 맞춘다 */
  function syncBarHeight() {
    var bar = document.querySelector('#view .rdbar');
    var h = bar ? Math.ceil(bar.offsetHeight) : 0;
    document.documentElement.style.setProperty('--rdbarh', h + 'px');
  }
  syncNavHeight();
  window.addEventListener('resize', syncNavHeight);
  window.addEventListener('resize', syncBarHeight);
  window.addEventListener('orientationchange', syncNavHeight);
  window.addEventListener('orientationchange', syncBarHeight);

  if ('serviceWorker' in navigator && location.protocol === 'https:' && !QA_MODE) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { });
    });
  }

  /* 유휴 시간 선반입 — 첫 화면·본문 읽기를 막지 않으려고 load 뒤 1.5초(유휴)에 나머지 묶음을 받아 둔다.
     탭에 들어갈 때는 이미 준비되어 바로 그리고, 늦게 들어가도 지연 로딩 경로가 그대로 동작한다. */
  function prewarmLazy() {
    ['bg', 'word', 'per'].forEach(function (g) { needGroup(g).catch(function () { }); });
  }
  window.addEventListener('load', function () {
    setTimeout(function () {
      if (window.requestIdleCallback) window.requestIdleCallback(prewarmLazy, { timeout: 3000 });
      else prewarmLazy();
    }, 1500);
  });
})();
