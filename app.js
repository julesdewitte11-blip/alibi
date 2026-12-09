/* Alibi · testversie. Alle gegevens blijven in localStorage op dit toestel. */
'use strict';

const KEY = 'alibi.v1';
const APP_VERSION = '0.1.0';
const DEFAULT_ACTS = ['Scherm', 'Stress', 'Werk', 'Sport', 'Alcohol', 'Weinig gegeten', 'Reizen', 'Weersomslag'];
const NONE = 'Geen preventie';
const PREV_OPTS = [NONE, 'Propranolol', 'Metoprolol', 'Topiramaat', 'Amitriptyline', 'Flunarizine', 'Candesartan', 'Erenumab (Aimovig)', 'Fremanezumab (Ajovy)', 'Galcanezumab (Emgality)', 'Eptinezumab (Vyepti)', 'Botox'];
const PAIN_OPTS = ['Sumatriptan', 'Rizatriptan', 'Zolmitriptan', 'Eletriptan', 'Almotriptan', 'Naratriptan', 'Frovatriptan', 'Ibuprofen', 'Naproxen', 'Paracetamol', 'Aspirine', 'Domperidon (misselijkheid)', 'Metoclopramide (misselijkheid)'];
const FREQ_OPTS = ['1 tot 3', '4 tot 7', '8 tot 14', '15 of meer'];

/* ---------- opslag ---------- */
function freshData() {
  return {
    v: 1,
    settings: {
      lang: guessLang(), onboarded: false, startDate: null,
      prev: [], pain: [], extraPrev: [], extraPain: [], freq: '', avgSleep: 7,
      cycle: false, remind: true, other: '', acts: DEFAULT_ACTS.slice(),
      lastBackup: null, weekConfirmed: null, backupSnooze: null
    },
    days: {},
    missed: {}
  };
}
function guessLang() {
  const l = (navigator.language || 'nl').slice(0, 2).toLowerCase();
  return l === 'fr' ? 'fr' : 'nl';
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshData();
    return normalize(JSON.parse(raw));
  } catch (e) { return freshData(); }
}
function normalize(d) {
  const base = freshData();
  if (!d || typeof d !== 'object') return base;
  const out = { v: 1, settings: Object.assign(base.settings, d.settings || {}), days: d.days && typeof d.days === 'object' ? d.days : {}, missed: d.missed && typeof d.missed === 'object' ? d.missed : {} };
  Object.keys(out.days).forEach((k) => {
    const e = out.days[k] || {};
    out.days[k] = { pain: e.pain || null, pills: Array.isArray(e.pills) ? e.pills : [], sleep: typeof e.sleep === 'number' ? e.sleep : null, acts: Array.isArray(e.acts) ? e.acts : [], start: e.start || '', end: e.end || '', note: e.note || '' };
  });
  ['prev', 'pain', 'extraPrev', 'extraPain', 'acts'].forEach((k) => { if (!Array.isArray(out.settings[k])) out.settings[k] = base.settings[k]; });
  return out;
}
let data = load();
let saveError = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); saveError = false; }
  catch (e) { saveError = true; }
}

