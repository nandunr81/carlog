/* Service Book — a static workshop app. Data lives in data/garage.json and data/vehicles/<id>.json. */
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const n = (v) => nf.format(Math.round(v));
  const rs = (v) => 'Rs ' + n(v);
  const kmS = (v) => n(v) + ' km';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fd = (s) => { const d = pd(s); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const DAY = 864e5;
  const short = (v) => (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'K' : n(v));

  const TYPES = {
    'General service': '#22a565',
    'Service + repairs': '#f5b82e',
    'Repair & maintenance': '#f2662f',
    'Tyres & wheels': '#8b95a5',
  };
  const CATS = {
    'Oil & filters': '#22a565', 'Service labour': '#a3a9b3', 'Brakes': '#e5483f', 'Hybrid battery': '#8b5cf6',
    'Transmission': '#14b8a6', 'Suspension & drivetrain': '#f2662f', 'Cooling': '#38bdf8', 'Engine': '#a16207',
    'Tyres & wheels': '#64748b', 'Other': '#f5b82e',
  };
  const typeC = (t) => TYPES[t] || '#888';
  const catC = (c) => CATS[c] || '#888';
  const TABS = [['overview', 'Overview'], ['dash', 'Night dash'], ['history', 'Service history'], ['parts', 'Parts & jobs'], ['costs', 'Costs'], ['docs', 'Documents'], ['info', 'Vehicle info'], ['perkm', 'Cost per km']];

  const S = { range: { key: 'all', from: '', to: '' }, garage: null, cache: {}, v: null, tab: 'overview', psort: 'run', f: { q: '', type: '', year: '', cat: '', comp: '' }, open: new Set(), lb: { list: [], i: 0 } };
  let observers = [];

  /* ---------- theme: auto (by time of day), light or dark ---------- */
  const DARK_FROM = 18, DARK_UNTIL = 6; // dark from 6 pm to 6 am in Auto
  const THEMES = ['auto', 'light', 'dark'];
  function themePref() { try { const p = localStorage.getItem('sb-theme'); return THEMES.includes(p) ? p : 'auto'; } catch (e) { return 'auto'; } }
  function themeFor(pref) { if (pref !== 'auto') return pref; const h = new Date().getHours(); return h >= DARK_FROM || h < DARK_UNTIL ? 'dark' : 'light'; }
  function applyTheme() {
    const root = document.documentElement, want = S.v && S.tab === 'dash' ? 'dark' : themeFor(themePref()); // the night dash is always dark
    if (root.dataset.theme === want) return;
    root.classList.add('theme-switching');          // swap colours in one frame, no staggered transitions
    root.dataset.theme = want;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  }
  function themeButton() {
    const p = themePref();
    const label = p === 'auto' ? `Theme: Auto (dark from ${DARK_FROM % 12} pm to ${DARK_UNTIL} am)` : 'Theme: ' + (p === 'light' ? 'Light' : 'Dark');
    const ico = p === 'light' ? '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'
      : p === 'dark' ? '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'
      : '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>';
    return `<button type="button" class="theme-btn" id="themeBtn" title="${esc(label)}" aria-label="${esc(label)}. Click to change"><svg viewBox="0 0 24 24" aria-hidden="true">${ico}</svg></button>`;
  }
  function bindTheme() {
    const b = $('#themeBtn'); if (!b) return;
    b.addEventListener('click', () => {
      const next = THEMES[(THEMES.indexOf(themePref()) + 1) % THEMES.length];
      try { localStorage.setItem('sb-theme', next); } catch (e) { /* storage unavailable */ }
      applyTheme();
      b.outerHTML = themeButton(); bindTheme(); $('#themeBtn').focus();
    });
  }
  applyTheme();
  setInterval(() => { if (themePref() === 'auto') applyTheme(); }, 60000);
  addEventListener('visibilitychange', () => { if (!document.hidden) applyTheme(); });

  /* ---------- smooth scrolling (Lenis) ---------- */
  // Wheel and trackpad scrolling eases to a stop. Touch scrolling stays native. Off for reduced motion.
  let lenis = null;
  function initLenis() {
    // Native scrolling tracks the wheel 1:1, so smooth scrolling stays off unless asked for.
    if (!S.smoothScroll) return;
    if (lenis || !window.Lenis || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    lenis = new window.Lenis({ autoRaf: true, lerp: 0.1, smoothWheel: true, wheelMultiplier: 1, allowNestedScroll: true });
  }
  const scrollLock = (on) => { if (lenis) { if (on) lenis.stop(); else lenis.start(); } };
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
    if (e.matches && lenis) { lenis.destroy(); lenis = null; } else if (!e.matches) initLenis();
  });

  /* ---------- motion helpers ---------- */
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let firstVisit = true;
  try { firstVisit = !sessionStorage.getItem('sb-anim'); } catch (e) { /* storage unavailable */ }
  const markAnimated = () => { firstVisit = false; try { sessionStorage.setItem('sb-anim', '1'); } catch (e) { /* storage unavailable */ } };
  const shouldIntro = () => firstVisit && !reduceMotion();
  S.ind = {};
  // Remember where the sliding indicators were before a re-render, then glide them to the new spot.
  function captureIndicators() {
    $$('[data-ind]').forEach((el) => { S.ind[el.dataset.ind] = el.style.transform ? { t: el.style.transform, w: el.style.width } : null; });
  }
  function placeIndicators() {
    $$('[data-ind]').forEach((ind) => {
      const box = ind.parentElement, act = $(ind.dataset.active, box);
      if (!act) { ind.style.opacity = '0'; return; }
      const b = box.getBoundingClientRect(), a = act.getBoundingClientRect();
      const kind = ind.dataset.ind;
      const sl = box.scrollLeft || 0;
      const t = kind === 'nav' ? `translate(${a.left - b.left + sl + a.width / 2 - 2}px, ${a.bottom - b.top - 2}px)` : `translate(${a.left - b.left + sl}px, ${a.top - b.top}px)`;
      const w = kind === 'nav' ? '4px' : a.width + 'px', h = kind === 'nav' ? '4px' : a.height + 'px';
      const prev = S.ind[kind];
      ind.style.transition = 'none';
      if (prev && !reduceMotion()) { ind.style.transform = prev.t; ind.style.width = prev.w; ind.style.height = h; ind.getBoundingClientRect(); ind.style.transition = ''; }
      ind.style.transform = t; ind.style.width = w; ind.style.height = h; ind.style.opacity = '1';
    });
  }
  addEventListener('resize', () => { $$('[data-ind]').forEach((i) => { i.style.transition = 'none'; }); S.ind = {}; placeIndicators(); });

  /* ---------- date range ---------- */
  const RANGES = [['all', 'All time'], ['year', 'This year'], ['month', 'This month'], ['week', 'This week'], ['custom', 'Custom']];
  const iso = (dt) => dt.toISOString().slice(0, 10);
  const todayISO = () => { const t = new Date(); return iso(new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()))); };
  function loadRange() { try { const r = JSON.parse(localStorage.getItem('sb-range') || 'null'); if (r && RANGES.some((x) => x[0] === r.key)) return r; } catch (e) { /* storage unavailable */ } return { key: 'all', from: '', to: '' }; }
  function saveRange() { try { localStorage.setItem('sb-range', JSON.stringify(S.range)); } catch (e) { /* storage unavailable */ } }
  function bounds() {
    const t = new Date(), today = todayISO(), k = S.range.key;
    if (k === 'year') return [t.getFullYear() + '-01-01', today];
    if (k === 'month') return [iso(new Date(Date.UTC(t.getFullYear(), t.getMonth(), 1))), today];
    if (k === 'week') { const dow = (t.getDay() + 6) % 7; return [iso(new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate() - dow))), today]; }
    if (k === 'custom') return [S.range.from || null, S.range.to || null];
    return [null, null];
  }
  const inRange = (s) => { const [a, b] = bounds(); return (!a || s >= a) && (!b || s <= b); };
  function rangeLabel() { const [a, b] = bounds(); if (!a && !b) return 'All records'; return (a ? fd(a) : 'First record') + ' – ' + (b ? fd(b) : 'today'); }
  function rangeDerive(v) { const vis = v.visits.filter((x) => inRange(x.date)); return vis.length ? derive({ ...v, visits: vis }) : null; }
  function rangeBar() {
    const k = S.range.key, r = S.v && S.v.r, cnt = r ? r.visits.length : 0;
    return `<div class="rangebar" id="rangeBar"><div class="seg" role="group" aria-label="Date range"><span class="seg-ind" data-ind="seg" data-active="[aria-pressed=true]" aria-hidden="true"></span>${RANGES.map(([key, l]) => `<button type="button" data-range="${key}" aria-pressed="${k === key}">${esc(l)}</button>`).join('')}</div>
      <span class="range-label">${esc(rangeLabel())} · ${cnt ? n(cnt) + ' visit' + (cnt === 1 ? '' : 's') : 'no visits'}</span></div>`;
  }
  function bindRange() {
    const seg = $('#rangeBar .seg'), on = seg && $('[aria-pressed=true]', seg);
    if (seg && on && seg.scrollWidth > seg.clientWidth) seg.scrollLeft = on.offsetLeft - (seg.clientWidth - on.offsetWidth) / 2;
    $$('[data-range]').forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.range;
      if (key === 'custom') { openRangeModal(b); return; }
      if (key === S.range.key) return;
      S.range = { ...S.range, key }; S.rangeSwap = true;
      const y = scrollY;
      saveRange(); renderVehicle();
      if (y) requestAnimationFrame(() => scrollTo(0, y));
    }));
  }
  S.range = loadRange();

  /* ---------- custom range calendar (centred popup) ---------- */
  const RM = { start: null, end: null, view: null, ret: null, timer: 0 };
  const rmEl = () => $('#rangeModal');
  const wideCal = () => innerWidth >= 700;
  function openRangeModal(trigger) {
    const m = rmEl();
    RM.ret = trigger || document.activeElement;
    RM.start = S.range.key === 'custom' ? S.range.from || null : null;
    RM.end = S.range.key === 'custom' ? S.range.to || null : null;
    const base = pd(RM.end || RM.start || todayISO());
    RM.view = d3.utcMonth.floor(wideCal() ? d3.utcMonth.offset(base, -1) : base);
    clearTimeout(RM.timer);
    renderRM();
    m.hidden = false; m.getBoundingClientRect(); m.classList.add('open'); scrollLock(true);
    const f = $('.day.start', m) || $('.day.today', m) || $('.day', m); if (f) f.focus();
  }
  function closeRangeModal() {
    const m = rmEl();
    m.classList.remove('open'); scrollLock(false);
    RM.timer = setTimeout(() => { m.hidden = true; }, reduceMotion() ? 0 : 170);
    if (RM.ret && document.contains(RM.ret)) RM.ret.focus();
  }
  function monthGrid(first) {
    const visitDays = new Set((S.v ? S.v.visits : []).map((x) => x.date));
    const today = todayISO();
    const lead = (first.getUTCDay() + 6) % 7; // Monday first
    const days = d3.utcDay.count(first, d3.utcMonth.offset(first, 1));
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<span class="day-pad"></span>');
    for (let k = 0; k < days; k++) {
      const dt = d3.utcDay.offset(first, k), s = iso(dt);
      const cls = ['day'];
      if (s === today) cls.push('today');
      if (RM.start && s === RM.start) cls.push('start');
      if (RM.end && s === RM.end) cls.push('end');
      if (RM.start && RM.end && s > RM.start && s < RM.end) cls.push('in');
      if (visitDays.has(s)) cls.push('visit');
      cells.push(`<button type="button" class="${cls.join(' ')}" data-d="${s}" aria-label="${esc(fd(s))}${visitDays.has(s) ? ', workshop visit' : ''}" aria-pressed="${s === RM.start || s === RM.end}">${dt.getUTCDate()}</button>`);
    }
    return `<div class="cal"><div class="cal-title">${MON[first.getUTCMonth()]} ${first.getUTCFullYear()}</div>
      <div class="cal-dow">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div></div>`;
  }
  function renderRM() {
    const m = rmEl();
    const months = wideCal() ? 2 : 1;
    const t = todayISO();
    const presets = [['Last 30 days', iso(d3.utcDay.offset(pd(t), -29)), t], ['Last 90 days', iso(d3.utcDay.offset(pd(t), -89)), t],
      ['Last 12 months', iso(d3.utcDay.offset(d3.utcYear.offset(pd(t), -1), 1)), t]];
    const thisYear = new Date().getFullYear();
    const firstYear = Math.min(S.v && S.v.imported ? +S.v.imported.date.slice(0, 4) : thisYear, S.v ? +S.v.d.first.date.slice(0, 4) : thisYear);
    const years = d3.range(firstYear, thisYear + 1);
    const recYears = new Set((S.v ? S.v.visits : []).map((x) => x.date.slice(0, 4)));
    const vy = RM.view.getUTCFullYear(), vm = RM.view.getUTCMonth();
    const sel = RM.start ? fd(RM.start) + ' – ' + (RM.end ? fd(RM.end) : 'pick an end date') : 'Pick a start date';
    m.innerHTML = `<div class="rm-panel" data-lenis-prevent>
      <div class="rm-head"><div><h2 id="rmTitle">Custom range</h2><p class="hint">Days with a workshop visit have an orange dot.</p></div>
        <div class="rm-nav"><select class="sel sm" id="rmMonth" aria-label="Month">${MON.map((m, i) => `<option value="${i}" ${i === vm ? 'selected' : ''}>${m}</option>`).join('')}</select><select class="sel sm" id="rmYear" aria-label="Year">${years.slice().reverse().map((y) => `<option ${y === vy ? 'selected' : ''}>${y}</option>`).join('')}</select><button type="button" class="round" data-step="-1" aria-label="Previous month"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><button type="button" class="round" data-step="1" aria-label="Next month"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div></div>
      <div class="rm-presets">${presets.map(([l, a, b]) => `<button type="button" class="pill-btn" data-a="${a}" data-b="${b}">${esc(l)}</button>`).join('')}</div>
      <div class="rm-years"><span class="lbl">Whole year</span>${years.filter((y) => recYears.has(String(y)) || y === thisYear).slice().reverse().map((y) => `<button type="button" class="pill-btn ${RM.start === y + '-01-01' && RM.end === (y === thisYear ? t : y + '-12-31') ? 'on' : ''}" data-a="${y}-01-01" data-b="${y === thisYear ? t : y + '-12-31'}">${y}</button>`).join('')}</div>
      <div class="rm-months">${Array.from({ length: months }, (_, i) => monthGrid(d3.utcMonth.offset(RM.view, i))).join('')}</div>
      <div class="rm-foot"><span class="rm-sel">${esc(sel)}</span>
        <div class="rm-actions"><button type="button" class="pill-btn" id="rmCancel">Cancel</button><button type="button" class="pill-btn primary" id="rmApply" ${RM.start ? '' : 'disabled'}>Apply</button></div></div></div>`;
    $$('.day', m).forEach((b) => {
      b.addEventListener('click', () => {
        const s = b.dataset.d;
        if (!RM.start || RM.end) { RM.start = s; RM.end = null; }
        else if (s < RM.start) { RM.end = RM.start; RM.start = s; }
        else RM.end = s;
        renderRM(); const f = $(`.day[data-d="${s}"]`, m); if (f) f.focus();
      });
      b.addEventListener('pointerenter', () => {
        if (!RM.start || RM.end) return;
        const s = b.dataset.d, [lo, hi] = s < RM.start ? [s, RM.start] : [RM.start, s];
        $$('.day', m).forEach((x) => x.classList.toggle('preview', x.dataset.d > lo && x.dataset.d < hi));
      });
    });
    $('.rm-months', m).addEventListener('pointerleave', () => $$('.day.preview', m).forEach((x) => x.classList.remove('preview')));
    $$('[data-step]', m).forEach((b) => b.addEventListener('click', () => { RM.view = d3.utcMonth.offset(RM.view, +b.dataset.step); renderRM(); $(`[data-step="${b.dataset.step}"]`, m).focus(); }));
    const jump = () => { RM.view = new Date(Date.UTC(+$('#rmYear', m).value, +$('#rmMonth', m).value, 1)); renderRM(); };
    $('#rmMonth', m).addEventListener('change', () => { jump(); $('#rmMonth', m).focus(); });
    $('#rmYear', m).addEventListener('change', () => { jump(); $('#rmYear', m).focus(); });
    $$('.rm-presets [data-a], .rm-years [data-a]', m).forEach((b) => b.addEventListener('click', () => { RM.start = b.dataset.a; RM.end = b.dataset.b; RM.view = d3.utcMonth.floor(wideCal() ? d3.utcMonth.offset(pd(RM.end), -1) : pd(RM.end)); renderRM(); }));
    $('#rmCancel', m).addEventListener('click', closeRangeModal);
    $('#rmApply', m).addEventListener('click', () => {
      if (!RM.start) return;
      S.range = { key: 'custom', from: RM.start, to: RM.end || RM.start };
      saveRange(); renderVehicle();
      S.rangeSwap = true; RM.ret = $('[data-range=custom]'); closeRangeModal();
    });
  }
  rmEl().addEventListener('click', (e) => { if (e.target === rmEl()) closeRangeModal(); });
  document.addEventListener('keydown', (e) => {
    const m = rmEl();
    if (!m.classList.contains('open')) return;
    if (e.key === 'Escape') { e.preventDefault(); closeRangeModal(); return; }
    if (e.key === 'Tab') { // keep focus inside the popup
      const f = $$('button:not([disabled])', m); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  /* ---------- data ---------- */
  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return r.json();
  }

  function derive(v) {
    const visits = v.visits.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const first = visits[0], last = visits[visits.length - 1];
    const total = d3.sum(visits, (x) => x.total);
    const days = (pd(last.date) - pd(first.date)) / DAY;
    const kmYear = days > 0 ? ((last.km - first.km) / days) * 365 : 0;
    const now = Date.now();
    const estNow = Math.round((last.km + (kmYear * (now - pd(last.date))) / DAY / 365) / 100) * 100;
    const oilVisits = visits.filter((x) => x.items.some((i) => i.component === 'Engine oil'));
    const lastOil = oilVisits[oilVisits.length - 1] || null;
    const dueFrom = visits.filter((x) => x.next_due && x.next_due.km).pop() || null;
    const interval = dueFrom ? dueFrom.next_due.km - dueFrom.km : (v.service_interval || {}).km || 5000;
    const due = dueFrom ? dueFrom.next_due : lastOil ? { km: lastOil.km + interval, date: null } : null;
    const comps = new Map();
    visits.forEach((x) => x.items.forEach((i) => {
      if (!i.component) return;
      const c = comps.get(i.component) || { component: i.component, category: i.category, visits: new Set(), total: 0, last: null };
      c.visits.add(x.id); c.total += i.amount; c.last = x; c.category = i.category;
      comps.set(i.component, c);
    }));
    const catOrder = Object.keys(CATS);
    const components = Array.from(comps.values()).map((c) => ({ ...c, times: c.visits.size, since: last.km - c.last.km }))
      .sort((a, b) => catOrder.indexOf(a.category) - catOrder.indexOf(b.category) || a.component.localeCompare(b.component));
    const gaps = [];
    for (let k = 1; k < oilVisits.length; k++) {
      const a = oilVisits[k - 1], b = oilVisits[k];
      gaps.push({ from: a, to: b, km: b.km - a.km, months: Math.round((pd(b.date) - pd(a.date)) / DAY / 30.44) });
    }
    const big = d3.sum(visits.flatMap((x) => x.items).filter((i) => i.component === 'HV battery' || i.component === 'ECB brake pump'), (i) => i.amount);
    return {
      visits, first, last, total, kmYear: Math.round(kmYear / 100) * 100, estNow, oilVisits, lastOil, due, interval,
      dueDays: due && due.date ? Math.round((pd(due.date) - now) / DAY) : null,
      overdueRecorded: due ? last.km - due.km : null, overdueEst: due ? estNow - due.km : null,
      perKm: last.km > first.km ? total / (last.km - first.km) : 0,
      components, gaps, openAdv: v.advisories.filter((a) => a.status === 'Open'), bigShare: total ? Math.round((big / total) * 100) : 0,
      years: Array.from(new Set(visits.map((x) => x.date.slice(0, 4)))).sort(),
    };
  }

  /* ---------- reminders you mark done (kept in this browser) ---------- */
  const DONE_KEY = 'sb-done-v1';
  function loadDone() { try { return JSON.parse(localStorage.getItem(DONE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveDone(m) { try { localStorage.setItem(DONE_KEY, JSON.stringify(m)); } catch (e) { /* storage unavailable */ } }
  function applyDone(v) {
    const m = loadDone()[v.id] || {};
    v.advisories.forEach((a) => {
      if (!a._base) a._base = { status: a.status, done: a.done };
      const when = m[a.id];
      if (when && a._base.status !== 'Done') { a.status = 'Done'; a.done = when; a.local = true; }
      else { a.status = a._base.status; a.done = a._base.done; a.local = false; }
    });
  }
  function setDone(id, on) {
    if (!S.v) return;
    const all = loadDone(), m = all[S.v.id] || {};
    if (on) m[id] = new Date().toLocaleDateString('en-CA'); else delete m[id];
    if (Object.keys(m).length) all[S.v.id] = m; else delete all[S.v.id];
    saveDone(all);
    applyDone(S.v); S.v.d = derive(S.v);
    const y = scrollY; renderVehicle(); requestAnimationFrame(() => scrollTo(0, y));
  }
  const canMark = (a) => a._base && a._base.status === 'Open';
  const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function doneBtn(a, label, compact) {
    if (!canMark(a)) return '';
    return a.local
      ? `<button type="button" class="mark-btn undo${compact ? ' compact' : ''}" data-undo="${esc(a.id)}" data-title="${esc(label)}" aria-label="Undo: ${esc(label)}">Undo</button>`
      : `<button type="button" class="mark-btn${compact ? ' compact' : ''}" data-done="${esc(a.id)}" data-title="${esc(label)}" aria-label="Mark as done: ${esc(label)}" title="Mark as done">${tick}${compact ? '' : '<span>Mark as done</span>'}</button>`;
  }
  let toastTimer = null;
  function toast(msg, undo) {
    let t = $('#toast');
    if (!t) { document.body.insertAdjacentHTML('beforeend', '<div id="toast" class="toast" role="status" aria-live="polite"></div>'); t = $('#toast'); }
    clearTimeout(toastTimer);
    t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button" class="toast-undo">Undo</button>' : ''}`;
    if (undo) $('.toast-undo', t).addEventListener('click', () => { hideToast(); undo(); });
    t.classList.add('show');
    toastTimer = setTimeout(hideToast, 5000);
  }
  function hideToast() { const t = $('#toast'); if (t) t.classList.remove('show'); }
  function markDone(b) {
    const id = b.dataset.done, title = b.dataset.title || 'Reminder';
    if (b.classList.contains('busy')) return;
    b.classList.add('busy', 'is-done');
    if (navigator.vibrate) { try { navigator.vibrate(10); } catch (e) { /* not supported */ } }
    const row = b.closest('li');
    if (row) row.classList.add('leaving');
    setTimeout(() => {
      setDone(id, true);
      toast(title + ' marked done', () => { setDone(id, false); toast(title + ' moved back to open'); });
    }, reduceMotion() ? 120 : 320);
  }

  async function loadVehicle(id) {
    if (S.cache[id]) return S.cache[id];
    const meta = S.garage.vehicles.find((x) => x.id === id);
    const v = await getJSON(meta.file);
    applyDone(v);
    v.d = derive(v);
    S.cache[id] = v;
    return v;
  }

  function dueStatus(d) {
    if (!d.due) return { cls: 'ok', pill: 'g', text: 'No due point on file' };
    if (d.overdueRecorded > 0) return { cls: 'bad', pill: 'r', text: 'Service overdue' };
    if (d.overdueEst > 0) return { cls: 'bad', pill: 'r', text: 'Service likely due' };
    if (d.due.km - d.estNow < 1500 || (d.dueDays != null && d.dueDays < 21)) return { cls: 'warn', pill: 'o', text: 'Service due soon' };
    return { cls: 'ok', pill: 'g', text: 'Service on track' };
  }

  /* ---------- routing ---------- */
  async function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    closeTip();
    if (!S.garage) return;
    const veh = S.garage.vehicles.find((x) => h === x.id || h.startsWith(x.id + '-'));
    if (!veh) { S.v = null; return renderGarage(); }
    const tab = h === veh.id ? 'overview' : h.slice(veh.id.length + 1);
    const prevTab = S.tab;
    S.tab = TABS.some((t) => t[0] === tab) ? tab : 'overview';
    if (S.tab === 'history' && prevTab !== 'history') S.hTab = 'all';
    if (!S.v || S.v.id !== veh.id) { S.f = { q: '', type: '', year: '', cat: '', comp: '' }; S.open.clear(); }
    try { S.v = await loadVehicle(veh.id); } catch (e) { $('#main').innerHTML = '<p class="empty">Could not load this vehicle’s records.</p>'; return; }
    renderVehicle();
  }
  const go = (tab) => { const id = S.v.id; location.hash = tab === 'overview' ? id : id + '-' + tab; };

  /* ---------- shell ---------- */
  const plate = (p) => `<span class="plate"><span class="prov">${esc(p.province)}</span>${esc(p.number)}</span>`;
  const ICONS = {
    overview: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    dash: '<path d="M4.6 18.5a9 9 0 1 1 14.8 0"/><path d="M12 13.5l4-4.5"/><circle cx="12" cy="13.5" r="1.4"/>',
    garage: '<path d="M3 15l1.7-5a2 2 0 0 1 1.9-1.4h10.8a2 2 0 0 1 1.9 1.4L21 15v3H3z"/><circle cx="7.5" cy="18" r="1.6"/><circle cx="16.5" cy="18" r="1.6"/><path d="M3 15h18"/>',
    history: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.3-3.3a6 6 0 0 1-7.9 7.9l-6.3 6.3a2.1 2.1 0 0 1-3-3l6.3-6.3a6 6 0 0 1 7.9-7.9z"/>',
    parts: '<path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z"/><circle cx="12" cy="12" r="3.3"/>',
    costs: '<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>',
    info: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    docs: '<path d="M6.5 3h7.5l4 4v14h-11.5z"/><path d="M14 3v4h4M9.5 12h5M9.5 16h5"/>',
  };
  const NAV = [['overview', 'Overview'], ['dash', 'Night dash'], ['history', 'Service history'], ['parts', 'Parts & jobs'], ['costs', 'Costs'], ['info', 'Vehicle info & follow-ups'], ['docs', 'Documents']];
  const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;

  const NAV_SHORT = { overview: 'Overview', dash: 'Dash', garage: 'Garage', history: 'History', parts: 'Parts', costs: 'Costs', info: 'Follow-ups', docs: 'Docs' };
  function hello(title, sub, right = '') {
    const vid = S.v ? S.v.id : S.garage.vehicles[0] && S.garage.vehicles[0].id;
    const cur = S.v ? (S.tab === 'perkm' ? 'costs' : S.tab) : '';
    const links = NAV.map(([k, l]) => {
      const href = vid ? '#' + (k === 'overview' ? vid : vid + '-' + k) : '#garage';
      return `<a class="nav-i" href="${esc(href)}" title="${esc(l)}" ${cur === k ? 'aria-current="page"' : ''}><span class="ic">${icon(k)}</span><small>${esc(NAV_SHORT[k])}</small></a>`;
    }).join('');
    return `<header class="topbar">
      <div class="tb-left"><a class="brand" href="#${esc(vid || 'garage')}" aria-label="Home"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="3.2" stroke-dasharray="58 18" stroke-linecap="round" transform="rotate(130 16 16)"/><path d="M16 16 L23.5 10" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><circle cx="16" cy="16" r="3.2" fill="currentColor"/></svg></a>
        <div class="greet"><b>${esc(title)}</b><span>${esc(sub)}</span></div>${S.v && S.tab === 'dash' ? '' : themeButton()}</div>
      <nav class="icons" aria-label="Sections"><span class="nav-ind" data-ind="nav" data-active="[aria-current=page]" aria-hidden="true"></span>${links}</nav>
      <div class="tb-right">${right}</div></header>
      <div class="minibar" id="minibar">
        <button type="button" class="mb-name" title="Back to top">${esc(sub)}</button>
        <nav class="mb-nav" aria-label="Sections">${NAV.map(([k, l]) => `<a class="mb-link" href="${esc(vid ? '#' + (k === 'overview' ? vid : vid + '-' + k) : '#garage')}" ${cur === k ? 'aria-current="page"' : ''}>${esc(NAV_SHORT[k])}</a>`).join('')}</nav>
        <div class="mb-right">${right ? `<div class="mb-seg" role="group" aria-label="Date range">${RANGES.map(([key, l]) => `<button type="button" data-range="${key}" aria-pressed="${S.range.key === key}">${esc(l)}</button>`).join('')}</div>` : ''}</div>
      </div>`;
  }
  function greeting() {
    const h = new Date().getHours();
    const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    return S.garage.owner ? part + ', ' + S.garage.owner : part;
  }

  async function renderGarage() {
    disconnect(); applyTheme();
    const cards = [];
    for (const x of S.garage.vehicles) {
      let v = null; try { v = await loadVehicle(x.id); } catch (e) { /* plain card below */ }
      if (!v) { cards.push(`<a class="tile vcard" href="#${esc(x.id)}">${plate(x.plate)}<p class="hint">Records could not be loaded.</p></a>`); continue; }
      const d = v.d, st = dueStatus(d);
      cards.push(`<a class="tile vcard" href="#${esc(x.id)}">
        <div class="t-head"><div><p class="t-title">${esc(v.make)} ${esc(v.model)}</p><p class="t-sub">${esc(v.year)} · ${esc(v.fuel)}</p></div><span class="pill ${st.pill}">${esc(st.text)}</span></div>
        ${carArt(v, 'car')}
        <div class="t-head">${plate(v.plate)}<span class="odo-pill"><small>ODO</small>${n(d.last.km)}</span></div>
        <dl><div><dt>Last visit</dt><dd>${fd(d.last.date)}</dd></div><div><dt>Maintenance spend</dt><dd>${rs(d.total)}</dd></div>
        <div><dt>Visits</dt><dd>${n(d.visits.length)}</dd></div><div><dt>Open follow-ups</dt><dd>${n(d.openAdv.length)}</dd></div></dl></a>`);
    }
    cards.push(`<div class="tile vcard add"><p class="t-title">Add a vehicle</p>
      <ol><li>Copy <code>data/vehicles/caq-0808.json</code> to a new file named after the plate.</li>
      <li>Fill in the vehicle details and its visits.</li><li>Add it to the list in <code>data/garage.json</code>.</li>
      <li>Put bill images in <code>bills/</code> and originals in <code>originals/</code>.</li></ol></div>`);
    const nv = S.garage.vehicles.length;
    captureIndicators();
    $('#main').innerHTML = hello(greeting(), `Your garage · ${nv} vehicle${nv === 1 ? '' : 's'}`) + `<div class="fleet">${cards.join('')}</div>`;
    placeIndicators(); bindTheme();
    document.title = 'Garage · Service Book';
  }

  function carArt(v, cls = '') {
    if (v.image) return `<img class="car-art ${cls}" src="${esc(v.image)}" alt="${esc(v.year + ' ' + v.make + ' ' + v.model)}">`;
    return carSVG('car-art ' + cls);
  }
  function carSVG(cls = '') {
    const wheel = (cx) => `<g transform="translate(${cx} 202)"><circle r="41" fill="#1f1f22"/><circle r="29" fill="url(#rimG)"/>
      ${[0, 72, 144, 216, 288].map((a) => `<path d="M-3.2 -6 L-5 -26 L5 -26 L3.2 -6 Z" fill="#c9ccd1" transform="rotate(${a})"/>`).join('')}
      <circle r="7" fill="#8e9298"/><circle r="2.5" fill="#55585d"/></g>`;
    return `<svg class="${cls}" viewBox="30 40 610 215" role="img" aria-label="Side view of the car">
      <defs>
        <linearGradient id="bodyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#eef0f3"/><stop offset="1" stop-color="#c9cdd3"/></linearGradient>
        <linearGradient id="glassG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a525c"/><stop offset=".6" stop-color="#1f252c"/><stop offset="1" stop-color="#2c333b"/></linearGradient>
        <radialGradient id="rimG"><stop offset="0" stop-color="#7c8087"/><stop offset="1" stop-color="#3c3f44"/></radialGradient>
        <radialGradient id="padG" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".7" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
      </defs>
      <ellipse cx="330" cy="236" rx="318" ry="20" fill="none" stroke="currentColor" stroke-opacity=".08"/>
      <ellipse cx="335" cy="240" rx="270" ry="14" fill="url(#padG)"/>
      <path d="M60 200 C56 182 58 160 68 148 L80 112 C86 100 96 95 110 92 L176 74 C224 62 272 56 322 56 L360 58 C402 62 442 84 484 116 L560 130 C596 136 614 152 616 174 L618 198 C618 206 612 210 604 210 L74 210 C64 210 60 206 60 200 Z" fill="url(#bodyG)" stroke="#b9bec6" stroke-width="1.2"/>
      <path d="M108 120 L118 102 C150 86 214 70 274 66 L352 66 C392 70 424 90 456 116 L460 122 Z" fill="url(#glassG)"/>
      <path d="M226 70 L234 122 M346 64 L338 122" stroke="url(#bodyG)" stroke-width="7"/>
      <path d="M338 120 L342 206 M232 124 L228 204" stroke="#b9bec6" stroke-width="1.1" fill="none"/>
      <path d="M78 160 L606 162" stroke="#fff" stroke-width="3" opacity=".9"/>
      <path d="M90 186 L600 186" stroke="#aab0b8" stroke-width="1" opacity=".6"/>
      <rect x="262" y="138" width="26" height="5" rx="2.5" fill="#b3b8bf"/><rect x="370" y="138" width="26" height="5" rx="2.5" fill="#b3b8bf"/>
      <path d="M66 120 L80 116 L76 154 L62 156 Z" fill="#e2483d"/>
      <path d="M562 134 C584 136 604 142 612 152 L578 150 Z" fill="#f4f1e6" stroke="#c6c9ce"/>
      <path d="M98 96 L170 78" stroke="#1f252c" stroke-width="5" stroke-linecap="round"/>
      <path d="M118 210 A52 52 0 0 1 222 210 Z M448 210 A52 52 0 0 1 552 210 Z" fill="#2a2b2f"/>
      ${wheel(170)}${wheel(500)}
    </svg>`;
  }

  function renderVehicle() {
    const v = S.v, d = v.d;
    disconnect(); applyTheme();
    const title = greeting();
    const sub = `${v.year} ${v.make} ${v.model} · ${v.plate.province} ${v.plate.number}`;
    S.v.r = rangeDerive(v);
    const withRange = ['overview', 'history', 'parts', 'costs', 'docs'].includes(S.tab);
    captureIndicators();
    const intro = shouldIntro();
    const swap = !intro && S.rangeSwap; S.rangeSwap = false;
    $('#main').innerHTML = hello(title, sub, withRange ? rangeBar() : '') + `<div id="view"${intro ? ' class="intro"' : ''}></div>`;
    $('#main').classList.toggle('intro-in', intro);
    $('#main').classList.toggle('swap', !!swap);
    if (swap) setTimeout(() => $('#main').classList.remove('swap'), 260);
    placeIndicators(); bindTheme();
    if (withRange) bindRange();
    document.title = v.plate.number + ' · Service Book';
    ({ overview: vOverview, dash: vDash, history: vHistory, parts: vParts, costs: vCosts, docs: vDocs, info: vInfo, perkm: vPerKm })[S.tab]($('#view'));
    if (intro) setTimeout(() => { markAnimated(); const vw = $('#view'); if (vw) vw.classList.remove('intro'); $('#main').classList.remove('intro-in'); }, 1200);
  }

  /* ---------- night dash: odometer, warning lamps, the road to the next service and every stop so far ---------- */
  const LAMPS = [
    [/coolant|radiator|overheat/i, '<path d="M22 7v18M22 9h7M22 15h7M22 21h5"/><circle cx="22" cy="28" r="4"/><path d="M6 32c3-3 6-3 9 0M29 32c3-3 6-3 9 0M6 38c3-3 5-3 8 0s5 3 8 0 5-3 8 0 5 3 8 0"/>'],
    [/align/i, '<path d="M11 9l5 26M33 9l-5 26M16 22h12M22 6v6M22 32v6"/>'],
    [/a\/c|air ?con/i, '<path d="M22 6v32M8 14l28 16M36 14L8 30M22 12l-4-4M22 12l4-4M22 32l-4 4M22 32l4 4"/>'],
    [/brake/i, '<circle cx="22" cy="22" r="10"/><path d="M22 16v7M22 27v.2M9 11a17 17 0 0 0 0 22M35 11a17 17 0 0 1 0 22"/>'],
    [/battery/i, '<rect x="6" y="14" width="32" height="20" rx="2"/><path d="M12 14v-4h5v4M27 14v-4h5v4M12 24h6M26 24h6M29 21v6"/>'],
    [/./, '<path d="M22 7l17 29H5z"/><path d="M22 18v8M22 31v.2"/>'],
  ];
  function vDash(el) {
    const v = S.v, d = v.d, open = v.advisories.filter((a) => a.status === 'Open').sort((a, b) => b.raised.localeCompare(a.raised));
    const oil = d.lastOil, due = d.due, used = oil ? d.last.km - oil.km : 0, left = due ? due.km - d.last.km : 0;
    const p = due && oil ? Math.max(0, Math.min(1, used / (due.km - oil.km))) : 0;
    const stops = d.visits, max = d3.max(stops, (x) => x.total), pad = (d.last.km - d.first.km) * 0.02 || 1000;
    const x = d3.scaleLinear().domain([d.first.km - pad, d.last.km + pad]).range([0, 100]);
    let cur = stops.reduce((b, s, i) => (s.total > stops[b].total ? i : b), 0);
    el.innerHTML = `<div class="dash">
      <section class="dash-now" aria-label="Now">
        <div><div class="dash-odo">${n(d.last.km)}</div><p>km at the last reading, ${fd(d.last.date)}</p></div>
        <ul class="dash-lamps" aria-label="Open follow-ups">${open.length ? open.slice(0, 4).map((a) => `<li><a href="#${esc(v.id)}-info"><svg viewBox="0 0 44 44" aria-hidden="true">${LAMPS.find((l) => l[0].test(a.text))[1]}</svg><span><b>${esc(a.text.replace(/\s*\(.*\)\s*$/, ''))}</b><small>Raised ${fd(a.raised)}</small></span></a></li>`).join('') + (open.length > 4 ? `<li><a href="#${esc(v.id)}-info">and ${open.length - 4} more</a></li>` : '') : '<li class="ok">No open follow-ups</li>'}</ul>
      </section>
      ${due ? `<section aria-label="Road to the next service">
        <div class="dash-road" style="--p:${p.toFixed(3)}"><span class="lane"></span>${carArt(v, 'dash-car')}<a class="sign" href="#${esc(v.id)}-history"><small>Next service</small><b>${n(due.km)}</b></a></div>
        <div class="dash-legs"><span><b>${kmS(used)}</b> since the last oil change${d.estNow > d.last.km ? `, about ${kmS(Math.round((d.estNow - oil.km) / 100) * 100)} today` : ''}</span><span>${left >= 0 ? `<b>${kmS(left)}</b> to go` : `<b class="late">${kmS(-left)}</b> past due`}${due.date ? `, or ${fd(due.date)}` : ''}</span></div>
      </section>` : ''}
      <section aria-label="The road so far">
        <div class="dash-head"><div><h2>The road so far</h2><p>Every workshop stop by odometer. Taller stops cost more.</p>
          <div class="dash-key">${Object.keys(TYPES).map((t) => `<span><i style="background:${typeC(t)}"></i>${esc(t)}</span>`).join('')}</div></div>
          <div class="dash-read" aria-live="polite"><b id="dCost"></b><span id="dWhat"></span><button type="button" class="pill-btn" id="dOpen">Open this visit</button></div></div>
        <div class="dash-scroll"><div class="dash-stops" id="dStops"><span class="base"></span>
          ${stops.map((s, i) => `<button type="button" class="stop" data-i="${i}" aria-label="${esc(fd(s.date) + ', ' + s.summary + ', ' + rs(s.total))}" style="left:${x(s.km).toFixed(2)}%;--h:${Math.max(1, Math.round(Math.sqrt(s.total / max) * 21)) * 8}px;--c:${typeC(s.type)}"><i></i></button>`).join('')}
          ${x.ticks(5).map((t) => `<span class="mark" style="left:${x(t).toFixed(2)}%">${kmS(t)}</span>`).join('')}</div></div>
      </section></div>`;
    const btns = $$('.stop', el), pick = (i) => {
      btns[cur].classList.remove('on'); cur = i; btns[i].classList.add('on');
      const s = stops[i]; $('#dCost').textContent = rs(s.total); $('#dWhat').textContent = `${s.summary}, ${fd(s.date)}`;
    };
    pick(cur);
    // The nearest stop answers the pointer, so close neighbours stay easy to reach.
    const near = (e) => { const b = $('#dStops').getBoundingClientRect(), km = x.invert(((e.clientX - b.left) / b.width) * 100); const i = d3.minIndex(stops, (s) => Math.abs(s.km - km)); if (i !== cur) pick(i); };
    $('#dStops').addEventListener('pointermove', near); $('#dStops').addEventListener('pointerdown', near);
    btns.forEach((b, i) => { b.addEventListener('focus', () => pick(i)); b.addEventListener('click', () => openVisit(stops[i].id)); });
    $('#dOpen').addEventListener('click', () => openVisit(stops[cur].id));
  }

  /* ---------- overview (bento) ---------- */
  function reminders(v, d) {
    const out = [];
    if (d.due) {
      const over = d.overdueRecorded > 0, likely = d.overdueEst > 0;
      out.push({ t: 'General service', s: `Due ${kmS(d.due.km)}${d.due.date ? ' · or ' + fd(d.due.date) : ''}`, p: over ? ['r', 'Overdue'] : likely ? ['r', 'Due now'] : d.due.km - d.estNow < 1500 ? ['o', 'Soon'] : ['g', 'On track'], c: over || likely ? 'var(--red)' : 'var(--green)', rank: 0 });
    }
    if (v.insurance && pd(v.insurance.expiry) < Date.now()) out.push({ t: 'Insurance', s: `Notice on file expired ${fd(v.insurance.expiry)}`, p: ['a', 'Check'], c: 'var(--amber)', rank: 1 });
    v.advisories.forEach((a) => {
      const map = { Open: ['o', 'Open', 'var(--orange)', 2], Ongoing: ['a', 'Ongoing', 'var(--amber)', 3], Done: ['g', 'Completed', 'var(--green)', 4] }[a.status] || ['', a.status, 'var(--muted)', 5];
      const t = a.text.split(' (')[0].split(';')[0];
      out.push({ t, s: `Raised ${fd(a.raised)}${a.done ? ' · done ' + fd(a.done) : ''}`, p: [map[0], map[1]], c: map[2], rank: map[3], btn: doneBtn(a, t, true) });
    });
    return out.sort((a, b) => a.rank - b.rank);
  }

  /* ---------- customisable overview: drag to move, drag the corner to resize ---------- */
  // 24-column grid with 24px rows (40px per row including the gap). Sizes are in grid units.
  const TILE_DEFAULTS = [
    ['hero', 9, 14], ['spend', 5, 5], ['visits', 5, 5], ['remind', 5, 5],
    ['rem', 10, 9], ['last', 5, 4], ['next', 5, 5],
    ['interval', 6, 8], ['pace', 6, 8], ['odo', 12, 8],
  ];
  const TILE_MIN = { hero: [6, 10], spend: [4, 4], visits: [4, 4], remind: [4, 4], rem: [6, 6], last: [4, 3], next: [4, 3], interval: [5, 6], pace: [5, 6], odo: [6, 5] };
  const LAYOUT_KEY = 'sb-layout-v1';
  const ROW = 24, GAP = 16;
  function loadLayout() {
    const def = { order: TILE_DEFAULTS.map((t) => t[0]), size: Object.fromEntries(TILE_DEFAULTS.map(([id, w, h]) => [id, { w, h }])) };
    try {
      const s = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
      if (!s || !Array.isArray(s.order)) return def;
      const order = s.order.filter((id) => def.size[id]);
      def.order.forEach((id) => { if (!order.includes(id)) order.push(id); });
      const size = { ...def.size };
      Object.entries(s.size || {}).forEach(([id, v]) => { if (size[id] && v && v.w > 0 && v.h > 0) size[id] = { w: Math.min(24, v.w), h: v.h }; });
      return { order, size };
    } catch (e) { return def; }
  }
  function saveLayout(L) { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(L)); } catch (e) { /* storage unavailable */ } }
  S.layout = loadLayout();
  S.editing = false;

  function gridCols(bento) { const w = bento.clientWidth; return w >= 980 ? 24 : w >= 600 ? 12 : 1; }
  function applyLayout(bento) {
    if (!bento) return;
    const cols = gridCols(bento);
    bento.style.setProperty('--cols', cols);
    bento.dataset.cols = cols;
    S.layout.order.forEach((id, i) => {
      const t = $(`[data-tile="${id}"]`, bento); if (!t) return;
      const { w, h } = S.layout.size[id];
      const span = cols === 24 ? w : cols === 12 ? Math.min(12, Math.max(6, Math.round(w / 2))) : 1;
      t.style.order = i;
      t.style.gridColumn = `span ${span}`;
      t.style.gridRow = cols === 1 ? '' : `span ${h}`;
    });
    const bar = $('#layoutBar'); if (bar) bar.hidden = cols !== 24 && !S.editing;
    if (S.editing && cols !== 24) setEditing(false);
  }
  // FLIP: animate tiles from where they were to where the grid put them.
  function flip(bento, mutate, skip) {
    const tiles = $$('[data-tile]', bento);
    const before = new Map(tiles.map((t) => [t, t.getBoundingClientRect()]));
    mutate();
    if (reduceMotion()) return;
    tiles.forEach((t) => {
      if (t === skip) return;
      const a = before.get(t), b = t.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      t.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    });
  }
  function layoutBar() {
    return `<div class="layout-bar" id="layoutBar">
      <span class="layout-hint" ${S.editing ? '' : 'hidden'}>Drag a tile to move it. Drag its corner to resize. Arrow keys work too.</span>
      <button type="button" class="pill-btn" id="layoutReset" ${S.editing ? '' : 'hidden'}>Reset</button>
      <button type="button" class="pill-btn ${S.editing ? 'primary' : ''}" id="layoutEdit"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="4" rx="1.5"/><rect x="13" y="10" width="7" height="10" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/></svg>${S.editing ? 'Done' : 'Customise'}</button></div>`;
  }
  function setEditing(on) {
    S.editing = on;
    const bento = $('.bento'); if (!bento) return;
    bento.classList.toggle('editing', on);
    $$('[data-tile]', bento).forEach((t) => {
      $$('.tile-grip,.tile-resize', t).forEach((x) => x.remove());
      if (on) {
        t.setAttribute('tabindex', '0');
        t.setAttribute('aria-roledescription', 'movable tile');
        t.insertAdjacentHTML('beforeend', '<span class="tile-grip" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg></span><span class="tile-resize" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 10v10H10M20 16l-4 4"/></svg></span>');
      } else if (!t.matches('#lastSvc')) { t.removeAttribute('tabindex'); t.removeAttribute('aria-roledescription'); }
      else t.removeAttribute('aria-roledescription');
    });
    const bar = $('#layoutBar'); if (bar) { bar.outerHTML = layoutBar(); bindLayoutBar(); }
  }
  function bindLayoutBar() {
    const e = $('#layoutEdit'), r = $('#layoutReset');
    if (e) e.addEventListener('click', () => setEditing(!S.editing));
    if (r) r.addEventListener('click', () => {
      const bento = $('.bento');
      flip(bento, () => { localStorage.removeItem(LAYOUT_KEY); S.layout = loadLayout(); applyLayout(bento); });
    });
    const bar = $('#layoutBar'); const bento = $('.bento');
    if (bar && bento) bar.hidden = gridCols(bento) !== 24 && !S.editing;
  }
  function bindLayout(bento) {
    applyLayout(bento);
    bindLayoutBar();
    if (S.editing) setEditing(true);
    const ro = new ResizeObserver(() => applyLayout(bento)); ro.observe(bento); observers.push(ro);

    let drag = null;
    bento.addEventListener('pointerdown', (e) => {
      if (!S.editing || e.button !== 0) return;
      const tile = e.target.closest('[data-tile]'); if (!tile) return;
      const resizing = !!e.target.closest('.tile-resize');
      e.preventDefault();
      tile.setPointerCapture(e.pointerId);
      const r = tile.getBoundingClientRect();
      drag = { tile, id: tile.dataset.tile, resizing, sx: e.clientX, sy: e.clientY, gx: e.clientX - r.left, gy: e.clientY - r.top, last: null, pid: e.pointerId };
      tile.classList.add(resizing ? 'resizing' : 'dragging');
    });
    bento.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      const { tile, id } = drag;
      const B = bento.getBoundingClientRect();
      if (drag.resizing) {
        const colW = (bento.clientWidth - 23 * GAP) / 24;
        const r = tile.getBoundingClientRect();
        const [mw, mh] = TILE_MIN[id] || [3, 3];
        const w = Math.max(mw, Math.min(24, Math.round((e.clientX - r.left + GAP) / (colW + GAP))));
        const h = Math.max(mh, Math.min(30, Math.round((e.clientY - r.top + GAP) / (ROW + GAP))));
        const cur = S.layout.size[id];
        if (w !== cur.w || h !== cur.h) flip(bento, () => { S.layout.size[id] = { w, h }; applyLayout(bento); }, tile);
        return;
      }
      // Follow the pointer from wherever the grid currently places the tile.
      const place = () => { tile.style.transform = `translate(${e.clientX - B.left - drag.gx - tile.offsetLeft}px, ${e.clientY - B.top - drag.gy - tile.offsetTop}px)`; };
      place();
      tile.style.pointerEvents = 'none';
      const under = document.elementFromPoint(e.clientX, e.clientY);
      tile.style.pointerEvents = '';
      const target = under && under.closest('[data-tile]');
      if (!target || target === tile || target.parentElement !== bento) { drag.last = null; return; }
      if (drag.last === target) return;
      drag.last = target;
      const order = S.layout.order.filter((x) => x !== id);
      let idx = order.indexOf(target.dataset.tile);
      const tr = target.getBoundingClientRect();
      if (e.clientX > tr.left + tr.width / 2) idx += 1;
      order.splice(idx, 0, id);
      if (order.join() === S.layout.order.join()) return;
      flip(bento, () => { S.layout.order = order; applyLayout(bento); place(); }, tile);
      place();
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      const { tile } = drag;
      tile.classList.remove('dragging', 'resizing');
      if (!drag.resizing && tile.style.transform) {
        const m = tile.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
        tile.style.transform = '';
        if (m && !reduceMotion()) tile.animate([{ transform: `translate(${m[1]}px, ${m[2]}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
      }
      drag = null;
      saveLayout(S.layout);
    };
    bento.addEventListener('pointerup', end);
    bento.addEventListener('pointercancel', end);
    // Keyboard: arrows move, Shift + arrows resize.
    bento.addEventListener('keydown', (e) => {
      if (!S.editing) return;
      const tile = e.target.closest('[data-tile]'); if (!tile || e.target !== tile) return;
      const id = tile.dataset.tile, k = e.key;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) return;
      e.preventDefault();
      flip(bento, () => {
        if (e.shiftKey) {
          const s = S.layout.size[id], [mw, mh] = TILE_MIN[id] || [3, 3];
          if (k === 'ArrowLeft') s.w = Math.max(mw, s.w - 1);
          if (k === 'ArrowRight') s.w = Math.min(24, s.w + 1);
          if (k === 'ArrowUp') s.h = Math.max(mh, s.h - 1);
          if (k === 'ArrowDown') s.h = Math.min(30, s.h + 1);
        } else {
          const o = S.layout.order, i = o.indexOf(id), j = k === 'ArrowLeft' || k === 'ArrowUp' ? i - 1 : i + 1;
          if (j < 0 || j >= o.length) return;
          [o[i], o[j]] = [o[j], o[i]];
        }
        applyLayout(bento);
      });
      saveLayout(S.layout);
      tile.focus();
    });
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.editing && !rmEl().classList.contains('open') && !lb.classList.contains('open')) setEditing(false); });

  function vOverview(el) {
    const v = S.v, d = v.d;
    const vs = S.garage.vehicles, vi = vs.findIndex((x) => x.id === v.id);
    const r = v.r;
    const items = r ? r.visits.flatMap((x) => x.items) : [];
    const routine = new Set(['Oil & filters', 'Service labour']);
    const gross = d3.sum(items.filter((i) => i.kind !== 'Discount'), (i) => i.amount);
    const oneOff = d3.sum(items.filter((i) => i.kind !== 'Discount' && !routine.has(i.category) && i.category !== 'Tyres & wheels'), (i) => i.amount);
    const rem = reminders(v, d);
    const openRem = rem.filter((r) => r.p[0] === 'r' || r.p[0] === 'o' || r.p[1] === 'Check');
    const urgent = rem.filter((r) => r.p[0] === 'r').length;
    const lo = d.lastOil;
    const big = (val) => { const s = short(val); const m = s.match(/^([\d.,]+)([MK]?)$/); return m ? `<small style="margin:0 4px 0 0">Rs</small>${m[1]}<small>${m[2]}</small>` : esc(s); };
    const lastVisitAgo = Math.round((Date.now() - pd(d.last.date)) / DAY);
    const yr = d.visits.filter((x) => pd(d.last.date) - pd(x.date) <= 365 * DAY);
    const yrRate = yr.length > 1 ? ((yr[yr.length - 1].km - yr[0].km) / ((pd(yr[yr.length - 1].date) - pd(yr[0].date)) / DAY)) * 365 : d.kmYear;
    const paceDelta = d.kmYear ? ((yrRate - d.kmYear) / d.kmYear) * 100 : 0;
    S.gaugeMode = S.gaugeMode || 'recorded';
    // Predicted service date: when the car reaches the due mileage at the last 12 months' driving pace.
    let pred = null;
    if (d.due && yrRate > 0) {
      const days = Math.max(0, (d.due.km - d.last.km) / (yrRate / 365));
      const when = new Date(pd(d.last.date).getTime() + Math.round(days) * DAY);
      pred = { date: when.toISOString().slice(0, 10), rate: yrRate, early: d.due.date ? pd(d.due.date) - when.getTime() > 7 * DAY : true };
    }

    el.innerHTML = `${layoutBar()}<div class="bento">
      <section class="tile c-hero" id="hero" data-tile="hero" aria-label="Vehicle">
        <div class="t-head"><div><h2 class="hero-name">${esc(v.make)} ${esc(v.model)}</h2><p class="t-sub">${esc(v.year)} · ${esc(v.fuel)} · <span class="nowrap">${esc(v.model_code)}</span></p></div>
          ${vs.length > 1 ? `<select class="sel" id="vehSel" aria-label="Choose vehicle">${vs.map((x) => `<option value="${esc(x.id)}" ${x.id === v.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}</div>
        <div class="hero-car" id="heroCar">
          ${carArt(v)}
        </div>
      <div class="hero-cost" id="cost"><div class="t-head"><div><p class="t-title">Maintenance cost</p><p class="t-sub">${S.range.key === 'all' ? 'By year' : 'By month'}, before discounts</p></div>
        <a class="arrow" href="#${esc(v.id)}-costs" aria-label="Cost details"><svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg></a></div>
        <div class="legend"><span><span class="sw" style="background:var(--orange)"></span>Repairs</span><span><span class="sw" style="background:#f5b82e"></span>Tyres</span><span><span class="sw" style="background:var(--green)"></span>Servicing</span></div>
        <div class="fig" id="figCost" style="min-height:170px"></div></div>
        <div class="hero-foot">${plate(v.plate)}
          ${vs.length > 1 ? '' : '<!--'}<div class="carousel"><button class="round" type="button" id="vPrev" aria-label="Previous vehicle" ${vs.length < 2 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><button class="round" type="button" id="vNext" aria-label="Next vehicle" ${vs.length < 2 ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>${vs.length > 1 ? '' : '-->'}
          <span class="odo-pill"><small>ODO · ${fd(d.last.date)}</small>${n(d.last.km)}</span></div>
      </section>

      <section class="tile c-kpi" data-tile="spend"><p class="t-title">${S.range.key === 'all' ? 'Total maintenance' : 'Maintenance spend'}</p>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:14px"><span class="big">${r ? big(r.total) : '<small style="margin:0 4px 0 0">Rs</small>0'}</span>${r ? `<span class="pill o">+${esc(short(r.last.total))} last bill</span>` : ''}</div>
        <div class="dots" title="One-off repairs ${gross ? Math.round((oneOff / gross) * 100) : 0}%"><i style="--c:var(--orange);--w:${gross ? ((oneOff / gross) * 100).toFixed(1) : 0}%"></i></div>
        <p class="t-sub" style="margin-top:6px">${gross ? Math.round((oneOff / gross) * 100) + '% on one-off repairs' : 'No bills in this period'}</p></section>
      <section class="tile c-kpi" data-tile="visits"><p class="t-title">Workshop visits</p>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:14px"><span class="big">${String(r ? r.visits.length : 0).padStart(2, '0')}</span><span class="pill g">${n(r ? r.oilVisits.length : 0)} services</span></div>
        <div class="dots"><i style="--c:var(--green);--w:${r ? ((r.oilVisits.length / r.visits.length) * 100).toFixed(1) : 0}%"></i></div>
        <p class="t-sub" style="margin-top:6px">${S.range.key === 'all' ? 'Since ' + fd(d.first.date) : esc(rangeLabel())}</p></section>
      <section class="tile c-kpi" data-tile="remind"><p class="t-title">Open reminders</p>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:14px"><span class="big">${String(openRem.length).padStart(2, '0')}</span>${urgent ? `<span class="pill r">${urgent} urgent</span>` : openRem.length ? '<span class="pill">None urgent</span>' : '<span class="pill g">All clear</span>'}</div>
        <div class="dots"><i style="--c:var(--red);--w:${((openRem.length / Math.max(1, rem.length)) * 100).toFixed(1)}%"></i></div>
        <p class="t-sub" style="margin-top:6px">${n(rem.length - openRem.length)} of ${n(rem.length)} completed</p></section>

      <section class="tile c-rem" id="reminders" data-tile="rem"><div class="t-head"><div><p class="t-title">Reminders (${n(rem.length)})</p><p class="t-sub">Due dates and garage notes</p></div>
        <a class="arrow" href="#${esc(v.id)}-info" aria-label="All follow-ups"><svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg></a></div>
        <ul class="rem">${rem.map((r) => `<li><span class="sw" style="background:${r.c}"></span><span><b>${esc(r.t)}</b><span class="s">${esc(r.s)}</span></span><span class="rem-end"><span class="pill ${r.p[0]}">${esc(r.p[1])}</span>${r.btn || ''}</span></li>`).join('')}</ul></section>

        <section class="tile dt click" id="lastSvc" data-tile="last" tabindex="0" role="button" aria-label="Open the last visit"><span class="lbl">Last visit</span><div><div class="when">${fd(d.last.date)}</div><div class="ago">${n(lastVisitAgo)} days ago · ${esc(short(d.last.total))}</div></div></section>
        <section class="tile dt" data-tile="next"><span class="lbl">Next service</span><div><div class="when">${d.due ? n(d.due.km) + ' km' : '—'}</div><div class="ago ${d.overdueRecorded > 0 ? 'down' : ''}">${d.due ? (d.overdueRecorded > 0 ? `${n(d.overdueRecorded)} km overdue` : `${n(d.due.km - d.estNow)} km left (est.)`) + (d.due.date ? ` · or ${fd(d.due.date)}` : '') : ''}</div>${pred ? `<div class="pred" title="Date you will likely reach ${n(d.due.km)} km, at your last-12-month pace of ${(pred.rate / 1000).toFixed(1)}K km a year"><span class="pred-dot" aria-hidden="true"></span><span>Predicted <b>${fd(pred.date)}</b></span></div><div class="pred-s">At your pace of ${(pred.rate / 1000).toFixed(1)}K km/yr${pred.early && d.due.date ? ', before the garage date' : ''}</div>` : ''}</div></section>

      <section class="tile c-gauge" id="interval" data-tile="interval"><div class="t-head"><div><p class="t-title">Service interval</p><p class="t-sub">Since the last oil change</p></div>
        <select class="sel" id="gMode" aria-label="Reading"><option value="recorded" ${S.gaugeMode === 'recorded' ? 'selected' : ''}>Recorded</option><option value="estimate" ${S.gaugeMode === 'estimate' ? 'selected' : ''}>Today (est.)</option></select></div>
        <div class="gauge" id="gauge"></div></section>

      <section class="tile c-pace" id="pace" data-tile="pace"><div class="t-head"><div><p class="t-title">Driving pace</p><p class="t-sub">Average per year</p></div></div>
        <div class="gauge" id="paceGauge"><div class="g-read"><div class="d" style="color:var(--muted)">${paceDelta >= 0 ? '+' : ''}${paceDelta.toFixed(1)}%</div><div class="v">${(d.kmYear / 1000).toFixed(1)}<small>K km/yr</small></div><div class="s">last 12 months: ${(yrRate / 1000).toFixed(1)}K</div></div></div></section>

      <section class="tile c-odo" id="odoTile" data-tile="odo"><div class="t-head"><div><p class="t-title">Odometer</p><p class="t-sub">Last reading ${fd(d.last.date)}</p></div>
        <a class="arrow" href="#${esc(v.id)}-costs" aria-label="Odometer chart"><svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg></a></div>
        <div class="map" id="map"><span class="cap">Est. ${n(d.estNow)} km today</span></div></section>
    </div>

    <section class="sec"><div class="t-head"><div><h2>Latest visits</h2><p class="hint">${S.range.key === 'all' ? 'Open one to see every part and job on the bill.' : esc(rangeLabel())}</p></div><a class="pill-btn" href="#${esc(v.id)}-history">${r ? 'All ' + n(r.visits.length) + ' visits' : 'Service history'}</a></div>
      <div class="jobs">${r ? r.visits.slice(-3).reverse().map(jobCard).join('') : '<div class="tile"><p class="hint" style="margin:0">No workshop visits in this period. Pick a wider range above.</p></div>'}</div></section>`;

    bindJobs(el);
    bindLayout($('.bento', el));
    const sel = $('#vehSel'); if (sel) sel.addEventListener('change', () => { location.hash = sel.value; });
    const remList = $('#reminders .rem');
    if (remList) {
      const fade = () => remList.classList.toggle('fade-b', remList.scrollTop + remList.clientHeight < remList.scrollHeight - 2);
      remList.addEventListener('scroll', fade, { passive: true });
      const ro = new ResizeObserver(fade); ro.observe(remList); observers.push(ro);
    }
    const cyc = (k) => { location.hash = vs[(vi + k + vs.length) % vs.length].id; };
    if ($('#vPrev')) { $('#vPrev').addEventListener('click', () => cyc(-1)); $('#vNext').addEventListener('click', () => cyc(1)); }
    const lv = $('#lastSvc'); const openLast = () => { if (!S.editing) openVisit(d.last.id); };
    lv.addEventListener('click', openLast); lv.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLast(); } });
    $('#gMode').addEventListener('change', (e) => { S.gaugeMode = e.target.value; drawInterval($('#gauge')); });
    chart($('#gauge'), drawInterval);
    chart($('#paceGauge'), drawPace);
    chart($('#figCost'), drawCost);
    chart($('#map'), drawMap);
  }

  // dial fill: starts as its tile lands, fast at first then settling (not a metronome)
  const sweep = (i, N) => Math.round(170 + 430 * (1 - Math.pow(1 - i / N, 2)));
  function drawInterval(el) {
    const d = S.v.d, lo = d.lastOil;
    if (!lo) { el.innerHTML = '<p class="hint">No general service on record.</p>'; return; }
    const since = S.gaugeMode === 'estimate' ? d.estNow - lo.km : d.last.km - lo.km;
    const pct = (since / d.interval) * 100;
    const anim = !!el.closest('.intro');
    const N = 56, fill = Math.round(Math.min(1, since / (d.interval * 2)) * N), half = N / 2;
    const dots = Array.from({ length: N }, (_, i) => {
      const a = (i / N) * Math.PI * 2 - Math.PI / 2, x = 50 + 46 * Math.cos(a), y = 50 + 46 * Math.sin(a);
      const col = i < fill ? (i < half ? 'var(--green)' : 'var(--red)') : 'var(--faint)';
      return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="1.35" fill="${col}"${anim ? ` class="pop" style="animation-delay:${sweep(i, N)}ms"` : ''}/>`;
    }).join('');
    const ticks = Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
      return `<line x1="${(50 + 37 * c).toFixed(2)}" y1="${(50 + 37 * s).toFixed(2)}" x2="${(50 + 39.5 * c).toFixed(2)}" y2="${(50 + 39.5 * s).toFixed(2)}" stroke="var(--muted)" stroke-opacity=".5" stroke-width=".5"/>`;
    }).join('');
    const over = since - d.interval;
    el.innerHTML = `<svg viewBox="0 0 100 100" role="img" aria-label="${esc(n(since))} km since the last service, ${esc(n(pct))} percent of the interval">${dots}${ticks}</svg>
      <div class="g-read"><div class="d ${over > 0 ? 'down' : 'up'}">${over > 0 ? '+' + n(over) + ' km over' : n(-over) + ' km left'}</div>
      <div class="v">${n(pct)}<small>%</small></div><div class="s">${n(since)} of ${n(d.interval)} km</div></div>`;
  }

  function drawPace(el) {
    const d = S.v.d, read = $('.g-read', el);
    const anim = !!el.closest('.intro');
    const frac = Math.min(1, d.kmYear / 60000), N = 84, start = -Math.PI * 1.25, span = Math.PI * 1.5;
    const ticks = Array.from({ length: N }, (_, i) => {
      const a = start + (i / (N - 1)) * span, c = Math.cos(a), s = Math.sin(a), on = i / (N - 1) <= frac;
      return `<line x1="${(50 + 40 * c).toFixed(2)}" y1="${(50 + 40 * s).toFixed(2)}" x2="${(50 + 46 * c).toFixed(2)}" y2="${(50 + 46 * s).toFixed(2)}" stroke="${on ? 'var(--orange)' : 'var(--faint)'}" stroke-opacity="${on ? (0.35 + 0.65 * (i / N)).toFixed(2) : 1}" stroke-width=".9" stroke-linecap="round"${anim ? ` class="pop" style="animation-delay:${sweep(i, N)}ms"` : ''}/>`;
    }).join('');
    $$('svg', el).forEach((s) => s.remove());
    el.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 100 100" role="img" aria-label="About ${esc(n(d.kmYear))} km a year on a scale to 60,000">${ticks}</svg>`);
    if (read) el.appendChild(read);
  }

  function drawCost(el) {
    const d = S.v.r, W = el.clientWidth, H = el.clientHeight, m = { t: 10, r: 6, b: 24, l: 34 };
    if (!d) { el.innerHTML = '<p class="hint" style="padding:30px 0;text-align:center">No spending in this period.</p>'; return; }
    const [ra, rb] = bounds();
    const byMonth = S.range.key !== 'all';
    const start = ra || d.first.date, end = rb || d.last.date;
    const keys = byMonth ? d3.utcMonths(d3.utcMonth.floor(pd(start)), d3.utcMonth.offset(d3.utcMonth.floor(pd(end)), 1)).map((x) => iso(x).slice(0, 7)) : d.years;
    const keyOf = (s) => (byMonth ? s.slice(0, 7) : s.slice(0, 4));
    const lab = (k) => (byMonth ? MON[+k.slice(5) - 1] + (keys.length > 12 || k.slice(0, 4) !== String(new Date().getFullYear()) ? ' ’' + k.slice(2, 4) : '') : k);
    const groups = [['Servicing', 'var(--green)'], ['Tyres', '#f5b82e'], ['Repairs', 'var(--orange)']];
    const grp = (i) => (i.category === 'Oil & filters' || i.category === 'Service labour' ? 'Servicing' : i.category === 'Tyres & wheels' ? 'Tyres' : 'Repairs');
    const data = keys.map((y) => {
      const its = d.visits.filter((v) => keyOf(v.date) === y).flatMap((v) => v.items).filter((i) => i.kind !== 'Discount');
      return { y, vals: groups.map(([g]) => d3.sum(its.filter((i) => grp(i) === g), (i) => i.amount)) };
    });
    const svg = svgIn(el, 'Maintenance cost by ' + (byMonth ? 'month' : 'year'));
    const x = d3.scaleBand().domain(keys).range([m.l, W - m.r]).padding(0.25);
    const y = d3.scaleSqrt().domain([0, (d3.max(data, (o) => d3.max(o.vals)) || 1) * 1.05]).range([H - m.b, m.t]);
    const every = Math.max(1, Math.ceil(keys.length / Math.max(1, Math.floor((W - m.l) / 44))));
    const ticks = [];
    [0, 10000, 50000, 150000, 400000].filter((t) => t <= y.domain()[1]).forEach((t) => { if (!ticks.length || y(ticks[ticks.length - 1]) - y(t) >= 16) ticks.push(t); });
    svg.append('g').attr('class', 'ax').attr('transform', `translate(${m.l - 6},0)`).call(d3.axisLeft(y).tickValues(ticks).tickFormat((t) => (t ? t / 1000 + 'k' : '0')).tickSize(0));
    svg.append('g').attr('class', 'ax').attr('transform', `translate(0,${H - m.b + 4})`).call(d3.axisBottom(x).tickSize(0).tickValues(keys.filter((k, i) => i % every === 0)).tickFormat(lab));
    const sub = d3.scaleBand().domain(groups.map((g) => g[0])).range([0, x.bandwidth()]).padding(0.3);
    const g = svg.append('g').selectAll('g').data(data).join('g').attr('transform', (o) => `translate(${x(o.y)},0)`);
    const bars = g.selectAll('g').data((o) => o.vals.map((val, i) => ({ val, i, y: o.y }))).join('g');
    bars.append('line').attr('x1', (b) => sub(groups[b.i][0]) + sub.bandwidth() / 2).attr('x2', (b) => sub(groups[b.i][0]) + sub.bandwidth() / 2)
      .attr('y1', y(0)).attr('y2', (b) => y(b.val)).style('stroke', (b) => groups[b.i][1]).style('stroke-width', 4).style('stroke-linecap', 'round').style('stroke-dasharray', '0.1 6');
    bars.append('rect').attr('x', (b) => sub(groups[b.i][0]) - 3).attr('width', sub.bandwidth() + 6).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('pointermove', (ev, b) => showTip(ev, groups[b.i][0] + ' · ' + (byMonth ? MON[+b.y.slice(5) - 1] + ' ' + b.y.slice(0, 4) : b.y), [rs(b.val)])).on('pointerleave', closeTip);
  }

  function drawMap(el) {
    const d = S.v.d, W = el.clientWidth, H = el.clientHeight, cap = $('.cap', el);
    $$('svg', el).forEach((s) => s.remove());
    const today = new Date();
    const pts = d.visits.map((v) => [pd(v.date), v.km]);
    const x = d3.scaleUtc().domain([pts[0][0], today]).range([28, W - 40]);
    const y = d3.scaleLinear().domain([pts[0][1], Math.max(d.estNow, d.last.km)]).range([H - 46, 30]);
    let streets = '';
    let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 26; i++) {
      const x1 = rnd() * W, y1 = rnd() * H, a = rnd() * Math.PI, len = 60 + rnd() * 220;
      streets += `<line x1="${x1.toFixed(0)}" y1="${y1.toFixed(0)}" x2="${(x1 + Math.cos(a) * len).toFixed(0)}" y2="${(y1 + Math.sin(a) * len).toFixed(0)}" stroke="var(--tile)" stroke-width="${(2 + rnd() * 5).toFixed(1)}" stroke-linecap="round"/>`;
    }
    const line = d3.line().x((p) => x(p[0])).y((p) => y(p[1])).curve(d3.curveMonotoneX)(pts);
    const lx = x(pts[pts.length - 1][0]), ly = y(pts[pts.length - 1][1]), ex = x(today), ey = y(d.estNow);
    el.insertAdjacentHTML('afterbegin', `<svg role="img" aria-label="Odometer readings drawn as a route, ending at today's estimate">
      ${streets}
      <path d="${line}" fill="none" stroke="var(--orange)" stroke-width="2.4" stroke-linejoin="round"/>
      <line x1="${lx}" y1="${ly}" x2="${ex}" y2="${ey}" stroke="var(--orange)" stroke-width="2" stroke-dasharray="3 4"/>
      ${pts.map((p) => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="2.6" fill="var(--tile)" stroke="var(--orange)" stroke-width="1.4"/>`).join('')}
      <circle cx="${lx}" cy="${ly}" r="13" fill="var(--orange)" fill-opacity=".25"/><circle cx="${lx}" cy="${ly}" r="8" fill="var(--orange)"/><path d="M${lx - 3.5} ${ly - 2} L${lx} ${ly + 3.5} L${lx + 3.5} ${ly - 2} Z" fill="#fff"/>
      <g transform="translate(${ex} ${ey})"><path d="M0 0 C-7 -9 -9 -13 -9 -17 A9 9 0 0 1 9 -17 C9 -13 7 -9 0 0 Z" fill="var(--orange)"/><circle cy="-17" r="3.4" fill="#fff"/></g>
      <text x="${lx - 16}" y="${ly + 26}" text-anchor="end" class="lab-m" style="fill:var(--muted);font:12px \'Google Sans\',sans-serif">${esc(n(d.last.km))} km · ${esc(fd(d.last.date))}</text>
    </svg>`);
    if (cap) el.appendChild(cap);
  }

  /* ---------- history ---------- */
  function matches(x) {
    const f = S.f;
    if (!inRange(x.date)) return false;
    if (f.type && x.type !== f.type) return false;
    if (f.year && x.date.slice(0, 4) !== f.year) return false;
    if (f.cat && !x.items.some((i) => i.category === f.cat)) return false;
    if (f.comp && !x.items.some((i) => i.component === f.comp)) return false;
    if (f.q) {
      const q = f.q.toLowerCase();
      const hay = [x.summary, x.garage, x.type, x.date, fd(x.date), ...x.items.map((i) => i.item + ' ' + (i.note || ''))].join(' ').toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  }

  // Tabs on the service history page: the full list, or one fluid's own history.
  const HTABS = [['all', 'Full history'], ['Brake fluid', 'Brake fluid'], ['Transmission fluid', 'Transmission fluid'], ['Engine oil', 'Engine oil'], ['Coolant', 'Coolant']];
  function vHistory(el) {
    disconnect();
    if (!HTABS.some((t) => t[0] === S.hTab)) S.hTab = 'all';
    el.innerHTML = `<div class="htabs" role="tablist" aria-label="History view">${HTABS.map(([k, l]) => `<button type="button" role="tab" data-htab="${esc(k)}" aria-selected="${S.hTab === k}">${esc(l)}</button>`).join('')}</div><div id="hBody"></div>`;
    $$('[data-htab]', el).forEach((b) => b.addEventListener('click', () => { if (S.hTab === b.dataset.htab) return; S.hTab = b.dataset.htab; vHistory(el); }));
    const bar = $('.htabs', el), on = $('[aria-selected=true]', bar);
    if (on && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
    const body = $('#hBody', el);
    if (S.hTab === 'all') historyAll(body); else historyFluid(body, S.hTab);
  }

  function historyFluid(el, comp) {
    const d = S.v.d;
    const rows = d.visits.filter((x) => x.items.some((i) => i.component === comp)).map((x) => {
      const its = x.items.filter((i) => i.component === comp);
      return { x, its, amount: d3.sum(its, (i) => i.amount) };
    });
    rows.forEach((r, i) => { r.gapKm = i ? r.x.km - rows[i - 1].x.km : null; r.gapMo = i ? Math.round((pd(r.x.date) - pd(rows[i - 1].x.date)) / DAY / 30.44) : null; });
    const last = rows[rows.length - 1];
    const gaps = rows.filter((r) => r.gapKm != null).map((r) => r.gapKm);
    const sinceKm = last ? d.estNow - last.x.km : null;
    const total = d3.sum(rows, (r) => r.amount);
    const stat = (l, v, sub) => `<div class="tile fu-stat"><span class="l">${esc(l)}</span><span class="v">${v}</span>${sub ? `<span class="l">${esc(sub)}</span>` : ''}</div>`;
    const list = rows.slice().reverse();
    el.innerHTML = `<section class="sec"><h2>${esc(comp)} history</h2>
      <p class="hint">Every bill on file that includes ${esc(comp.toLowerCase())}. Tap a row to open the full bill.</p>
      ${rows.length ? `<div class="fu-stats">
        ${stat('Times on record', n(rows.length), '')}
        ${stat('Last done', fd(last.x.date), kmS(last.x.km))}
        ${stat('Since then (est.)', kmS(Math.max(0, sinceKm)), ((dd) => dd === 0 ? 'Today' : dd === 1 ? 'Yesterday' : n(dd) + ' days ago')(Math.max(0, Math.floor((Date.now() - pd(last.x.date)) / DAY))))}
        ${stat(gaps.length ? 'Average between' : 'Total spent', gaps.length ? kmS(Math.round(d3.mean(gaps) / 100) * 100) : rs(total), gaps.length ? 'Total spent ' + rs(total) : '')}
      </div>
      <div class="tile scroll"><table class="tbl stack fl-tbl"><thead><tr><th>Date</th><th class="num">Km</th><th>On the bill</th><th class="num">Since previous</th><th class="num">Amount (Rs)</th></tr></thead>
        <tbody>${list.map((r) => `<tr class="click" tabindex="0" data-visit="${esc(r.x.id)}"><td data-l="Date"><b>${fd(r.x.date)}</b><span class="note">${esc(r.x.garage)}</span></td><td class="num" data-l="Km">${n(r.x.km)}</td>
          <td data-l="On the bill">${r.its.map((i) => `<span class="fl-item">${esc(i.item)}${+i.qty !== 1 ? ` <span class="note-i">× ${esc(+i.qty)}</span>` : ''}</span>`).join('')}${r.its.some((i) => i.note) ? `<span class="note">${esc(r.its.map((i) => i.note).filter(Boolean).join(' · '))}</span>` : ''}</td>
          <td class="num" data-l="Since previous">${r.gapKm != null ? n(r.gapKm) + ' km<span class="note">' + n(r.gapMo) + ' months</span>' : '<span class="note">First on record</span>'}</td>
          <td class="num" data-l="Amount">${r.amount ? nf2.format(r.amount) : '—'}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="empty">No bills on file include this yet.</p>'}
      ${comp === 'Brake fluid' ? '<p class="hint" style="margin-top:12px">Brake services on other bills clean and adjust the brakes but do not list a brake fluid change.</p>' : ''}</section>`;
    $$('tr[data-visit]', el).forEach((tr) => {
      const act = () => { S.hTab = 'all'; openVisit(tr.dataset.visit); };
      tr.addEventListener('click', act); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
    });
  }

  function historyAll(el) {
    const d = S.v.d, f = S.f;
    f.year = '';
    const opt = (vals, cur, all) => `<option value="">${esc(all)}</option>` + vals.map((x) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
    el.innerHTML = `<section class="sec"><h2>Service history</h2>
      <div class="toolbar">
        <input class="input" id="q" type="search" placeholder="Search jobs and parts, e.g. brake, filter, 2025" value="${esc(f.q)}" aria-label="Search">
        <select class="sel" id="fType" aria-label="Visit type">${opt(Object.keys(TYPES), f.type, 'All visit types')}</select>
        <select class="sel" id="fCat" aria-label="Area">${opt(Object.keys(CATS), f.cat, 'All areas')}</select>
        <button class="pill-btn" type="button" id="fClear">Clear</button>
        <span class="count" id="fCount"></span>
      </div>
      <div class="tile"><div class="fig" id="figTimeline" style="min-height:220px"></div></div>
      <div class="jobs" id="jobList" style="margin-top:16px"></div></section>`;
    const upd = () => {
      const rows = d.visits.filter(matches).slice().reverse();
      $('#fCount').textContent = (f.comp ? 'Item: ' + f.comp + ' · ' : '') + rows.length + ' of ' + d.visits.length + ' visits · ' + rs(d3.sum(rows, (x) => x.total));
      $('#jobList').innerHTML = rows.length ? rows.map(jobCard).join('') : (S.range.key !== 'all' ? '<p class="empty">No visits in ' + esc(rangeLabel()) + '. Pick a wider range above.</p>' : '<p class="empty">No visits match. Try clearing the filters.</p>');
      bindJobs($('#jobList'));
      redrawAll();
    };
    $('#q').addEventListener('input', (e) => { f.q = e.target.value.trim(); upd(); });
    $('#fType').addEventListener('change', (e) => { f.type = e.target.value; upd(); });
    $('#fCat').addEventListener('change', (e) => { f.cat = e.target.value; upd(); });
    $('#fClear').addEventListener('click', () => { S.f = { q: '', type: '', year: '', cat: '', comp: '' }; historyAll(el); });
    chart($('#figTimeline'), drawTimeline);
    upd();
  }

  function jobCard(x) {
    const open = S.open.has(x.id);
    const d = pd(x.date);
    const parts = x.items.filter((i) => i.kind === 'Part'), labour = x.items.filter((i) => i.kind === 'Labour'), other = x.items.filter((i) => i.kind !== 'Part' && i.kind !== 'Labour');
    const rows = (list, title) => list.length ? `<tr><td colspan="4"><b>${esc(title)}</b></td></tr>` + list.map((i) =>
      `<tr><td>${esc(i.item)}${i.note ? `<span class="note">${esc(i.note)}</span>` : ''}</td><td><span class="pill"><span class="sw" style="background:${catC(i.category)}"></span>${esc(i.category)}</span></td><td class="num">${esc(+i.qty)}</td><td class="num">${i.amount ? nf2.format(i.amount) : '—'}</td></tr>`).join('') : '';
    const meta = [x.garage, kmS(x.km)];
    if (x.warranty) meta.push('Warranty: ' + x.warranty);
    if (x.next_due) meta.push('Next due: ' + kmS(x.next_due.km) + (x.next_due.date ? ' or ' + fd(x.next_due.date) : ''));
    return `<article class="job" data-id="${esc(x.id)}">
      <button class="job-head" type="button" aria-expanded="${open}">
        <div class="job-date"><b>${d.getUTCDate()}</b><span>${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}</span></div>
        <div><div class="job-title">${esc(x.summary)}</div>
          <div class="job-sub"><span class="pill"><span class="sw" style="background:${typeC(x.type)}"></span>${esc(x.type)}</span><span>${kmS(x.km)}</span><span>${esc(x.garage)}</span></div></div>
        <div class="job-amt">${rs(x.total)}${x.owner_parts ? `<small>${rs(x.paid_to_garage)} to garage + ${rs(x.owner_parts)} your parts</small>` : x.discount ? `<small>after ${rs(x.discount)} discount</small>` : ''}</div>
        <span class="chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span>
      </button>
      <div class="job-body" ${open ? '' : 'hidden'}>
        <div class="job-meta">${meta.map((m) => `<span>${esc(m)}</span>`).join('')}</div>
        <div class="scroll"><table class="tbl stack"><thead><tr><th>Item</th><th>Area</th><th class="num">Qty</th><th class="num">Amount (Rs)</th></tr></thead>
          <tbody>${rows(parts, 'Parts and materials')}${rows(labour, 'Labour')}${rows(other, 'Tax and discounts')}</tbody>
          <tfoot>${x.owner_parts ? `<tr><td colspan="3">Parts and work total</td><td class="num">${nf2.format(x.total)}</td></tr><tr><td colspan="3">Less parts you paid for separately</td><td class="num">−${nf2.format(x.owner_parts)}</td></tr><tr><td colspan="3">Paid to garage</td><td class="num">${nf2.format(x.paid_to_garage)}</td></tr><tr><td colspan="3">Total cost, including your parts</td><td class="num">${nf2.format(x.total)}</td></tr>` : `<tr><td colspan="3">Total paid</td><td class="num">${nf2.format(x.total)}</td></tr>`}</tfoot></table></div>
        <div class="job-actions"><button class="pill-btn primary" type="button" data-bill="${esc(x.id)}">View bill</button><a class="pill-btn" href="${esc(x.original)}" target="_blank" rel="noopener">Original file</a></div>
      </div></article>`;
  }

  function bindJobs(root) {
    $$('.job-head', root).forEach((b) => b.addEventListener('click', () => {
      const card = b.closest('.job'), id = card.dataset.id, body = $('.job-body', card);
      const open = body.hidden; body.hidden = !open; b.setAttribute('aria-expanded', String(open));
      if (open) S.open.add(id); else S.open.delete(id);
    }));
    $$('[data-bill]', root).forEach((b) => b.addEventListener('click', () => {
      const list = S.v.visits.slice().sort((a, c) => (a.date < c.date ? 1 : -1)).map((x) => ({ title: x.summary, sub: fd(x.date) + ' · ' + kmS(x.km) + ' · ' + rs(x.total), image: x.bill_image, original: x.original, id: x.id }));
      openLB(list, list.findIndex((x) => x.id === b.dataset.bill));
    }));
  }

  function openVisit(id) {
    S.open.add(id); S.hTab = 'all';
    if (S.tab !== 'history') { S.f = { q: '', type: '', year: '', cat: '', comp: '' }; go('history'); setTimeout(() => scrollToJob(id), 120); }
    else { vHistory($('#view')); scrollToJob(id); }
  }
  function scrollToJob(id) {
    const el = $(`.job[data-id="${CSS.escape(id)}"]`); if (!el) return;
    // the card lights up as the scroll settles, not when it starts
    let done = false;
    const land = () => { if (done) return; done = true; el.classList.remove('arrive'); void el.offsetWidth; el.classList.add('arrive'); setTimeout(() => el.classList.remove('arrive'), 900); };
    if (lenis) lenis.scrollTo(el, { offset: -Math.max(80, (innerHeight - el.offsetHeight) / 2), duration: 0.9, onComplete: land });
    else {
      const smooth = !reduceMotion(), before = scrollY;
      el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
      if (!smooth) land();
      else { addEventListener('scrollend', land, { once: true }); setTimeout(() => { if (scrollY === before) land(); }, 120); setTimeout(land, 1200); }
    }
    $('.job-head', el).focus({ preventScroll: true });
  }

  function typeLegend() {
    return `<div class="legend" id="typeLegend">${Object.keys(TYPES).map((t) => `<button type="button" data-type="${esc(t)}" aria-pressed="${S.f.type === t}"><span class="sw" style="background:${typeC(t)}"></span>${esc(t)}</button>`).join('')}</div>`;
  }
  function bindLegend(root) {
    $$('#typeLegend button', root).forEach((b) => b.addEventListener('click', () => {
      S.f.type = S.f.type === b.dataset.type ? '' : b.dataset.type;
      $$('#typeLegend button', root).forEach((x) => x.setAttribute('aria-pressed', String(S.f.type === x.dataset.type)));
      redrawAll();
    }));
  }

  /* ---------- parts ---------- */
  const PSORT = [['run', 'Sort: km since done, biggest first'], ['area', 'Sort: by area'], ['newest', 'Sort: last done, newest first']];
  // Components for the chart, longest run first. The menus below only change the list.
  const partRows = (d) => d.components.slice().sort((a, b) => b.since - a.since || a.last.date.localeCompare(b.last.date) || a.component.localeCompare(b.component));
  // One row per item for the "last done or replaced" list. Parts count from the visit that fitted them, everything else from
  // the last visit it was done. Every bill line lands in exactly one row, so the amounts still add up.
  const FLUIDS = new Set(['Engine oil', 'Coolant', 'Transmission fluid', 'Brake fluid']);
  const isFitted = (i) => i.kind === 'Part' && !FLUIDS.has(i.component) && !/grease|valve|weight|^misc$/i.test(i.item);
  function rowNames(i) {
    const c = i.component;
    if (/wheel bearings$/.test(c)) { // each side runs its own life; a line with no side covers both
      const end = c.split(' ')[0], l = /\bLHS\b/i.test(i.item), r = /\bRHS\b/i.test(i.item);
      return [...(l || !r ? [end + ' left wheel bearing'] : []), ...(r || !l ? [end + ' right wheel bearing'] : [])];
    }
    if (c === 'Brake caliper') return [/kit/i.test(i.item) ? 'Brake caliper repair kit' : c];
    if (c === 'Radiator') return [/cap/i.test(i.item) ? 'Radiator pressure cap' : c];
    if (c === 'Front shocks / top mounts') return ['Front shock top mounts'];
    return [c === 'HV battery' ? 'HV battery cells' : c];
  }
  function lastRows(d) {
    const m = new Map();
    d.visits.forEach((x) => x.items.filter((i) => i.component).forEach((i) => rowNames(i).forEach((name, _, all) => {
      const r = m.get(name) || { name, component: i.component, category: i.category, total: 0, cost: new Map(), done: new Map(), fitted: new Map() };
      r.total += i.amount / all.length; r.done.set(x.id, x);
      r.cost.set(x.id, (r.cost.get(x.id) || 0) + i.amount / all.length);
      if (isFitted(i)) r.fitted.set(x.id, { x, item: i.item });
      m.set(name, r);
    })));
    ['Front', 'Rear'].forEach((end) => { // both sides replaced at the same visit read as one row
      const l = m.get(end + ' left wheel bearing'), r = m.get(end + ' right wheel bearing'), at = (q) => Array.from(q.fitted.keys()).pop();
      if (!l || !r || at(l) !== at(r)) return;
      m.delete(l.name); m.delete(r.name);
      m.set(end + ' wheel bearings', { ...l, name: end + ' wheel bearings', total: l.total + r.total, cost: d3.rollup([...l.cost, ...r.cost], (g) => d3.sum(g, (e) => e[1]), (e) => e[0]), done: new Map([...l.done, ...r.done]), fitted: new Map([...l.fitted, ...r.fitted]) });
    });
    return Array.from(m.values()).map((r) => {
      const part = r.fitted.size > 0, f = Array.from(r.fitted.values()).pop(), end = Array.from(r.done.values()).pop(), last = part ? f.x : end;
      return { ...r, part, last, item: part ? f.item : '', later: part && end.date > last.date ? end : null, times: part ? r.fitted.size : r.done.size, since: d.last.km - last.km };
    });
  }
  const sortRows = (rows, name) => {
    if (S.psort === 'area') { const o = Object.keys(CATS); return rows.sort((a, b) => o.indexOf(a.category) - o.indexOf(b.category) || name(a).localeCompare(name(b))); }
    const dir = S.psort === 'newest' ? 1 : -1; // newest = fewest km since it was done
    return rows.sort((a, b) => dir * (a.since - b.since) || -dir * a.last.date.localeCompare(b.last.date) || name(a).localeCompare(name(b)));
  };
  // Time from a date to today, as "2 years 3 months"; days when under a month.
  function runTime(date) {
    const a = pd(date), t = new Date(), now = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()));
    const mo = d3.utcMonth.count(a, now) - (now.getUTCDate() < a.getUTCDate() ? 1 : 0), u = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
    if (mo < 1) return u(Math.max(0, Math.round((now - a) / DAY)), 'day');
    return [mo >= 12 ? u(Math.floor(mo / 12), 'year') : '', mo % 12 ? u(mo % 12, 'month') : ''].filter(Boolean).join(' ');
  }
  // Four quick facts for the top of the Parts page.
  function partCards(rows) {
    const parts = rows.filter((r) => r.part); if (!parts.length) return '';
    const cost = (r) => r.cost.get(r.last.id) || 0, names = (l) => l.map((r) => r.name.toLowerCase()).join(', ');
    const run = parts.slice().sort((a, b) => b.since - a.since)[0];
    const often = parts.slice().sort((a, b) => b.times - a.times || b.total - a.total), top = often[0];
    const day = d3.max(parts, (r) => r.last.date), latest = parts.filter((r) => r.last.date === day).sort((a, b) => cost(b) - cost(a)), also = latest.slice(1);
    const big = rows.map((r) => { const [id, amt] = Array.from(r.cost).sort((a, b) => b[1] - a[1])[0]; return { r, amt, x: r.done.get(id) }; }).sort((a, b) => b.amt - a.amt)[0];
    const card = (label, v, r, note) => `<button type="button" class="tile kpi kpi-link part-card" data-comp="${esc(r.component)}"><span class="l">${label}</span><span class="v">${esc(v)}</span><span class="n"><span class="sw" style="background:${catC(r.category)}"></span>${esc(r.name)}</span><span class="s">${esc(note)}</span></button>`;
    return `<section class="sec" aria-label="Quick view"><div class="kpis part-cards">
      ${card('Most km on a part', kmS(run.since), run, `${runTime(run.last.date)} · since ${fd(run.last.date)}`)}
      ${card('Changed most often', top.times + (top.times === 1 ? ' time' : ' times'), top, `Last changed ${fd(top.last.date)}`)}
      ${card('Latest part changed', fd(day), latest[0], (cost(latest[0]) ? rs(cost(latest[0])) : 'No charge on the bill') + (also.length ? ` · same day: ${names(also)}` : ''))}
      ${card('Most expensive part or repair', rs(big.amt), big.r, `On ${fd(big.x.date)} at ${kmS(big.x.km)}`)}
    </div></section>`;
  }
  function vParts(el) {
    const d = S.v.d, everything = lastRows(d), maxRun = Math.max(1, d3.max(everything, (r) => r.since));
    el.innerHTML = `${partCards(everything)}
      <section class="sec"><h2>What was done, and when</h2>
      <p class="hint">One row per part or job; each dot is a visit, bigger dots cost more. Click a dot to open that visit, or a row name to see all its visits.</p>
      <div class="tile"><div class="fig" id="figMatrix"></div></div></section>
      <section class="sec"><h2>When each item was last done or replaced</h2><p class="hint">Parts count from the day they were fitted, everything else from the last time it was done. Km counts to the last recorded visit (${kmS(d.last.km)}); the smaller figure is an estimate for today. Click a row to see its visits.</p>
      <div class="tile"><div class="last-bar"><select class="sel" id="pCat" aria-label="Area"><option value="">All areas</option>${Object.keys(CATS).map((c) => `<option ${S.f.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select class="sel" id="pSort" aria-label="Sort order">${PSORT.map(([k, l]) => `<option value="${k}" ${S.psort === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <select class="sel" id="lastKind" aria-label="Show"><option value="">Parts and jobs</option><option value="part">Parts replaced only</option><option value="job">Fluids and jobs only</option></select>
        <input class="input" id="lastQ" type="search" placeholder="Search, e.g. brake" aria-label="Search this list" autocomplete="off"><span class="hint" id="lastN" role="status"></span></div>
      <div class="scroll"><table class="tbl stack" id="lastTbl"><thead><tr><th>Item</th><th>Area</th><th>Last done or replaced</th><th class="rep-bar" aria-hidden="true"></th><th class="num">Km since</th><th class="num">Time since</th><th class="num">Times</th><th class="num">Spent (Rs)</th></tr></thead><tbody></tbody></table></div><p class="hint" id="lastNone" hidden></p></div></section>`;
    const fill = () => {
      const q = $('#lastQ').value.trim(), words = q.toLowerCase().split(/\s+/).filter(Boolean), kind = $('#lastKind').value;
      const pool = everything.filter((r) => (!S.f.cat || r.category === S.f.cat) && (!kind || r.part === (kind === 'part')));
      const rows = sortRows(pool.filter((r) => { const t = `${r.name} ${r.component} ${r.item} ${r.category} ${fd(r.last.date)} ${r.part ? 'replaced' : 'done'}`.toLowerCase(); return words.every((w) => t.includes(w)); }), (r) => r.name);
      $('#lastN').textContent = words.length || S.f.cat || kind ? `Showing ${rows.length} of ${everything.length} items` : '';
      $('#lastNone').hidden = rows.length > 0; $('#lastTbl').hidden = !rows.length;
      $('#lastNone').textContent = rows.length ? '' : words.length ? `Nothing here matches “${q}”${S.f.cat ? ' in ' + S.f.cat : ''}.` : 'Nothing on record for this choice.';
      $('#lastTbl tbody').innerHTML = rows.map((r) => `<tr class="click" data-comp="${esc(r.component)}" tabindex="0"><td data-l="Item"><b class="rep-n">${esc(r.name)}</b>${!r.item || r.item.toLowerCase() === r.name.toLowerCase() ? '' : `<span class="note">${esc(r.item)}</span>`}</td>
        <td data-l="Area"><span class="pill"><span class="sw" style="background:${catC(r.category)}"></span>${esc(r.category)}</span></td>
        <td data-l="${r.part ? 'Replaced' : 'Last done'}">${fd(r.last.date)}<span class="note">${r.part ? 'Replaced' : 'Done'} at ${kmS(r.last.km)}</span>${r.later ? `<span class="note">Worked on again ${fd(r.later.date)}</span>` : ''}</td>
        <td class="rep-bar" aria-hidden="true"><span class="bar-track"><span class="bar-fill" style="width:${((r.since / maxRun) * 100).toFixed(1)}%;background:radial-gradient(circle,${catC(r.category)} 1.6px,transparent 2px) 0 50%/7px 12px repeat-x"></span></span></td>
        <td class="num ${r.component === 'Engine oil' && r.since > d.interval ? 'over' : ''}" data-l="Km since">${n(r.since)}<span class="note">about ${n(Math.max(r.since, Math.round((d.estNow - r.last.km) / 100) * 100))} today</span></td>
        <td class="num" data-l="Time since">${runTime(r.last.date)}</td><td class="num" data-l="Times">${n(r.times)}</td><td class="num" data-l="Spent (Rs)">${n(r.total)}</td></tr>`).join('');
      $$('#lastTbl tr.click').forEach((tr) => {
        const act = () => { S.f = { q: '', type: '', year: '', cat: '', comp: tr.dataset.comp }; go('history'); };
        tr.addEventListener('click', act); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') act(); });
      });
    };
    $('#lastKind').addEventListener('change', fill);
    $$('.part-card', el).forEach((b) => b.addEventListener('click', () => { S.f = { q: '', type: '', year: '', cat: '', comp: b.dataset.comp }; go('history'); }));
    $('#lastQ').addEventListener('input', fill);
    $('#pCat').addEventListener('change', (e) => { S.f.cat = e.target.value; fill(); });
    $('#pSort').addEventListener('change', (e) => { S.psort = e.target.value; fill(); });
    fill();
    chart($('#figMatrix'), drawMatrix);
  }

  /* ---------- costs ---------- */
  // General maintenance: a General service bill counts in full; on a Service + repairs bill only the routine service lines count.
  // Everything else (repairs, tyres, battery, bills with no oil change) is other work.
  const ROUTINE = new Set(['Engine oil', 'Oil filter', 'Cabin filter', 'Air filter', 'Drain plug gasket', 'Lube service', 'Engine clean', 'Brake service']);
  const isGeneral = (x, i) => x.type === 'General service' || (x.type === 'Service + repairs' && ROUTINE.has(i.component));
  function costSplit(visits) {
    const side = () => ({ total: 0, visits: 0, by: new Map(), log: new Map() }); // log: every line behind a row, for its hover details
    const g = side(), o = side();
    visits.forEach((x) => {
      const hit = new Set();
      x.items.forEach((i) => {
        const t = isGeneral(x, i) ? g : o, k = t === g ? i.component || i.category : i.category;
        if (!t.log.has(k)) t.log.set(k, []);
        t.log.get(k).push({ x, i });
        if (!i.amount) return;
        t.total += i.amount; t.by.set(k, (t.by.get(k) || 0) + i.amount); hit.add(t);
      });
      hit.forEach((t) => { t.visits += 1; });
    });
    [g, o].forEach((t) => { t.rows = Array.from(t.by).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]); });
    return { g, o };
  }
  // Hover card for one row: exact amount, share, how often, when last, then the latest bills (general) or the parts and jobs (other).
  function splitCard(t, k, general) {
    const log = t.log.get(k) || [], total = t.by.get(k) || 0;
    const bills = Array.from(d3.rollup(log, (r) => ({ x: r[0].x, amt: d3.sum(r, (l) => l.i.amount) }), (l) => l.x.id).values()).sort((a, b) => b.x.date.localeCompare(a.x.date));
    const free = bills.some((b) => !b.amt), last = bills[0].x;
    const list = general ? bills.map((b) => [fd(b.x.date), b.amt])
      : Array.from(d3.rollup(log, (r) => d3.sum(r, (l) => l.i.amount), (l) => l.i.component || (l.i.kind === 'Tax' ? 'VAT' : l.i.kind))).filter((r) => r[1]).sort((a, b) => b[1] - a[1]);
    const pct = (total / (t.total || 1)) * 100;
    const MAX = list.length === 6 ? 6 : 5;
    const row = (a, b, cls) => `<div class="tip-row${cls || ''}"><span>${esc(a)}</span><span>${esc(b)}</span></div>`;
    return `<b>${esc(k)}</b>` + row('Total', rs(total), ' strong') + row('Share', (pct < 1 ? 'under 1' : Math.round(pct)) + '% of ' + (general ? 'general maintenance' : 'other work'))
      + row(bills.length === 1 ? 'Bill' : 'Bills', bills.length + (general && bills.length > 1 && !free ? ' · average ' + rs(total / bills.length) : '')) + row('Last done', fd(last.date) + ' · ' + kmS(last.km))
      + `<div class="tip-list"><span class="tip-h">${general ? (list.length > MAX ? 'Latest bills' : 'Each bill') : 'What it was spent on'}</span>`
      + list.slice(0, MAX).map(([a, v]) => row(a, v ? rs(v) : 'No charge')).join('') + (list.length > MAX ? `<span>and ${list.length - MAX} more</span>` : '') + '</div>';
  }
  function vCosts(el) {
    const v = S.v, d = v.r;
    if (!d) { el.innerHTML = '<section class="sec"><div class="tile"><p class="hint" style="margin:0">No bills in this period. Pick a wider range above.</p></div></section>'; return; }
    const items = d.visits.flatMap((x) => x.items);
    const byCat = Array.from(d3.rollup(items.filter((i) => i.kind !== 'Discount'), (r) => d3.sum(r, (i) => i.amount), (i) => i.category)).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
    const byType = Array.from(d3.rollup(d.visits, (r) => [d3.sum(r, (x) => x.total), r.length], (x) => x.type)).sort((a, b) => b[1][0] - a[1][0]);
    const disc = -d3.sum(items.filter((i) => i.kind === 'Discount'), (i) => i.amount);
    const gs = d.visits.filter((x) => x.type === 'General service');
    const top = d.visits.slice().sort((a, b) => b.total - a.total).slice(0, 5);
    // Averages from the bills: over the chosen period, or from the first to the last bill for All time.
    const [ra, rb] = bounds();
    const spanFrom = ra || d.first.date, spanTo = rb || d.last.date;
    const spanDays = Math.max(1, (pd(spanTo) - pd(spanFrom)) / DAY + 1);
    const perYear = d.total / (spanDays / 365.25), perMonth = d.total / (spanDays / 30.44);
    const spanTxt = `${fd(spanFrom)} – ${fd(spanTo)} · ${spanDays >= 365 ? (spanDays / 365.25).toFixed(1) + ' years' : n(spanDays / 30.44) + ' months'}`;
    const bars = (rows, color, maxV) => rows.map(([k, val, extra]) => `<button type="button" class="bar-row" data-k="${esc(k)}"><span>${esc(k)}</span><span class="bar-track"><span class="bar-fill" style="width:${((val / maxV) * 100).toFixed(1)}%;background:radial-gradient(circle,${color(k)} 1.6px,transparent 2px) 0 50%/7px 12px repeat-x"></span></span><span class="bar-val">${short(val)}${extra ? ' · ' + esc(extra) : ''}</span></button>`).join('');
    const sp = costSplit(d.visits), spAll = sp.g.total + sp.o.total || 1, gPct = Math.round((sp.g.total / spAll) * 100);
    const splitTile = (id, title, t, pct, color, rowColor, note) => `<div class="tile split-t" id="${id}"><p class="t-title"><span class="sw" style="background:${color}"></span>${title}</p>
          <div class="split-v">${rs(t.total)}</div><p class="t-sub">${pct}% of spending · on ${n(t.visits)} bill${t.visits === 1 ? '' : 's'}</p><p class="hint split-n">${note}</p>
          <div class="bars">${t.rows.length ? bars(t.rows, rowColor, t.rows[0][1]) : '<p class="hint" style="margin:0">Nothing in this period.</p>'}</div></div>`;
    el.innerHTML = `<section class="sec"><div class="kpis">
        <div class="tile kpi"><div class="l">${S.range.key === 'all' ? 'Total maintenance' : 'Maintenance spend'}</div><div class="v">${rs(d.total)}</div><div class="s">after ${rs(disc)} in discounts</div></div>
        <a class="tile kpi kpi-link" href="#${esc(v.id)}-perkm"><div class="l">Cost per km <span class="arrow sm" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg></span></div><div class="v">${d.perKm ? 'Rs ' + nf2.format(d.perKm) : '—'}</div><div class="s">${d.perKm ? 'Facts and fuel vs EV comparison' : 'Needs two visits in the period'}</div></a>
        <div class="tile kpi"><div class="l">Average per year</div><div class="v">${rs(perYear)}</div><div class="s">${esc(spanTxt)}</div></div>
        <div class="tile kpi"><div class="l">Average per month</div><div class="v">${rs(perMonth)}</div><div class="s">From ${n(d.visits.length)} bill${d.visits.length === 1 ? '' : 's'} in the period</div></div>
        <div class="tile kpi"><div class="l">Average general service</div><div class="v">${gs.length ? rs(d3.mean(gs, (x) => x.total)) : '—'}</div><div class="s">${n(gs.length)} oil-and-filter-only visits</div></div>
        <div class="tile kpi"><div class="l">Biggest single bill</div><div class="v">${rs(top[0].total)}</div><div class="s">${esc(top[0].summary)}</div></div>
      </div></section>
      <section class="sec"><h2>General maintenance and other work</h2><p class="hint">When one bill covers a service and a repair, its cost is divided between the two. Point at a row for details, or click it to see its visits.</p>
        <div class="split-bar" role="img" aria-label="General maintenance ${gPct}%, other work ${100 - gPct}%"><i style="flex:${sp.g.total} 0 0;background:var(--green)"></i><i style="flex:${sp.o.total} 0 0;background:var(--orange)"></i></div>
        <div class="grid2">
          ${splitTile('splitGeneral', 'General maintenance', sp.g, gPct, 'var(--green)', () => 'var(--green)', 'Oil changes with filters, lube service, engine clean and brake service.')}
          ${splitTile('splitOther', 'Other work', sp.o, 100 - gPct, 'var(--orange)', catC, 'Repairs, battery, tyres, transmission fluid and anything on a bill with no oil change.')}
        </div></section>
      <section class="sec"><h2>Spending by year</h2><p class="hint">Split by area of the car, before discounts. Point at a block for its amount.</p><div class="legend">${Object.keys(CATS).map((c) => `<span class="pill"><span class="sw" style="background:${catC(c)}"></span>${esc(c)}</span>`).join('')}</div><div class="tile"><div class="fig" id="figYears" style="min-height:300px"></div></div></section>
      <section class="sec grid2">
        <div><h2>By area of the car</h2><p class="hint">Click an area to see its visits.</p><div class="tile bars" id="catBars">${byCat.length ? bars(byCat, catC, byCat[0][1]) : '<p class="hint" style="margin:0">Nothing to show.</p>'}</div></div>
        <div><h2>By visit type</h2><p class="hint">Total and number of visits.</p><div class="tile bars" id="typeBars">${bars(byType.map(([k, [t, c]]) => [k, t, c + (c === 1 ? ' visit' : ' visits')]), typeC, byType[0][1][0])}</div>
          <h2 style="margin-top:22px">Biggest bills</h2><div class="tile scroll"><table class="tbl"><tbody>${top.map((x) => `<tr class="click" data-visit="${esc(x.id)}"><td>${fd(x.date)}</td><td>${esc(x.summary)}</td><td class="num">${n(x.total)}</td></tr>`).join('')}</tbody></table></div></div>
      </section>
      <section class="sec"><h2>Odometer over time</h2><p class="hint">Reading at each visit; the hollow dot is today’s estimate, the dashed line the next service point.</p><div class="tile"><div class="fig" id="figOdo"></div></div></section>`;
    [['#splitGeneral', sp.g, true], ['#splitOther', sp.o, false]].forEach(([sel, t, general]) => $$(sel + ' .bar-row').forEach((b) => {
      const k = b.dataset.k, card = () => splitCard(t, k, general);
      b.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') showTipHtml(e, card()); });
      b.addEventListener('pointerleave', closeTip);
      b.addEventListener('focus', () => { if (!b.matches(':focus-visible')) return; const r = b.getBoundingClientRect(); showTipHtml({ clientX: r.left + r.width / 3, clientY: r.bottom - 8 }, card()); });
      b.addEventListener('blur', closeTip);
      b.addEventListener('click', () => { closeTip(); S.f = { q: '', type: '', year: '', cat: general ? '' : k, comp: general ? k : '' }; go('history'); });
    }));
    $$('#catBars .bar-row').forEach((b) => b.addEventListener('click', () => { S.f = { q: '', type: '', year: '', cat: b.dataset.k, comp: '' }; go('history'); }));
    $$('#typeBars .bar-row').forEach((b) => b.addEventListener('click', () => { S.f = { q: '', type: b.dataset.k, year: '', cat: '', comp: '' }; go('history'); }));
    $$('[data-visit]', el).forEach((tr) => tr.addEventListener('click', () => openVisit(tr.dataset.visit)));
    chart($('#figYears'), drawYears);
    chart($('#figOdo'), drawOdo);
  }

  /* ---------- cost per km: facts and running-cost comparison ---------- */
  let RC = null;
  async function loadRC() { if (!RC) RC = await getJSON('data/running-costs.json'); return RC; }
  function rcSaved() { try { return JSON.parse(localStorage.getItem('sb-rc') || '{}') || {}; } catch (e) { return {}; } }
  function rcSave(o) { try { localStorage.setItem('sb-rc', JSON.stringify(o)); } catch (e) { /* storage unavailable */ } }

  async function vPerKm(el) {
    const v = S.v, d = v.d;
    el.innerHTML = '<p class="hint">Loading running costs…</p>';
    let rc; try { rc = await loadRC(); } catch (e) { el.innerHTML = '<p class="empty">Could not load data/running-costs.json.</p>'; return; }
    if (S.tab !== 'perkm' || S.v !== v) return;
    const km = d.last.km - d.first.km;
    const days = (pd(d.last.date) - pd(d.first.date)) / DAY;
    const perKm = d.perKm;
    const items = d.visits.flatMap((x) => x.items).filter((i) => i.kind !== 'Discount');
    const routine = d3.sum(items.filter((i) => i.category === 'Oil & filters' || i.category === 'Service labour'), (i) => i.amount);
    const hvKm = (() => { const hv = d.visits.find((x) => x.items.some((i) => i.component === 'HV battery')); return hv ? { cost: d3.sum(hv.items.filter((i) => i.component === 'HV battery'), (i) => i.amount), km: d.last.km - hv.km, date: hv.date } : null; })();
    const mine = rc.vehicles.find((x) => x.id === 'mine');
    const saved = rcSaved();
    const st = { km: saved.km || d.kmYear, cars: {} };
    rc.vehicles.forEach((c) => { st.cars[c.id] = { eff: (saved.cars && saved.cars[c.id] && saved.cars[c.id].eff) || c.eff, maint: c.maint == null ? +perKm.toFixed(2) : ((saved.cars && saved.cars[c.id] && saved.cars[c.id].maint) || c.maint) }; });
    const litres = km / st.cars.mine.eff;
    const fuelSoFar = litres * rc.prices.petrol92.value;
    const facts = [
      ['Every 1,000 km', rs(perKm * 1000), 'in maintenance, on average, across all your bills.'],
      ['Per day of driving', rs(d.total / days), `Spread over the ${n(days)} days between your first and last bill.`],
      ['Routine servicing only', 'Rs ' + nf2.format(routine / km) + '/km', 'Oil, filters and service labour. Everything else is repairs and tyres.'],
      hvKm ? ['HV battery so far', 'Rs ' + nf2.format(hvKm.cost / hvKm.km) + '/km', `${rs(hvKm.cost)} spread over ${kmS(hvKm.km)} since ${fd(hvKm.date)}. It gets cheaper every km you drive.`] : null,
      ['Fuel used (estimate)', '≈ ' + n(litres) + ' L', `At ${st.cars.mine.eff} km/L over ${kmS(km)}: about ${rs(fuelSoFar)} at today's Petrol 92 price, ${(fuelSoFar / d.total).toFixed(1)}× your maintenance.`],
      ['Distance on record', (km / 40075).toFixed(1) + '× around the Earth', `${kmS(km)} from ${fd(d.first.date)} to ${fd(d.last.date)}, about ${kmS(km / d.visits.length)} between workshop visits.`],
    ].filter(Boolean);
    const icons = {
      mine: '<path d="M3 15l1.7-5a2 2 0 0 1 1.9-1.4h10.8a2 2 0 0 1 1.9 1.4L21 15v3H3z"/><circle cx="7.5" cy="18" r="1.6"/><circle cx="16.5" cy="18" r="1.6"/><path d="M11 5l-2 3h4l-2 3"/>',
      petrol: '<path d="M5 20V5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 14 5v15M3.5 20h12M14 9h2a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V8l-2.5-2.5"/><path d="M7.5 7h4"/>',
      diesel: '<path d="M5 20V5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 14 5v15M3.5 20h12M14 9h2a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V8l-2.5-2.5"/><path d="M8 7h3.5M8 10h3.5"/>',
      ev: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    };
    const P = rc.prices;
    const energyPrice = (fuel) => (fuel === 'electricity' ? P.electricity.value * (1 + P.electricity.levy) : P[fuel].value);
    const calc = (c) => {
      const s = st.cars[c.id];
      const energy = c.fuel === 'electricity' ? s.eff * energyPrice(c.fuel) : energyPrice(c.fuel) / s.eff;
      return { energy, maint: s.maint, total: energy + s.maint };
    };
    el.innerHTML = `
    <a class="back" href="#${esc(v.id)}-costs"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Costs</a>
    <section class="pk-hero tile">
      <div><p class="t-sub">Maintenance cost per km, from your bills</p>
        <div class="pk-big">Rs ${nf2.format(perKm)}<small>/km</small></div>
        <p class="t-sub">${rs(d.total)} over ${kmS(km)} · ${fd(d.first.date)} – ${fd(d.last.date)}</p></div>
      <div class="pk-plus"><p class="t-sub">With fuel (estimate)</p><div class="pk-mid" id="pkWithFuel">—</div><p class="t-sub">Petrol 92 at Rs ${n(P.petrol92.value)}/L, <span id="pkEffNote">${st.cars.mine.eff}</span> km/L</p></div>
    </section>
    <h2 class="fu-h2">Interesting facts</h2>
    <div class="pk-facts">${facts.map(([t, big, s]) => `<div class="tile pk-fact"><span class="t-sub">${esc(t)}</span><b>${esc(big)}</b><p>${esc(s)}</p></div>`).join('')}</div>
    <div class="pk-cmp-head">
      <div><h2 class="fu-h2" style="margin-bottom:2px">What it costs to run</h2><p class="hint">Fuel or electricity plus maintenance, per km, at today's Sri Lankan prices. Change any number to match your own.</p></div>
      <label class="pk-km">Km a year <input class="input" type="number" id="pkKm" min="1000" step="1000" value="${esc(st.km)}"></label>
    </div>
    <div class="pk-cards">${rc.vehicles.map((c) => `
      <section class="tile pk-card" data-car="${esc(c.id)}">
        <div class="pk-card-top"><span class="pk-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${icons[c.id] || icons.petrol}</svg></span><span class="pk-flag" hidden>Cheapest</span></div>
        <h3>${esc(c.name)}</h3><p class="t-sub">${esc(c.kind)}</p>
        <div class="pk-total"><span data-o="total">—</span><small>/km</small></div>
        <div class="pk-split"><i data-o="barE"></i><i data-o="barM"></i></div>
        <dl class="pk-dl">
          <div><dt><span class="sw" style="background:var(--orange)"></span>${c.fuel === 'electricity' ? 'Electricity' : 'Fuel'}</dt><dd data-o="energy">—</dd></div>
          <div><dt><span class="sw" style="background:var(--green)"></span>Maintenance</dt><dd data-o="maint">—</dd></div>
          <div><dt>Per month</dt><dd data-o="month">—</dd></div>
          <div><dt>Per year</dt><dd data-o="year">—</dd></div>
        </dl>
        <div class="pk-inputs">
          <label>${c.effUnit === 'kWh/km' ? 'kWh per km' : 'km per litre'}<input class="input" type="number" step="${c.effUnit === 'kWh/km' ? '0.01' : '0.5'}" min="0.01" data-i="eff" value="${esc(st.cars[c.id].eff)}"></label>
          <label>Maintenance Rs/km<input class="input" type="number" step="0.5" min="0" data-i="maint" value="${esc(st.cars[c.id].maint)}" ${c.maint == null ? 'readonly title="From your bills"' : ''}></label>
        </div>
        <p class="pk-note">${esc(c.note)}</p>
        <p class="pk-price">${esc(c.fuel === 'electricity' ? `${P.electricity.label}: Rs ${P.electricity.value}/kWh + ${P.electricity.levy * 100}% levy` : `${P[c.fuel].label}: Rs ${P[c.fuel].value}/L since ${fd(P[c.fuel].since)}`)}</p>
      </section>`).join('')}</div>
    <p class="hint pk-src">Prices as of ${fd(rc.updated)}: ${Object.values(P).map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.source)}</a>`).join(' · ')}. Charging on the standard domestic tariff above 180 units costs about Rs ${n(P.electricity.standard)}/kWh, roughly 3× the off-peak rate. Vehicle prices, insurance and depreciation are not included.</p>`;

    const update = () => {
      const res = rc.vehicles.map((c) => ({ c, r: calc(c) }));
      const best = d3.min(res, (x) => x.r.total);
      const maxT = d3.max(res, (x) => x.r.total);
      res.forEach(({ c, r }) => {
        const card = $(`.pk-card[data-car="${c.id}"]`, el); if (!card) return;
        const set = (k, t) => { const e = $(`[data-o="${k}"]`, card); if (e) e.textContent = t; };
        set('total', 'Rs ' + nf2.format(r.total)); set('energy', 'Rs ' + nf2.format(r.energy) + '/km'); set('maint', 'Rs ' + nf2.format(r.maint) + '/km');
        set('month', rs((r.total * st.km) / 12)); set('year', rs(r.total * st.km));
        $('[data-o="barE"]', card).style.width = ((r.energy / maxT) * 100).toFixed(1) + '%';
        $('[data-o="barM"]', card).style.width = ((r.maint / maxT) * 100).toFixed(1) + '%';
        const cheapest = Math.abs(r.total - best) < 1e-9;
        card.classList.toggle('best', cheapest); $('.pk-flag', card).hidden = !cheapest;
      });
      const m = res.find((x) => x.c.id === 'mine');
      if (m) { $('#pkWithFuel', el).textContent = 'Rs ' + nf2.format(m.r.total) + '/km'; $('#pkEffNote', el).textContent = st.cars.mine.eff; }
      rcSave({ km: st.km, cars: Object.fromEntries(Object.entries(st.cars).map(([k, x]) => [k, k === 'mine' ? { eff: x.eff } : x])) });
    };
    $$('.pk-card input[data-i]', el).forEach((inp) => inp.addEventListener('input', () => {
      const id = inp.closest('.pk-card').dataset.car, val = parseFloat(inp.value);
      if (!(val > 0) && !(inp.dataset.i === 'maint' && val === 0)) return;
      st.cars[id][inp.dataset.i] = val; update();
    }));
    $('#pkKm', el).addEventListener('input', (e) => { const val = parseFloat(e.target.value); if (val > 0) { st.km = val; update(); } });
    update();
  }

  /* ---------- documents ---------- */
  function vDocs(el) {
    const docs = S.v.documents.filter((x) => inRange(x.date));
    if (!docs.length) { el.innerHTML = '<section class="sec"><h2>Documents</h2><div class="tile"><p class="hint" style="margin:0">No documents dated in this period.</p></div></section>'; return; }
    const kinds = Array.from(new Set(docs.map((x) => x.kind)));
    el.innerHTML = `<section class="sec"><h2>Documents</h2><p class="hint">${n(docs.length)} files: ${esc(kinds.join(', '))}. Click one to read it.</p>
      <div class="docs">${docs.map((x, i) => `<button class="doc" type="button" data-i="${i}"><img src="${esc(x.image)}" alt="" loading="lazy"><div><b>${esc(x.title)}</b><span>${fd(x.date)} · ${esc(x.kind)}</span></div></button>`).join('')}</div></section>`;
    const list = docs.map((x) => ({ title: x.title, sub: fd(x.date) + ' · ' + x.kind, image: x.image, original: x.original }));
    $$('.doc', el).forEach((b) => b.addEventListener('click', () => openLB(list, +b.dataset.i)));
  }

  /* ---------- info ---------- */
  function vInfo(el) {
    const v = S.v, d = v.d, ins = v.insurance;
    const now = Date.now();
    const ago = (iso) => {
      const days = Math.max(0, Math.round((now - pd(iso)) / DAY));
      if (days < 45) return days + ' days';
      const mo = Math.round(days / 30.44);
      return mo < 12 ? mo + ' months' : (mo / 12).toFixed(1).replace(/\.0$/, '') + ' years';
    };
    // Build one list of follow-ups: the service due point, the insurance notice and every garage advisory.
    const items = [];
    if (d.due) {
      const over = d.overdueRecorded > 0, likely = d.overdueEst > 0;
      items.push({ group: over || likely ? 'now' : 'later', tone: over || likely ? 'r' : 'g', label: over ? 'Overdue' : likely ? 'Due now' : 'On track',
        title: 'General service', meta: `Due at ${kmS(d.due.km)}${d.due.date ? ' or ' + fd(d.due.date) : ''}`,
        detail: over ? `Car was at ${kmS(d.last.km)} on ${fd(d.last.date)}, ${kmS(d.overdueRecorded)} past the due point.` : `About ${kmS(Math.max(0, d.due.km - d.estNow))} to go at your usual pace.`,
        action: 'Book a lube service: 0W-20 oil, oil filter, brake service.' });
    }
    if (ins) {
      const expired = pd(ins.expiry) < now;
      items.push({ group: expired ? 'now' : 'done', tone: expired ? 'a' : 'g', label: expired ? 'Check' : 'Current',
        title: 'Insurance', meta: `${ins.insurer} · notice expired ${fd(ins.expiry)}`, detail: ins.note, action: expired ? 'Upload the current policy so its renewal date can be tracked.' : '' });
    }
    v.advisories.forEach((a) => {
      const g = a.status === 'Open' ? 'now' : a.status === 'Ongoing' ? 'ongoing' : 'done';
      items.push({ group: g, tone: g === 'now' ? 'o' : g === 'ongoing' ? 'a' : 'g', label: a.status === 'Done' ? 'Completed' : a.status,
        title: a.text, meta: `Raised ${fd(a.raised)} at ${kmS(a.km)}${a.done ? (a.local ? ' · marked done ' : ' · done ') + fd(a.done) : a.status === 'Open' ? ' · open for ' + ago(a.raised) : ''}`,
        detail: a.note || '', action: '', visit: a.done ? null : a.raised, btn: doneBtn(a, a.text, false) });
    });
    const groups = [['now', 'Needs attention', 'Overdue items, open garage advice and documents to check.'], ['ongoing', 'Ongoing care', 'Habits the garage asked you to keep up.'], ['done', 'Completed', 'Advice a later bill shows was done, or that you marked done.']];
    const count = (g) => items.filter((x) => x.group === g).length;
    const row = (x) => `<li class="fu tone-${x.tone}">
        <span class="fu-dot" aria-hidden="true"></span>
        <div class="fu-main"><div class="fu-top"><b>${esc(x.title)}</b><span class="pill ${x.tone}">${esc(x.label)}</span></div>
          <div class="fu-meta">${esc(x.meta)}</div>
          ${x.detail ? `<div class="fu-detail">${esc(x.detail)}</div>` : ''}
          ${x.action ? `<div class="fu-action">${esc(x.action)}</div>` : ''}
          ${x.btn ? `<div class="fu-btns">${x.btn}</div>` : ''}</div></li>`;
    const section = ([g, title, hint]) => {
      const list = items.filter((x) => x.group === g);
      if (!list.length) return '';
      const body = `<ul class="fu-list">${list.map(row).join('')}</ul>`;
      return g === 'done'
        ? `<details class="fu-group"><summary><span><b>${esc(title)}</b> <span class="fu-count">${n(list.length)}</span></span><span class="chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span></summary><p class="hint">${esc(hint)}</p>${body}</details>`
        : `<section class="fu-group"><div class="fu-head"><b>${esc(title)}</b> <span class="fu-count">${n(list.length)}</span></div><p class="hint">${esc(hint)}</p>${body}</section>`;
    };
    const facts = [['Registration', v.plate.province + ' ' + v.plate.number], ['Make and model', `${v.make} ${v.model} (${v.model_code})`], ['Fuel', v.fuel], ['Year', v.year],
      ['First registered', v.first_registered], ['Engine', v.engine], ['Chassis', v.chassis], ['Imported', `${fd(v.imported.date)} at ${kmS(v.imported.km)}`],
      ['Tyres', v.tyre_size], ['Engine oil', v.oil_spec], ['Service interval', `${kmS(v.service_interval.km)} or ${v.service_interval.months} months`]];
    const badGaps = d.gaps.filter((g) => g.km > d.interval * 2);

    el.innerHTML = `
    <div class="fu-stats">
      <div class="tile fu-stat"><span class="l">Needs attention</span><span class="v down">${n(count('now'))}</span></div>
      <div class="tile fu-stat"><span class="l">Ongoing care</span><span class="v">${n(count('ongoing'))}</span></div>
      <div class="tile fu-stat"><span class="l">Completed</span><span class="v up">${n(count('done'))}</span></div>
      <div class="tile fu-stat"><span class="l">Bills to collect</span><span class="v">${n(v.missing.length)}</span></div>
    </div>
    <div class="fu-layout">
      <div class="fu-col">${groups.map(section).join('')}</div>
      <aside class="fu-col">
        <section class="tile fu-card"><div class="fu-head"><b>Bills still to add</b> <span class="fu-count">${n(v.missing.length)}</span></div>
          <ul class="checklist">${v.missing.map((m) => `<li><span class="box" aria-hidden="true"></span>${esc(m)}</li>`).join('')}</ul></section>
        <section class="tile fu-card"><div class="fu-head"><b>Gaps between oil changes</b>${badGaps.length ? ` <span class="pill r">${n(badGaps.length)} to check</span>` : ''}</div>
          <p class="hint">Over ${kmS(d.interval * 2)} between bills usually means a missing bill or a late service.</p>
          <ul class="gaps">${d.gaps.map((g) => { const bad = g.km > d.interval * 2; return `<li class="${bad ? 'bad' : ''}"><span>${esc(fd(g.from.date))} → ${esc(fd(g.to.date))}</span><b>${n(g.km)} km</b></li>`; }).join('')}</ul></section>
      </aside>
    </div>
    <h2 class="fu-h2">Vehicle file</h2>
    <div class="fu-files">
      <section class="tile fu-card"><div class="fu-head"><b>Details</b></div><dl class="facts">${facts.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl></section>
      <section class="tile fu-card"><div class="fu-head"><b>Garages</b></div>${v.garages.map((g) => `<div class="garage"><b>${esc(g.name)}</b><span>${esc(g.address)}</span><span class="hint">${esc(g.note)} · ${n(d.visits.filter((x) => x.garage.startsWith(g.name.split(' ')[0])).length)} visits</span></div>`).join('')}</section>
      ${ins ? `<section class="tile fu-card"><div class="fu-head"><b>Insurance</b> <span class="pill ${pd(ins.expiry) < now ? 'a' : 'g'}">${pd(ins.expiry) < now ? 'Out of date' : 'Current'}</span></div><dl class="facts"><dt>Insurer</dt><dd>${esc(ins.insurer)}</dd><dt>Broker</dt><dd>${esc(ins.broker)}</dd><dt>Policy</dt><dd>${esc(ins.policy)}</dd><dt>Sum insured</dt><dd>${rs(ins.sum_insured)}</dd><dt>Premium</dt><dd>Rs ${nf2.format(ins.premium)}</dd><dt>Expiry</dt><dd>${fd(ins.expiry)}</dd></dl></section>` : ''}
    </div>`;
  }

  function advTable(list) {
    return `<div class="tile scroll"><table class="tbl stack"><thead><tr><th>Raised</th><th>Advice</th><th>Status</th></tr></thead><tbody>${list.map((a) => {
      const cls = a.status === 'Open' ? 'o' : a.status === 'Done' ? 'g' : 'a';
      return `<tr><td>${fd(a.raised)}</td><td>${esc(a.text)}${a.note ? `<span class="note">${esc(a.note)}</span>` : ''}</td><td><span class="pill ${cls}">${esc(a.status)}${a.done ? ' · ' + fd(a.done) : ''}</span></td></tr>`;
    }).join('')}</tbody></table></div>`;
  }

  /* ---------- charts ---------- */
  function chart(el, fn) {
    if (!el) return;
    const draw = () => { try { fn(el); } catch (e) { el.innerHTML = '<p class="hint" style="padding:12px">This chart could not be drawn.</p>'; } };
    const ro = new ResizeObserver(draw); ro.observe(el); el._draw = draw; observers.push(ro);
  }
  function disconnect() { observers.forEach((o) => o.disconnect()); observers = []; }
  function redrawAll() { $$('.fig').forEach((f) => f._draw && f._draw()); }

  const tip = $('#tip');
  function showTip(ev, title, lines) { showTipHtml(ev, `<b>${esc(title)}</b>` + lines.map((l) => `<span>${esc(l)}</span>`).join('')); }
  function showTipHtml(ev, html) {
    tip.innerHTML = html;
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
  }
  function closeTip() { tip.hidden = true; }

  function timeDomain(d) {
    const dates = d.visits.map((x) => pd(x.date));
    if (d.due && d.due.date) dates.push(pd(d.due.date));
    return [d3.utcMonth.offset(d3.min(dates), -2), d3.utcMonth.offset(d3.max(dates), 2)];
  }
  const svgIn = (el, label) => { el.innerHTML = ''; return d3.select(el).append('svg').attr('role', 'img').attr('aria-label', label); };
  const xAxis = (g, x, W) => g.call(d3.axisBottom(x).ticks(W < 520 ? 4 : Math.floor(W / 100)).tickSizeOuter(0));

  function drawTimeline(el) {
    const d0 = S.v.d, W = el.clientWidth, H = el.clientHeight, m = { t: 18, r: 16, b: 26, l: 46 };
    const d = { ...d0, visits: d0.visits.filter((x) => inRange(x.date)) };
    if (!d.visits.length) { el.innerHTML = '<p class="hint" style="padding:40px 0;text-align:center">No visits in this period.</p>'; return; }
    const [ra, rb] = bounds();
    const svg = svgIn(el, 'Cost of each visit over time');
    const x = d3.scaleUtc().domain(ra || rb ? [ra ? pd(ra) : d3.utcMonth.offset(pd(d.visits[0].date), -1), rb ? d3.utcDay.offset(pd(rb), 1) : d3.utcMonth.offset(pd(d.visits[d.visits.length - 1].date), 1)] : timeDomain(d0)).range([m.l, W - m.r]);
    const y = d3.scaleSqrt().domain([0, d3.max(d.visits, (v) => v.total) * 1.08]).range([H - m.b, m.t]);
    const ticks = [10000, 50000, 100000, 250000, 500000].filter((t) => t < y.domain()[1]);
    svg.append('g').attr('class', 'grid').selectAll('line').data(ticks).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y);
    svg.append('g').attr('class', 'ax').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(ticks).tickFormat((t) => t / 1000 + 'K').tickSize(0)).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'ax').attr('transform', `translate(0,${H - m.b})`).call((g) => xAxis(g, x, W));
    if (d.due && d.due.date && x(pd(d.due.date)) <= W - m.r && x(pd(d.due.date)) >= m.l) {
      const xx = x(pd(d.due.date));
      svg.append('line').attr('x1', xx).attr('x2', xx).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--red)').style('stroke-dasharray', '4 3');
      svg.append('text').attr('class', 'lab-m').attr('x', xx - 6).attr('y', m.t + 2).attr('text-anchor', 'end').text('Service due by date');
    }
    const g = svg.append('g').selectAll('g').data(d.visits).join('g').style('cursor', 'pointer').style('opacity', (v) => (matches(v) ? 1 : 0.15));
    g.append('line').attr('x1', (v) => x(pd(v.date))).attr('x2', (v) => x(pd(v.date))).attr('y1', y(0)).attr('y2', (v) => y(v.total)).style('stroke', (v) => typeC(v.type)).style('stroke-width', 4).style('stroke-linecap', 'round').style('stroke-dasharray', '0.1 6');
    g.append('circle').attr('cx', (v) => x(pd(v.date))).attr('cy', (v) => y(v.total)).attr('r', 5).style('fill', (v) => typeC(v.type)).style('stroke', 'var(--tile)').style('stroke-width', 2);
    g.append('rect').attr('x', (v) => x(pd(v.date)) - 10).attr('y', m.t).attr('width', 20).attr('height', H - m.t - m.b).style('fill', 'transparent');
    g.on('pointermove', (ev, v) => showTip(ev, fd(v.date) + ' · ' + rs(v.total), [v.summary, v.type + ' · ' + kmS(v.km)])).on('pointerleave', closeTip).on('click', (ev, v) => { closeTip(); openVisit(v.id); });
    if (W > 520) {
      const big = d.visits.slice().sort((a, b) => b.total - a.total).slice(0, 3);
      svg.append('g').selectAll('text').data(big).join('text').attr('class', 'lab').attr('x', (v) => x(pd(v.date)) + 11).attr('y', (v) => y(v.total) + 4).text((v) => short(v.total));
    }
  }

  function drawMatrix(el) {
    const d = S.v.d;
    const rows = partRows(d);
    const rowH = 26, m = { t: 8, r: 16, b: 28 };
    el.style.minHeight = m.t + m.b + rows.length * rowH + 'px';
    const W = el.clientWidth, H = m.t + m.b + rows.length * rowH;
    const svg = svgIn(el, 'When each part or job was done');
    const labels = svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'lab').attr('y', (c, i) => m.t + i * rowH + rowH / 2 + 4).text((c) => c.component).style('cursor', 'pointer')
      .on('click', (ev, c) => { S.f = { q: '', type: '', year: '', cat: '', comp: c.component }; go('history'); });
    let lw = 0; labels.each(function () { lw = Math.max(lw, this.getComputedTextLength()); });
    const left = Math.min(W * 0.42, (lw || 110) + 26);
    labels.attr('x', left - 20).attr('text-anchor', 'end');
    svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', left - 10).attr('cy', (c, i) => m.t + i * rowH + rowH / 2).attr('r', 4).style('fill', (c) => catC(c.category));
    const x = d3.scaleUtc().domain(timeDomain(d)).range([left, W - m.r]);
    const yi = new Map(rows.map((c, i) => [c.component, i]));
    svg.append('g').attr('class', 'grid').selectAll('line').data(rows).join('line').attr('x1', left).attr('x2', W - m.r).attr('y1', (c, i) => m.t + i * rowH + rowH / 2).attr('y2', (c, i) => m.t + i * rowH + rowH / 2);
    svg.append('g').attr('class', 'ax').attr('transform', `translate(0,${H - m.b})`).call((g) => xAxis(g, x, W - left));
    const pts = [];
    d.visits.forEach((v) => {
      const by = d3.group(v.items.filter((i) => i.component && yi.has(i.component)), (i) => i.component);
      by.forEach((list, comp) => pts.push({ v, comp, list, amt: d3.sum(list, (i) => i.amount) }));
    });
    const r = d3.scaleSqrt().domain([0, d3.max(pts, (p) => p.amt) || 1]).range([4.5, 13]);
    svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (p) => x(pd(p.v.date))).attr('cy', (p) => m.t + yi.get(p.comp) * rowH + rowH / 2).attr('r', (p) => r(p.amt))
      .style('fill', (p) => catC(p.list[0].category)).style('fill-opacity', 0.85).style('stroke', 'var(--tile)').style('stroke-width', 1.5).style('cursor', 'pointer').style('opacity', (p) => (inRange(p.v.date) ? 1 : 0.12))
      .on('pointermove', (ev, p) => showTip(ev, p.comp + ' · ' + fd(p.v.date), [...p.list.map((i) => i.item + ' — ' + (i.amount ? rs(i.amount) : 'no charge')), kmS(p.v.km)]))
      .on('pointerleave', closeTip).on('click', (ev, p) => { closeTip(); openVisit(p.v.id); });
  }

  function drawYears(el) {
    const d = S.v.r || S.v.d, W = el.clientWidth, H = el.clientHeight, m = { t: 14, r: 12, b: 26, l: 48 };
    const items = d.visits.flatMap((v) => v.items.map((i) => ({ ...i, year: v.date.slice(0, 4) }))).filter((i) => i.kind !== 'Discount' && i.amount > 0);
    const cats = Object.keys(CATS);
    const data = d.years.map((yr) => { const o = { year: yr }; cats.forEach((c) => (o[c] = d3.sum(items.filter((i) => i.year === yr && i.category === c), (i) => i.amount))); return o; });
    const stack = d3.stack().keys(cats)(data);
    const svg = svgIn(el, 'Spending by year, split by area of the car');
    const x = d3.scaleBand().domain(d.years).range([m.l, W - m.r]).padding(0.35);
    const y = d3.scaleLinear().domain([0, d3.max(data, (o) => d3.sum(cats, (c) => o[c])) * 1.08]).nice().range([H - m.b, m.t]);
    svg.append('g').attr('class', 'grid').selectAll('line').data(y.ticks(4)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y);
    svg.append('g').attr('class', 'ax').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat((t) => (t ? t / 1000 + 'K' : '0')).tickSize(0)).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'ax').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSizeOuter(0));
    svg.append('g').selectAll('g').data(stack).join('g').style('fill', (s) => catC(s.key)).selectAll('rect').data((s) => s.map((p) => ({ p, key: s.key }))).join('rect')
      .attr('x', (o) => x(o.p.data.year)).attr('width', x.bandwidth()).attr('y', (o) => y(o.p[1])).attr('height', (o) => Math.max(0, y(o.p[0]) - y(o.p[1])))
      .on('pointermove', (ev, o) => showTip(ev, o.key + ' · ' + o.p.data.year, [rs(o.p[1] - o.p[0]), 'Year total ' + rs(d3.sum(cats, (c) => o.p.data[c]))])).on('pointerleave', closeTip);
    svg.append('g').selectAll('text').data(data).join('text').attr('class', 'lab').attr('text-anchor', 'middle').attr('x', (o) => x(o.year) + x.bandwidth() / 2).attr('y', (o) => y(d3.sum(cats, (c) => o[c])) - 6).text((o) => short(d3.sum(cats, (c) => o[c])));
  }

  function drawOdo(el) {
    const d = S.v.d, W = el.clientWidth, H = el.clientHeight, m = { t: 16, r: 16, b: 26, l: 52 };
    const today = d3.utcDay.floor(new Date());
    const dom = timeDomain(d); if (today > dom[1]) dom[1] = d3.utcMonth.offset(today, 1);
    const svg = svgIn(el, 'Odometer reading at each visit');
    const x = d3.scaleUtc().domain(dom).range([m.l, W - m.r]);
    const maxKm = Math.max(d.estNow, d.due ? d.due.km : 0, d.last.km);
    const y = d3.scaleLinear().domain([Math.floor(d.first.km * 0.85 / 10000) * 10000, maxKm * 1.03]).nice().range([H - m.b, m.t]);
    svg.append('g').attr('class', 'grid').selectAll('line').data(y.ticks(5)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y);
    svg.append('g').attr('class', 'ax').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((t) => t / 1000 + 'K').tickSize(0)).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'ax').attr('transform', `translate(0,${H - m.b})`).call((g) => xAxis(g, x, W));
    if (d.due) {
      svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(d.due.km)).attr('y2', y(d.due.km)).style('stroke', 'var(--red)').style('stroke-dasharray', '4 3');
      svg.append('text').attr('class', 'lab-m').attr('x', m.l + 6).attr('y', y(d.due.km) - 6).text('Service due ' + kmS(d.due.km));
    }
    svg.append('path').datum(d.visits).attr('d', d3.line().x((v) => x(pd(v.date))).y((v) => y(v.km))).style('fill', 'none').style('stroke', 'var(--orange)').style('stroke-width', 2);
    svg.append('line').attr('x1', x(pd(d.last.date))).attr('y1', y(d.last.km)).attr('x2', x(today)).attr('y2', y(d.estNow)).style('stroke', 'var(--orange)').style('stroke-dasharray', '3 3');
    svg.append('circle').attr('cx', x(today)).attr('cy', y(d.estNow)).attr('r', 6).style('fill', 'var(--tile)').style('stroke', 'var(--orange)').style('stroke-width', 2)
      .on('pointermove', (ev) => showTip(ev, 'Today (estimate)', ['About ' + kmS(d.estNow), 'at ' + kmS(d.kmYear) + ' a year'])).on('pointerleave', closeTip);
    svg.append('g').selectAll('circle').data(d.visits).join('circle').attr('cx', (v) => x(pd(v.date))).attr('cy', (v) => y(v.km)).attr('r', 4.5).style('fill', 'var(--orange)').style('stroke', 'var(--tile)').style('stroke-width', 1.5).style('cursor', 'pointer')
      .on('pointermove', (ev, v) => showTip(ev, fd(v.date), [kmS(v.km), v.summary])).on('pointerleave', closeTip).on('click', (ev, v) => { closeTip(); openVisit(v.id); });
  }

  /* ---------- lightbox ---------- */
  const lb = $('#lightbox');
  let lbReturn = null;
  let lbTimer = 0;
  function openLB(list, i) {
    S.lb = { list, i: Math.max(0, i) }; lbReturn = document.activeElement;
    clearTimeout(lbTimer); lb.hidden = false; showLB();
    lb.getBoundingClientRect(); lb.classList.add('open'); $('#lbClose').focus();
    scrollLock(true);
  }
  function showLB() {
    const it = S.lb.list[S.lb.i];
    $('#lbTitle').textContent = it.title; $('#lbSub').textContent = it.sub + ' · ' + (S.lb.i + 1) + ' of ' + S.lb.list.length;
    $('#lbImg').src = it.image; $('#lbImg').alt = it.title; $('#lbOrig').href = it.original;
    $('.lb-body').scrollTop = 0;
  }
  function closeLB() {
    scrollLock(false);
    lb.classList.remove('open');
    lbTimer = setTimeout(() => { lb.hidden = true; }, reduceMotion() ? 0 : 170);
    if (lbReturn) lbReturn.focus();
  }
  const step = (k) => { S.lb.i = (S.lb.i + k + S.lb.list.length) % S.lb.list.length; showLB(); };
  $('#lbClose').addEventListener('click', closeLB);
  $('#lbPrev').addEventListener('click', () => step(-1));
  $('#lbNext').addEventListener('click', () => step(1));
  lb.addEventListener('click', (e) => { if (e.target === lb) closeLB(); });
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') closeLB(); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
  });

  /* ---------- start ---------- */
  async function boot() {
    initLenis();
    try { S.garage = await getJSON('data/garage.json'); }
    catch (e) { $('#main').innerHTML = '<p class="empty">Could not load data/garage.json. If you opened index.html straight from disk, serve the folder instead (for example with GitHub Pages).</p>'; return; }
    addEventListener('hashchange', route);
    // Once the full top bar has scrolled away, a slim bar with just the car's name takes its place.
    const markScrolled = () => {
      const t = $('.topbar'), m = $('#minibar');
      if (t && m) m.classList.toggle('show', scrollY > t.offsetTop + t.offsetHeight - 8);
    };
    document.addEventListener('click', (e) => { if (e.target.closest('#minibar .mb-name')) scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }); });
    addEventListener('scroll', markScrolled, { passive: true });
    new MutationObserver(markScrolled).observe($('#main'), { childList: true });
    $('#main').addEventListener('click', (e) => {
      const b = e.target.closest('[data-done],[data-undo]'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.dataset.done) markDone(b);
      else { setDone(b.dataset.undo, false); toast((b.dataset.title || 'Reminder') + ' moved back to open'); }
    });
    if (!location.hash && S.garage.vehicles.length === 1) { location.hash = S.garage.vehicles[0].id; return; }
    route();
  }
  if (window.d3) boot(); else $('#main').innerHTML = '<p class="empty">The chart library did not load. Check the internet connection and reload.</p>';
}