/* ---------- datums ---------- */
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseKey = (k) => { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const todayKey = () => keyOf(new Date());
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000);
const nowTime = () => { const t = new Date(); return pad(t.getHours()) + ':' + pad(t.getMinutes()); };
const monthKey = (k) => k.slice(0, 7);
function addMonths(mk, n) { const p = mk.split('-').map(Number); const d = new Date(p[0], p[1] - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
function daysInMonth(mk) { const p = mk.split('-').map(Number); return new Date(p[0], p[1], 0).getDate(); }

/* ---------- taal ---------- */
const lang = () => data.settings.lang || 'nl';
const t = (k) => { const v = STR[k] ? STR[k][LANG_IDX[lang()]] : k; return lang() === 'fr' ? v.replace(/ ([?!:;»])/g, '\u00a0$1') : v; };
const L = (name) => (lang() === 'nl' || !DYN[name]) ? name : DYN[name][LANG_IDX[lang()] - 1];
const loc = () => LOCALES[lang()];
const fmtDate = (k, opts) => new Intl.DateTimeFormat(loc(), opts).format(parseKey(k));
const dayLong = (k) => fmtDate(k, { weekday: 'long', day: 'numeric', month: 'long' });
const monthName = (mk, style) => new Intl.DateTimeFormat(loc(), { month: style || 'long' }).format(parseKey(mk + '-01'));
const fmtSleep = (n) => (lang() === 'en' ? String(n) : String(n).replace('.', ',')) + ' ' + t('hours');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- interface-status (niet bewaard) ---------- */
const ui = {
  screen: data.settings.onboarded ? 'home' : 'ob', obStep: 0, editDate: null,
  calMonth: monthKey(todayKey()), sel: todayKey(), toast: '', toastTimer: null,
  editActs: false, newActOpen: false, newAct: '', customPrev: '', customPain: '', weekSel: null
};
let installEvt = null;
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(msg) {
  ui.toast = msg;
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => { ui.toast = ''; render(); }, 6000);
}

/* ---------- afgeleide gegevens ---------- */
function prevNames() { return data.settings.prev.filter((n) => n !== NONE); }
function pillNames() { return data.settings.pain.length ? data.settings.pain : ['Ibuprofen', 'Paracetamol']; }
function newEntry(withStart) { return { pain: null, pills: [], sleep: data.settings.avgSleep, acts: [], start: withStart ? nowTime() : '', end: '', note: '' }; }
function monthStats(mk) {
  let mig = 0, pill = 0, painSum = 0, painN = 0;
  Object.keys(data.days).forEach((k) => {
    if (monthKey(k) !== mk) return;
    const e = data.days[k]; mig++;
    if (e.pills.length) pill++;
    if (e.pain) { painSum += e.pain; painN++; }
  });
  return { mig, pill, avgPain: painN ? painSum / painN : null };
}
function freeStreak() {
  const today = todayKey();
  if (data.days[today]) return 0;
  const start = data.settings.startDate || today;
  const migs = Object.keys(data.days).filter((k) => k < today).sort();
  const last = migs.length ? migs[migs.length - 1] : null;
  const from = last && last >= start ? addDays(last, 1) : start;
  return Math.max(1, daysBetween(from, today) + 1);
}
function weekDue() {
  const s = data.settings;
  if (!s.remind || !s.startDate) return false;
  const today = todayKey();
  if (s.weekConfirmed === today) return false;
  if (daysBetween(s.startDate, today) < 3) return false;
  const sinceConfirm = daysBetween(s.weekConfirmed || s.startDate, today);
  return parseKey(today).getDay() === 0 ? sinceConfirm >= 1 : sinceConfirm >= 8;
}
function backupDue() {
  const s = data.settings; const today = todayKey();
  if (!Object.keys(data.days).length) return false;
  if (s.backupSnooze && daysBetween(s.backupSnooze, today) < 4) return false;
  if (!s.lastBackup) return !!s.startDate && daysBetween(s.startDate, today) >= 7;
  return daysBetween(s.lastBackup.slice(0, 10), today) >= 14;
}

/* ---------- iconen ---------- */
const ICON = {
  leaf: (sz, c) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="${c || '#7FA88B'}" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M5 19c8 0 14-6 14-14C11 5 5 11 5 19z"/><path d="M5 19l8-8"/></svg>`,
  clock: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#9CC0A6" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2.5"/></svg>',
  chev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8E948D" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  send: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l16-8-6 16-3-7-7-1z"/></svg>',
  today: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
  cal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  chart: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 19v-6M12 19V7M18 19v-9"/></svg>',
  gear: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="9" width="18" height="7" rx="3.5" transform="rotate(-35 12 12.5)"/><path d="M10 9l4 6"/></svg>'
};

/* ---------- onderdelen ---------- */
const langSwitch = () => `<div class="lang" role="group" aria-label="${esc(t('language'))}">${[['nl', 'NL', 'Nederlands'], ['en', 'EN', 'English'], ['fr', 'FR', 'Français']].map((x) => `<button data-a="lang" data-v="${x[0]}" aria-label="${x[2]}" class="${lang() === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div>`;
const chip = (name, on, action) => `<button class="chip ${on ? 'on' : ''}" data-a="${action}" data-v="${esc(name)}" aria-pressed="${on}">${esc(L(name))}</button>`;
const toggleBtn = (on, action, label) => `<button class="toggle ${on ? 'on' : ''}" data-a="${action}" role="switch" aria-checked="${on}" aria-label="${esc(label)}"></button>`;
const stepper = (val, label) => `<div class="stepper"><button data-a="sleepDown" aria-label="${esc(t('lessSleep'))}">−</button><span aria-label="${esc(label)}">${fmtSleep(val)}</span><button data-a="sleepUp" aria-label="${esc(t('moreSleep'))}">+</button></div>`;
const toastHtml = () => ui.toast ? `<div class="toast" role="status">${esc(ui.toast)}</div>` : '';

/* ---------- schermen ---------- */
function viewOnboarding() {
  const s = data.settings; const st = ui.obStep;
  const dots = `<div class="dots">${[0, 1, 2, 3].map((i) => `<span class="${i <= st ? 'on' : ''}"></span>`).join('')}</div>`;
  let body = '';
  if (st === 0) {
    body = `<div class="stack s14" style="padding-top:8px">
      <div class="row" style="justify-content:flex-end;margin-bottom:20px">${langSwitch()}</div>
      ${ICON.leaf(56)}
      <h1 style="font-size:30px">${t('welcome')}</h1>
      <div style="font-size:19px;font-weight:700;color:var(--sage2)">${t('slogan')}</div>
      <div style="font-size:16px;line-height:1.5;color:var(--soft)">${t('intro')}</div>
      <div class="sub">${t('privacy')}</div>
      ${!standalone() ? `<div class="card tight small">${t('installHint')}</div>` : ''}
      <button class="btn" style="margin-top:16px" data-a="obNext">${t('begin')}</button>
      <button class="btn ghost small" data-a="import">${t('restoreBackup')}</button>
    </div>`;
  } else if (st === 1) {
    body = `<div class="stack s14">
      <h1>${t('qPrev')}</h1><div class="sub">${t('qPrevSub')}</div>
      <div class="chips">${PREV_OPTS.concat(s.extraPrev).map((n) => chip(n, s.prev.includes(n), 'pickPrev')).join('')}</div>
      <div class="field"><input class="input" data-in="customPrev" value="${esc(ui.customPrev)}" placeholder="${esc(lang() === 'nl' ? 'Andere, bv. Magnesium' : lang() === 'en' ? 'Other, e.g. Magnesium' : 'Autre, p. ex. Magnésium')}" aria-label="${esc(t('prevention'))}"><button class="btn dashed" data-a="addPrev">${t('add')}</button></div>
    </div>`;
  } else if (st === 2) {
    body = `<div class="stack s14">
      <h1>${t('qPain')}</h1><div class="sub">${t('qPainSub')}</div>
      <div class="chips">${PAIN_OPTS.concat(s.extraPain).map((n) => chip(n, s.pain.includes(n), 'pickPain')).join('')}</div>
      <div class="field"><input class="input" data-in="customPain" value="${esc(ui.customPain)}" placeholder="${esc(lang() === 'nl' ? 'Andere, bv. Ibuprofen 600 mg' : lang() === 'en' ? 'Other, e.g. Ibuprofen 600 mg' : 'Autre, p. ex. Ibuprofène 600 mg')}" aria-label="${esc(t('painkillers'))}"><button class="btn dashed" data-a="addPain">${t('add')}</button></div>
    </div>`;
  } else {
    body = `<div class="stack s14">
      <h1>${t('qMore')}</h1>
      <div class="label" style="color:var(--text)">${t('qFreq')}</div>
      <div class="chips">${FREQ_OPTS.map((n) => chip(n, s.freq === n, 'pickFreq')).join('')}</div>
      <div class="card tight row between"><div class="label">${t('avgSleep')}</div>${stepper(s.avgSleep, t('avgSleep'))}</div>
      <div class="card tight row between"><div><div class="label" style="color:var(--strong)">${t('cycle')}</div><div class="small">${t('cycleSub')}</div></div>${toggleBtn(s.cycle, 'toggleCycle', t('cycle'))}</div>
      <div class="card tight row between"><div><div class="label" style="color:var(--strong)">${t('remind')}</div><div class="small">${t('remindSub')}</div></div>${toggleBtn(s.remind, 'toggleRemind', t('remind'))}</div>
      <label class="label" for="other" style="color:var(--text)">${t('qOther')}</label>
      <textarea id="other" class="input" data-in="other" placeholder="${esc(t('qOtherPh'))}">${esc(s.other)}</textarea>
    </div>`;
  }
  const nav = st > 0 ? `<div class="row" style="margin-top:8px"><button class="btn ghost" style="flex:1" data-a="obBack">${t('back')}</button><button class="btn" style="flex:2" data-a="obForward">${st >= 3 ? t('finish') : t('next')}</button></div>` : '';
  return `<div class="stack">${dots}${body}${nav}</div>`;
}

function viewHome() {
  const today = todayKey(); const e = data.days[today]; const mk = monthKey(today); const ms = monthStats(mk);
  const free = freeStreak();
  let big;
  if (!e) {
    big = `<button class="big" data-a="pressMigraine">${ICON.clock}<b>${t('iHave')}</b><span class="small">${t('onePress')}</span></button>
      <div class="small" style="text-align:center;max-width:280px">${t('noMig')}</div>`;
  } else {
    const when = e.start ? `${t('notedAt')} ${e.start}` : t('today');
    big = `<div class="big logged" role="status"><b>${t('migDay')}</b><span style="font-size:14px;color:#A99DB8">${esc(when)}</span>${e.end ? `<span style="font-size:13px;color:#A99DB8">${t('over')} ${esc(e.end)}</span>` : ''}</div>
      <button class="btn ghost small" data-a="openAttack" data-v="${today}">${t('addDetails')}</button>
      <button class="textlink" style="align-self:center" data-a="undoToday">${t('notMig')}</button>`;
  }
  const due = weekDue();
  const backup = backupDue() ? `<div class="card stack s10" style="border:1px solid #4E6B57">
      <div class="label" style="color:var(--strong)">${t('backupDue')}</div><div class="small">${t('backupDueSub')}</div>
      <div class="row"><button class="btn small" data-a="export">${t('backupNow')}</button><button class="btn ghost small" data-a="snoozeBackup">${t('notNow')}</button></div></div>` : '';
  return `<div class="stack">
    <div class="row between" style="align-items:flex-start">
      <div><div class="sub">Alibi · ${esc(dayLong(today))}</div><h1 style="margin-top:4px">${t('howAreYou')}</h1></div>
      ${langSwitch()}
    </div>
    <div class="card status">${ICON.leaf(28)}<div><div style="font-size:17px;font-weight:700;color:var(--strong)">${e ? t('takeEasy') : free + ' ' + (free === 1 ? t('dayFree') : t('daysFree'))}</div><div class="small">${e ? t('loggedSub') : t('alibiSub')}</div></div></div>
    ${toastHtml()}
    <div class="bigwrap">${big}</div>
    <div class="row" style="align-items:stretch">
      <div class="stat"><b style="color:var(--migSoft)">${ms.mig}</b><span class="small">${t('migDaysIn')} ${esc(monthName(mk))}</span></div>
      <div class="stat"><b style="color:var(--strong)">${ms.pill}</b><span class="small">${t('pillDaysIn')}</span></div>
    </div>
    ${backup}
    <button class="link ${due ? 'due' : ''}" data-a="go" data-v="week"><span><span style="display:block;font-size:16px;font-weight:700">${due ? t('weekDue') : t('weekQ')}</span><span class="small" style="display:block">${t('weekSub')}</span></span>${ICON.chev}</button>
  </div>`;
}

function viewAttack() {
  const d = ui.editDate; const today = todayKey(); const isToday = d === today;
  const e = data.days[d];
  if (!e) { ui.screen = 'home'; return viewHome(); }
  const s = data.settings;
  const head = isToday
    ? `<div class="sub">${t('attackMode')}</div><h1 style="margin-top:4px">${e.start ? `${t('NotedAt')} ${esc(e.start)}` : cap(t('migDay'))}</h1>`
    : `<div class="sub">${t('editMode')}</div><h1 style="margin-top:4px">${esc(cap(dayLong(d)))}</h1>`;
  const pills = pillNames().map((name) => {
    const mine = e.pills.filter((p) => p.name === name);
    const last = mine.length ? mine[mine.length - 1].time : '';
    const sub = mine.length ? `${mine.length}× ${last ? '· ' + t('last') + ' ' + esc(last) : ''}` : t('tapWhenTaken');
    return `<button class="pill ${mine.length ? 'on' : ''}" data-a="addPill" data-v="${esc(name)}"><span>${esc(L(name))}</span><small>${sub}</small></button>`;
  }).join('');
  const acts = s.acts.map((name) => {
    const on = e.acts.includes(name);
    if (ui.editActs) return `<button class="act del" data-a="removeAct" data-v="${esc(name)}" aria-label="${esc(L(name) + ' ' + t('remove'))}">${esc(L(name))}  ×</button>`;
    return `<button class="act ${on ? 'on' : ''}" data-a="toggleAct" data-v="${esc(name)}" aria-pressed="${on}">${esc(L(name))}</button>`;
  }).join('');
  const buttons = isToday
    ? `<button class="btn" style="min-height:60px;border-radius:30px;font-size:18px;display:flex;align-items:center;justify-content:center;gap:10px" data-a="send">${ICON.send}${t('send')}</button>
       <div class="row"><button class="btn ghost" style="flex:1;min-height:52px;font-size:15px" data-a="endAttack">${t('isOver')}</button><button class="btn ghost" style="flex:1;min-height:52px;font-size:15px" data-a="later">${t('later')}</button></div>`
    : `<button class="btn" data-a="saveEdit">${t('save')}</button>`;
  return `<div class="stack attackwrap">
    <div>${head}<div class="sub" style="margin-top:4px">${t('optional')}</div></div>
    <div><div class="label" style="margin-bottom:10px">${t('painQ')}</div>
      <div class="scale">${[1, 2, 3, 4, 5].map((n) => `<button class="${e.pain === n ? 'on' : ''}" data-a="setPain" data-v="${n}" aria-label="${t('pain')} ${n}/5" aria-pressed="${e.pain === n}">${n}</button>`).join('')}</div>
      <div class="row between small" style="margin-top:6px;color:#6F8A76"><span>${t('painLow')}</span><span>${t('painHigh')}</span></div></div>
    <div><div class="label" style="margin-bottom:10px">${t('pillTaken')}</div><div class="pills">${pills}</div>
      ${e.pills.length ? `<button class="textlink" data-a="undoPill">${t('undoPill')}</button>` : ''}</div>
    <div><div class="label" style="margin-bottom:10px">${isToday ? t('whatToday') : t('whatThatDay')}</div>
      <div class="chips">${acts}</div>
      <div class="row wrap" style="margin-top:10px"><button class="btn dashed" data-a="toggleNewAct">${t('ownOption')}</button><button class="btn dashed" data-a="toggleEditActs">${ui.editActs ? t('done') : t('removeOptions')}</button></div>
      ${ui.newActOpen ? `<div class="field" style="margin-top:10px"><input class="input" data-in="newAct" value="${esc(ui.newAct)}" placeholder="${esc(t('newActPh'))}" aria-label="${esc(t('newAct'))}"><button class="btn small" data-a="addAct">${t('add')}</button></div>` : ''}</div>
    <div class="card tight row between"><div><div class="label">${isToday ? t('sleepLast') : t('sleepBefore')}</div><div class="small" style="color:#6F8A76">${t('prefilled')}</div></div>${stepper(e.sleep == null ? s.avgSleep : e.sleep, t('sleep'))}</div>
    <div><label class="label" for="note" style="display:block;margin-bottom:8px">${t('note')}</label><textarea id="note" class="input" data-in="note" placeholder="${esc(t('notePh'))}" style="min-height:60px">${esc(e.note)}</textarea></div>
    <div class="stack s10">${buttons}</div>
  </div>`;
}

function viewCalendar() {
  const today = todayKey(); const mk = ui.calMonth; const start = data.settings.startDate || today;
  const first = parseKey(mk + '-01'); const offset = (first.getDay() + 6) % 7; const n = daysInMonth(mk);
  const heads = []; for (let i = 0; i < 7; i++) { const d = new Date(2024, 0, 1 + i); heads.push(new Intl.DateTimeFormat(loc(), { weekday: 'short' }).format(d).replace('.', '')); }
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<span class="day empty"></span>';
  for (let i = 1; i <= n; i++) {
    const k = mk + '-' + pad(i);
    let cls = 'day';
    if (k > today) cls += ' future';
    else if (data.days[k]) cls += ' mig';
    else if (k < start) cls += ' pre';
    if (k === today) cls += ' today';
    if (k === ui.sel) cls += ' sel';
    const status = k > today ? '' : data.days[k] ? t('lgMig') : k < start ? '' : t('lgFree');
    cells += `<button class="${cls}" data-a="selDay" data-v="${k}" aria-label="${esc(dayLong(k))}${status ? ', ' + status : ''}" ${k > today ? 'disabled' : ''}>${i}${data.missed[k] && k <= today ? '<i></i>' : ''}</button>`;
  }
  const sel = ui.sel; const e = data.days[sel]; const hasPrev = prevNames().length > 0;
  let panel = `<div style="font-size:17px;font-weight:800;color:var(--strong)">${esc(cap(dayLong(sel)))}</div>`;
  if (e) {
    panel += `<div style="font-size:15px;font-weight:700;color:var(--migSoft)">${t('migDay')}${e.start ? ' · ' + esc(e.start) : ''}${e.end ? '–' + esc(e.end) : ''}</div>
      <div class="sub" style="color:var(--soft)">${t('pain')}: ${e.pain ? e.pain + '/5' : '–'}</div>
      <div class="sub" style="color:var(--soft)">${t('painkillers')}: ${e.pills.length ? esc(e.pills.map((p) => L(p.name) + (p.time ? ' (' + p.time + ')' : '')).join(', ')) : t('none')}</div>
      <div class="sub" style="color:var(--soft)">${t('sleep')}: ${e.sleep != null ? fmtSleep(e.sleep) : '–'} · ${t('activities')}: ${e.acts.length ? esc(e.acts.map(L).join(', ')) : t('none')}</div>
      ${e.note ? `<div class="sub" style="color:var(--soft)">${t('note')}: ${esc(e.note)}</div>` : ''}`;
  } else {
    panel += `<div style="font-size:15px;font-weight:700;color:var(--sage2)">${sel < start ? t('beforeStart') : t('migFree') + ' · alibi'}</div>`;
  }
  if (hasPrev) panel += `<div class="sub" style="color:${data.missed[sel] ? '#E0C995' : 'var(--soft)'}">${t('prevention')} (${esc(prevNames().map(L).join(', '))}): ${data.missed[sel] ? t('missed') : t('taken')}</div>`;
  panel += `<div class="row wrap" style="margin-top:4px">
    <button class="btn ghost small" data-a="toggleSel">${e ? t('notMig') : t('markMig')}</button>
    ${e ? `<button class="btn small" data-a="openAttack" data-v="${sel}">${t('editDetails')}</button>` : ''}
    ${hasPrev ? `<button class="btn small warn ${data.missed[sel] ? 'on' : ''}" data-a="toggleMissed" data-v="${sel}">${data.missed[sel] ? t('takenAfterAll') : t('missedPill')}</button>` : ''}
  </div>`;
  const canNext = mk < monthKey(today);
  return `<div class="stack s14" style="gap:18px">
    <div class="calhead"><button class="navbtn" data-a="calPrev" aria-label="${t('prevMonth')}">‹</button><h1>${esc(cap(monthName(mk)))} ${mk.slice(0, 4)}</h1><button class="navbtn" data-a="calNext" aria-label="${t('nextMonth')}" ${canNext ? '' : 'disabled'}>›</button></div>
    ${toastHtml()}
    <div class="grid7">${heads.map((h) => `<span class="wh">${esc(h)}</span>`).join('')}</div>
    <div class="grid7">${cells}</div>
    <div class="legend"><span><i style="background:var(--mig)"></i>${t('lgMig')}</span><span><i style="background:#2A3A30"></i>${t('lgFree')}</span>${hasPrev ? `<span><i style="background:var(--amber);width:8px;height:8px"></i>${t('lgMissed')}</span>` : ''}</div>
    <div class="card stack s8">${panel}</div>
    <div class="small">${t('tapDay')}</div>
  </div>`;
}

function viewInsights() {
  const today = todayKey(); const cur = monthKey(today);
  const months = []; for (let i = 5; i >= 0; i--) months.push(addMonths(cur, -i));
  const stats = months.map(monthStats);
  const inRange = Object.keys(data.days).filter((k) => monthKey(k) >= months[0]);
  const head = `<div><h1>${t('insights')}</h1><div class="small" style="margin-top:2px">${t('insightsSub')}</div></div>`;
  if (!inRange.length) return `<div class="stack s14">${head}<div class="card sub">${t('noData')}</div></div>`;
  const H = 110;
  const migMax = Math.max(4, ...stats.map((x) => x.mig));
  const migBars = stats.map((x, i) => `<div class="col"><b style="color:var(--migSoft)">${x.mig}</b><div style="height:${Math.round(x.mig / migMax * H)}px;background:${i === 5 ? '#C3B5D6' : '#8E7DA6'}"></div><span>${esc(monthName(months[i], 'short').replace('.', ''))}</span></div>`).join('');
  const pMax = Math.max(12, ...stats.map((x) => x.pill));
  const pillBars = stats.map((x, i) => `<div class="col"><b style="color:var(--strong)">${x.pill}</b><div style="height:${Math.round(x.pill / pMax * H)}px;background:#5E7F69"></div><span>${esc(monthName(months[i], 'short').replace('.', ''))}</span></div>`).join('');
  const limitBottom = 20 + Math.round(10 / pMax * H);
  const painLine = stats.map((x, i) => x.avgPain ? `${esc(monthName(months[i], 'short').replace('.', ''))} ${x.avgPain.toFixed(1).replace('.', lang() === 'en' ? '.' : ',')}` : null).filter(Boolean).join(' · ');
  // slaap
  const sl = inRange.map((k) => data.days[k].sleep).filter((v) => typeof v === 'number');
  const avgS = sl.length ? sl.reduce((a, b) => a + b, 0) / sl.length : null;
  const usual = data.settings.avgSleep;
  const sleepCard = avgS != null ? `<div class="card stack s10"><div style="font-size:16px;font-weight:800;color:var(--strong)">${t('sleepMig')}</div>
    <div class="small">${t('sleepBeforeMig')} · ${fmtSleep(Math.round(avgS * 10) / 10)}</div><div style="height:14px;border-radius:7px;background:var(--mig);width:${Math.min(100, avgS / 10 * 100)}%"></div>
    <div class="small">${t('yourUsual')} · ${fmtSleep(usual)}</div><div style="height:14px;border-radius:7px;background:#5E7F69;width:${Math.min(100, usual / 10 * 100)}%"></div></div>` : '';
  // activiteiten
  const cnt = {}; inRange.forEach((k) => data.days[k].acts.forEach((a) => { cnt[a] = (cnt[a] || 0) + 1; }));
  const actRows = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 6).map((a) => { const p = Math.round(cnt[a] / inRange.length * 100); return `<div class="hbar"><span class="n">${esc(L(a))}</span><div class="t"><div style="width:${p}%"></div></div><span class="p">${p}%</span></div>`; }).join('');
  // pijnstillers
  const pc = {}; inRange.forEach((k) => data.days[k].pills.forEach((p) => { pc[p.name] = (pc[p.name] || 0) + 1; }));
  const pRows = Object.keys(pc).sort((a, b) => pc[b] - pc[a]).slice(0, 5).map((n) => `<div class="row between small" style="color:var(--text)"><span>${esc(L(n))}</span><span>${pc[n]} ${t('times')}</span></div>`).join('');
  const missedMonth = Object.keys(data.missed).filter((k) => data.missed[k] && monthKey(k) === cur).length;
  return `<div class="stack s14" style="gap:18px">${head}
    <div class="card"><div style="font-size:16px;font-weight:800;color:var(--strong);margin-bottom:12px">${t('migPerMonth')}</div><div class="bars">${migBars}</div>
      ${painLine ? `<div class="small" style="margin-top:12px">${t('avgPain')}: ${painLine}</div>` : ''}</div>
    <div class="card"><div style="font-size:16px;font-weight:800;color:var(--strong)">${t('painDays')}</div><div class="small" style="margin-bottom:12px">${t('dashed')}</div>
      <div class="bars"><div class="limit" style="bottom:${limitBottom}px"></div>${pillBars}</div></div>
    ${pRows ? `<div class="card stack s8"><div style="font-size:16px;font-weight:800;color:var(--strong)">${t('pillsUsed')}</div>${pRows}</div>` : ''}
    ${sleepCard}
    <div class="card stack s10"><div style="font-size:16px;font-weight:800;color:var(--strong)">${t('actsMig')}</div>${actRows || `<div class="small">${t('noActs')}</div>`}</div>
    ${prevNames().length ? `<div class="card row between"><span class="label">${t('missedThisMonth')}</span><b style="font-size:22px;color:#E0C995">${missedMonth}</b></div>` : ''}
  </div>`;
}

function viewSettings() {
  const s = data.settings; const today = todayKey(); const pn = prevNames();
  const lb = s.lastBackup ? new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(s.lastBackup)) : t('never');
  const install = !standalone() ? `<div class="card stack s10"><div class="caps">${t('installTitle').toUpperCase()}</div>
    ${installEvt ? `<button class="btn small" data-a="install">${t('installBtn')}</button>` : ''}
    <div class="sub">${isIOS() ? t('installIos') : t('installAndroid')}</div></div>` : '';
  return `<div class="stack" style="gap:18px">
    <div class="row between wrap"><h1>${t('settings')}</h1>${langSwitch()}</div>
    ${toastHtml()}
    ${saveError ? '<div class="toast" style="background:#3a2a20;color:#E0C995">Opslaan mislukt: geheugen vol of privémodus.</div>' : ''}
    <div class="sub">${t('prevOnce')}</div>
    <div class="card stack s10"><div class="caps">${t('PREV')}</div>
      <div class="row between"><div><div style="font-size:16px;font-weight:700;color:var(--strong)">${pn.length ? esc(pn.map(L).join(', ')) : t('noPrev')}</div></div>
      ${pn.length ? `<button class="btn small warn ${data.missed[today] ? 'on' : ''}" data-a="toggleMissed" data-v="${today}">${data.missed[today] ? t('missedNoted') : t('missedToday')}</button>` : ''}</div></div>
    <div class="card stack s10"><div class="caps">${t('MYPAIN')}</div>
      <div style="font-size:15px;color:var(--strong)">${esc(pillNames().map(L).join(' · '))}</div>
      ${s.other ? `<div class="caps" style="margin-top:6px">${t('OTHER')}</div><div class="sub" style="color:var(--soft);white-space:pre-wrap">${esc(s.other)}</div>` : ''}
      <button class="btn dashed" style="align-self:flex-start" data-a="restart">${t('restart')}</button></div>
    <div class="card row between"><div><div style="font-size:16px;font-weight:700;color:var(--strong)">${t('weekCheck')}</div><div class="small">${t('weekCheckSub')}</div></div>${toggleBtn(s.remind, 'toggleRemind', t('weekCheck'))}</div>
    <div class="card stack s10"><div class="caps">${t('DATA')}</div>
      <div class="sub">${t('dataInfo')}</div>
      <div class="small">${t('lastBackup')}: ${esc(lb)}</div>
      <div class="row wrap"><button class="btn small" data-a="export">${t('exportBtn')}</button><button class="btn ghost small" data-a="import">${t('importBtn')}</button></div>
      <button class="btn ghost small" style="align-self:flex-start" data-a="exportCsv">${t('exportCsv')}</button>
      <button class="btn danger small" style="align-self:flex-start" data-a="wipe">${t('wipe')}</button></div>
    ${install}
    <div class="small" style="text-align:center">Alibi · ${t('version')} ${APP_VERSION} · ${t('slogan')}</div>
  </div>`;
}

function viewWeek() {
  const today = todayKey(); const rows = [];
  for (let i = 6; i >= 0; i--) {
    const k = addDays(today, -i); const m = !!data.days[k];
    rows.push(`<button class="weekrow" data-a="weekToggle" data-v="${k}" aria-pressed="${m}"><span>${esc(cap(fmtDate(k, { weekday: 'short', day: 'numeric', month: 'short' })))}</span><span class="tag ${m ? 'mig' : ''}">${m ? t('migraine') : t('migFree')}</span></button>`);
  }
  return `<div class="stack s14"><div><h1>${t('weekQ')}</h1><div class="sub" style="margin-top:4px">${t('weekTap')}</div></div>
    <div class="stack s8">${rows.join('')}</div>
    <button class="btn" data-a="confirmWeek">${t('confirm')}</button></div>`;
}

/* ---------- render ---------- */
const app = document.getElementById('app');
function render() {
  const sc = ui.screen;
  const showNav = sc !== 'ob' && sc !== 'attack';
  let main;
  if (sc === 'ob') main = viewOnboarding();
  else if (sc === 'attack') main = viewAttack();
  else if (sc === 'cal') main = viewCalendar();
  else if (sc === 'insights') main = viewInsights();
  else if (sc === 'settings') main = viewSettings();
  else if (sc === 'week') main = viewWeek();
  else main = viewHome();
  document.body.classList.toggle('attack', ui.screen === 'attack');
  document.documentElement.lang = lang();
  const tab = (name, icon, label, match) => `<button data-a="go" data-v="${name}" class="${match.includes(ui.screen) ? 'on' : ''}" ${match.includes(ui.screen) ? 'aria-current="page"' : ''}>${icon}${label}</button>`;
  app.innerHTML = `<main class="main ${showNav ? '' : 'nonav'}">${main}</main>` + (showNav ? `<nav class="tabs" aria-label="Menu">${tab('home', ICON.today, t('navToday'), ['home', 'week'])}${tab('cal', ICON.cal, t('navCal'), ['cal'])}${tab('insights', ICON.chart, t('navInsights'), ['insights'])}${tab('settings', ICON.gear, t('navSettings'), ['settings'])}</nav>` : '');
}
function go(screen) {
  if (ui.screen !== screen) window.scrollTo(0, 0);
  ui.screen = screen; ui.editActs = false; ui.newActOpen = false;
  if (screen === 'cal') { ui.calMonth = monthKey(ui.sel || todayKey()); }
}

/* ---------- acties ---------- */
function toggleIn(arr, v) { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); }
function curEntry() { return data.days[ui.editDate]; }

const A = {
  lang: (v) => { data.settings.lang = v; save(); },
  go: (v) => go(v),
  obNext: () => { ui.obStep = 1; },
  obBack: () => { ui.obStep = Math.max(0, ui.obStep - 1); },
  obForward: () => {
    if (ui.obStep < 3) { ui.obStep++; window.scrollTo(0, 0); return; }
    const s = data.settings;
    if (s.cycle && !s.acts.includes('Menstruatie')) s.acts.push('Menstruatie');
    s.onboarded = true; if (!s.startDate) s.startDate = todayKey();
    save(); go('home'); toast(t('readyToast'));
  },
  pickPrev: (v) => {
    const p = data.settings.prev;
    if (v === NONE) { data.settings.prev = p.includes(NONE) ? [] : [NONE]; }
    else { const i = p.indexOf(NONE); if (i >= 0) p.splice(i, 1); toggleIn(p, v); }
    save();
  },
  pickPain: (v) => { toggleIn(data.settings.pain, v); save(); },
  pickFreq: (v) => { data.settings.freq = data.settings.freq === v ? '' : v; save(); },
  addPrev: () => { const n = ui.customPrev.trim(); if (!n) return; const s = data.settings; if (!PREV_OPTS.includes(n) && !s.extraPrev.includes(n)) s.extraPrev.push(n); s.prev = s.prev.filter((x) => x !== NONE); if (!s.prev.includes(n)) s.prev.push(n); ui.customPrev = ''; save(); },
  addPain: () => { const n = ui.customPain.trim(); if (!n) return; const s = data.settings; if (!PAIN_OPTS.includes(n) && !s.extraPain.includes(n)) s.extraPain.push(n); if (!s.pain.includes(n)) s.pain.push(n); ui.customPain = ''; save(); },
  toggleCycle: () => { data.settings.cycle = !data.settings.cycle; save(); },
  toggleRemind: () => { data.settings.remind = !data.settings.remind; save(); },
  sleepDown: () => setSleep(-0.5),
  sleepUp: () => setSleep(0.5),

  pressMigraine: () => {
    const k = todayKey();
    if (!data.days[k]) data.days[k] = newEntry(true);
    save(); ui.editDate = k; ui.sel = k; ui.toast = ''; go('attack');
  },
  openAttack: (v) => { if (!data.days[v]) { data.days[v] = newEntry(v === todayKey()); save(); } ui.editDate = v; go('attack'); },
  undoToday: () => {
    const k = todayKey(); const e = data.days[k];
    if (e && (e.pills.length || e.pain || e.note) && !confirm(t('notMig') + '?')) return;
    delete data.days[k]; save();
  },
  setPain: (v) => { const e = curEntry(); const n = Number(v); e.pain = e.pain === n ? null : n; save(); },
  addPill: (v) => { const e = curEntry(); e.pills.push({ name: v, time: ui.editDate === todayKey() ? nowTime() : '' }); save(); },
  undoPill: () => { const e = curEntry(); e.pills.pop(); save(); },
  toggleAct: (v) => { const e = curEntry(); toggleIn(e.acts, v); save(); },
  removeAct: (v) => { const s = data.settings; s.acts = s.acts.filter((x) => x !== v); save(); },
  toggleNewAct: () => { ui.newActOpen = !ui.newActOpen; ui.editActs = false; },
  toggleEditActs: () => { ui.editActs = !ui.editActs; ui.newActOpen = false; },
  addAct: () => {
    const n = ui.newAct.trim(); if (!n) return;
    const s = data.settings; if (!s.acts.includes(n)) s.acts.push(n);
    const e = curEntry(); if (e && !e.acts.includes(n)) e.acts.push(n);
    ui.newAct = ''; ui.newActOpen = false; save();
  },
  send: () => { go('home'); toast(t('sentToast')); },
  endAttack: () => { const e = curEntry(); if (e) { e.end = nowTime(); save(); } go('home'); toast(t('overToast')); },
  later: () => { go('home'); toast(t('laterToast')); },
  saveEdit: () => { ui.sel = ui.editDate; go('cal'); toast(t('savedToast')); },

  selDay: (v) => { if (v <= todayKey()) ui.sel = v; },
  calPrev: () => { ui.calMonth = addMonths(ui.calMonth, -1); },
  calNext: () => { const n = addMonths(ui.calMonth, 1); if (n <= monthKey(todayKey())) ui.calMonth = n; },
  toggleSel: () => {
    const k = ui.sel; const e = data.days[k];
    if (e) { if ((e.pills.length || e.pain || e.note) && !confirm(t('notMig') + '?')) return; delete data.days[k]; }
    else data.days[k] = newEntry(false);
    save();
  },
  toggleMissed: (v) => { if (data.missed[v]) delete data.missed[v]; else data.missed[v] = true; save(); },

  weekToggle: (v) => { if (data.days[v]) { const e = data.days[v]; if ((e.pills.length || e.pain || e.note) && !confirm(t('notMig') + '?')) return; delete data.days[v]; } else data.days[v] = newEntry(false); save(); },
  confirmWeek: () => { data.settings.weekConfirmed = todayKey(); save(); go('home'); toast(t('weekOk')); },

  restart: () => { ui.obStep = 0; go('ob'); },
  export: () => exportBackup(),
  exportCsv: () => exportCsv(),
  import: () => document.getElementById('file').click(),
  snoozeBackup: () => { data.settings.backupSnooze = todayKey(); save(); },
  wipe: () => { if (!confirm(t('wipeConfirm'))) return; const l = lang(); data = freshData(); data.settings.lang = l; save(); ui.obStep = 0; go('ob'); },
  install: async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* */ } installEvt = null; render(); }
};
function setSleep(delta) {
  if (ui.screen === 'attack') {
    const e = curEntry(); const base = e.sleep == null ? data.settings.avgSleep : e.sleep;
    e.sleep = Math.min(14, Math.max(0, base + delta));
  } else {
    data.settings.avgSleep = Math.min(14, Math.max(0, data.settings.avgSleep + delta));
  }
  save();
}

/* ---------- back-up ---------- */
async function shareOrDownload(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] }) && (isIOS() || /android/i.test(navigator.userAgent))) {
    try { await navigator.share({ files: [file], title: filename }); return true; }
    catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
async function exportBackup() {
  const payload = { app: 'alibi', version: APP_VERSION, exportedAt: new Date().toISOString(), data: data };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const ok = await shareOrDownload(blob, `alibi-backup-${todayKey()}.json`);
  if (ok) { data.settings.lastBackup = new Date().toISOString(); data.settings.backupSnooze = null; save(); toast(t('exportOk')); render(); }
}
async function exportCsv() {
  const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const head = ['datum', 'pijn (1-5)', 'start', 'einde', 'pijnstillers', 'slaap (u)', 'activiteiten', 'preventie vergeten', 'notitie'];
  const keys = Array.from(new Set(Object.keys(data.days).concat(Object.keys(data.missed).filter((k) => data.missed[k])))).sort();
  const rows = keys.map((k) => {
    const e = data.days[k];
    return [k, e ? (e.pain || '') : '', e ? e.start : '', e ? e.end : '', e ? e.pills.map((p) => p.name + (p.time ? ' ' + p.time : '')).join('; ') : '', e && e.sleep != null ? String(e.sleep).replace('.', ',') : '', e ? e.acts.join('; ') : '', data.missed[k] ? 'ja' : '', e ? e.note : ''].map(q).join(';');
  });
  const csv = '﻿' + head.map(q).join(';') + '\n' + rows.join('\n');
  await shareOrDownload(new Blob([csv], { type: 'text/csv' }), `alibi-overzicht-${todayKey()}.csv`);
}
document.getElementById('file').addEventListener('change', (ev) => {
  const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    let obj; try { obj = JSON.parse(r.result); } catch (e) { obj = null; }
    const d = obj && obj.app === 'alibi' ? obj.data : obj;
    if (!d || typeof d !== 'object' || !d.settings || !d.days) { toast(t('importBad')); render(); return; }
    if (!confirm(t('importConfirm'))) return;
    data = normalize(d); data.settings.onboarded = true; if (!data.settings.startDate) data.settings.startDate = Object.keys(data.days).concat([todayKey()]).sort()[0];
    data.settings.lastBackup = data.settings.lastBackup || new Date().toISOString();
    save(); go('home'); toast(t('importOk')); render();
  };
  r.readAsText(f);
});

/* ---------- events ---------- */
app.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const fn = A[el.dataset.a];
  if (!fn) return;
  const r = fn(el.dataset.v);
  if (!(r instanceof Promise)) render();
});
app.addEventListener('input', (ev) => {
  const k = ev.target.dataset && ev.target.dataset.in; if (!k) return;
  const v = ev.target.value;
  if (k === 'other') { data.settings.other = v; save(); }
  else if (k === 'note') { const e = curEntry(); if (e) { e.note = v; save(); } }
  else ui[k] = v;
});
app.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || !ev.target.dataset || !ev.target.dataset.in) return;
  const map = { customPrev: 'addPrev', customPain: 'addPain', newAct: 'addAct' };
  const a = map[ev.target.dataset.in]; if (a) { ev.preventDefault(); A[a](); render(); }
});
let lastDay = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = todayKey();
  if (now !== lastDay) { lastDay = now; if (ui.screen === 'home') ui.sel = now; render(); }
});
window.addEventListener('storage', (ev) => { if (ev.key === KEY) { data = load(); render(); } });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (ui.screen === 'settings') render(); });

/* ---------- start ---------- */
render();
if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(() => {}); }
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) { toast(t('updated')); render(); } hadController = true; });
}
