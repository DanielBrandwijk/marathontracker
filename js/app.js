import * as store from './store.js';
import * as sync from './sync.js';
import * as plan from './plan.js';
import * as charts from './charts.js';
import * as body from './body.js';
import * as bereikt from './bereikt.js';
import * as check from './check.js';
import * as rapport from './rapport.js';
import * as koppeling from './koppeling.js';
import * as schoenen from './schoenen.js';
import * as fitness from './fitness.js';
import * as terugblik from './terugblik.js';
import * as detail from './detail.js';
import * as routekaart from './routes.js';
import * as coach from './coach.js';
import * as workouts from './workouts.js';
import * as voeding from './voeding.js';
import * as aanpassen from './aanpassen.js';
import * as wedstrijd from './wedstrijd.js';
import * as doel from './doel.js';
import * as migraine from './migraine.js';
import * as loopanalyse from './loopanalyse.js';
import { zoekTests, zetTest } from './test.js';
import { maak as maakSamenvatting, lokaleOuder } from './samenvatting.js';
import * as kracht from './kracht.js';
import { dagVan } from './krachttraining.js';
import { prognose, trainingsZin } from './prognose.js';
import * as uitleg from './uitleg.js';
import * as groot from './groot.js';
import { delen } from './vergelijk.js';
import { keuzes, uitleg as loopUitleg, wijziging, metKm, minKm } from './voorbeelden.js';
import * as backup from './loopbackup.js';
import { parseGarmin, buildImport, TYPES, metTypes } from './garmin.js';
import {
  todayISO, addDays, fromISO, daysBetween, mondayOf, fmtDate, fmtDateLong, fmtNL, fmtDur, fmtPace, fmtKm,
  esc, uid, downloadFile, toCSV, parseNum, MAANDEN, vouw, openVakken
} from './util.js';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const OWNER_DEFAULT = 'Daniël Brandwijk';
const CAT = { run: 'Hardlopen', gym: 'Sportschool', other: 'Overig' };
const MARA = 42.195;

const ICON = {
  run: '<svg viewBox="0 0 24 24"><circle cx="14" cy="4.5" r="2"/><path d="M6 21l3.5-6 3 2.5V22M8 11l2-4 4 1 2 4 3 1M10 7l-3 4H4"/></svg>',
  gym: '<svg viewBox="0 0 24 24"><path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/></svg>',
  other: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>'
};

// ---------- basis ----------
const S = () => store.get('settings') || {};
const owner = () => S().owner || OWNER_DEFAULT;
const acts = () => store.all('act').sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
const goalSec = () => S().goalSec || 4 * 3600;

function ensureSeeds() {
  store.seed({ id: 'settings', kind: 'settings', owner: OWNER_DEFAULT, maxHr: 174, goalSec: 4 * 3600 });
  plan.defaultWeeks().forEach((w) => store.seed(w));
  plan.migrate();
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2800);
}

function weekRange(start) {
  const a = fromISO(start), b = fromISO(addDays(start, 6));
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MAANDEN[b.getMonth()]}`
    : `${a.getDate()} ${MAANDEN[a.getMonth()]} – ${b.getDate()} ${MAANDEN[b.getMonth()]}`;
}
const shortDate = (s) => { const d = fromISO(s); return d.getDate() + ' ' + MAANDEN[d.getMonth()]; };
const badge = (ev) => `<span class="badge b-${ev.code}">${ev.icon ? `<span aria-hidden="true">${ev.icon}</span>` : ''}${esc(ev.label)}</span>`;
/** over: er is te veel gelopen, dan is de balk oranje. */
function ratioCode(r, finished, over = false) { if (over) return 'warn'; if (!finished) return r >= 1 ? 'good' : 'now'; return r >= 0.9 ? 'good' : r >= 0.7 ? 'warn' : 'bad'; }
function meter(label, done, tgt, unit, code) {
  const pct = tgt > 0 ? Math.min(100, (done / tgt) * 100) : (done > 0 ? 100 : 0);
  return `<div class="meter"><div class="meter-top"><span>${label}</span><span class="meter-val"><strong>${typeof done === 'number' && unit === 'km' ? fmtKm(done) : done}</strong> / ${unit === 'km' ? fmtKm(tgt) : tgt} ${unit}</span></div>` +
    `<div class="track" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100" aria-label="${label}"><div class="fill fill-${code}" style="width:${pct}%"></div></div></div>`;
}

// ---------- onderblad ----------
let sheetOpen = false;
function openSheet(html, mount) {
  const sh = $('#sheet');
  sh.innerHTML = html;
  $('#sheetWrap').hidden = false;
  document.body.classList.add('noscroll');
  sheetOpen = true;
  history.pushState({ sheet: true }, '');
  if (mount) mount(sh);
  const h = sh.querySelector('h2');
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
function closeSheet(fromPop) {
  if (!sheetOpen) return;
  $('#sheetWrap').hidden = true;
  $('#sheet').innerHTML = '';
  document.body.classList.remove('noscroll');
  sheetOpen = false;
  if (!fromPop && history.state && history.state.sheet) history.back();
}
// Onthoud welke uitklapvakken open staan, ook als de pagina opnieuw wordt opgebouwd.
view.addEventListener('toggle', (e) => {
  const k = e.target.dataset && e.target.dataset.vouw;
  if (!k) return;
  if (e.target.open) { openVakken.add(k); openVakken.delete('dicht-' + k); } else { openVakken.delete(k); openVakken.add('dicht-' + k); }
}, true);
window.addEventListener('popstate', () => { if (sheetOpen) closeSheet(true); });
$('#sheetWrap').addEventListener('click', (e) => {
  if (e.target.id === 'sheetWrap' || e.target.closest('[data-close]')) closeSheet();
});

// ---------- router ----------
let current = '', getoond = null, vers = true; // vers: je komt net op deze pagina (geen verversing); getoond: het adres dat nu op het scherm staat
const NAAM = { '': 'Overzicht', trainingen: 'Trainingen', schema: 'Schema', voortgang: 'Voortgang', lichaam: 'Lichaam', meer: 'Meer', training: 'Training', routes: 'Routes', wedstrijd: 'Wedstrijdplan', kracht: 'Kracht', migraine: 'Migraine', loopanalyse: 'Loopanalyse', schoenen: 'Schoenen', groot: 'Groot overzicht' };
const naamVan = (hash) => hash.replace(/^#\/?/, '').split('/')[0];
const routes = { '': renderHome, groot: () => groot.render(view, () => current === 'groot'), trainingen: renderActs, schema: renderSchema, voortgang: renderProgress, lichaam: renderBody, training: (id) => { const v = location.hash; detail.render(view, decodeURIComponent(id || ''), () => location.hash === v); }, routes: () => { const v = location.hash; routekaart.render(view, plan.PLAN_START, () => location.hash === v && !!document.getElementById('rtKaart')); }, wedstrijd: (sub) => wedstrijd.render(view, sub), kracht: (sub) => kracht.render(view, sub), migraine: () => migraine.render(view), loopanalyse: () => loopanalyse.render(view, () => current === 'loopanalyse'), schoenen: () => { view.innerHTML = '<a class="link back" href="#/trainingen">← Trainingen</a><h1>Schoenen</h1>' + schoenen.cardHtml() + schoenen.lopenHtml(); }, bereikt: () => { location.replace('#/voortgang'); }, meer: renderMore };
function renderBody(sub) { body.render(view, sub); }
function route() {
  const [name, sub] = location.hash.replace(/^#\/?/, '').split('/');
  const nieuw = location.hash !== getoond;
  // Onthoud per pagina waar je vandaan kwam, dan brengt de knop terug je daar weer heen (op dezelfde plek).
  const terug = nieuw && !!history.state && !history.state.sheet; // deze pagina was al eerder open
  if (nieuw && !history.state) history.replaceState({ van: getoond }, '');
  getoond = location.hash; vers = nieuw;
  current = routes[name] ? name : '';
  document.body.dataset.pagina = current || 'overzicht'; // voor de indeling op een breed scherm
  (routes[current])(sub);
  terugKnop();
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const on = a.dataset.tab === ({ training: 'trainingen', routes: 'trainingen', kracht: 'trainingen', schoenen: 'trainingen', wedstrijd: 'schema', migraine: 'lichaam', loopanalyse: 'voortgang', groot: 'voortgang' }[current] || current);
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (terug && plek.has(getoond)) window.scrollTo(0, plek.get(getoond));
  else if (nieuw && !(sub && ['voortgang', 'lichaam', 'meer'].includes(current))) window.scrollTo(0, 0);
}
// Hoe ver was je op elke pagina naar beneden? Voor de knop terug.
const plek = new Map();
window.addEventListener('scroll', () => { if (location.hash === getoond) plek.set(getoond, window.scrollY); }, { passive: true });
/** "← Trainingen" wordt "← Loopanalyse" als je daarvandaan kwam. */
function terugKnop() {
  const van = history.state && history.state.van, b = view.querySelector('a.back');
  if (b && van != null && NAAM[naamVan(van)] && naamVan(van) !== current) b.textContent = '← ' + NAAM[naamVan(van)];
}
view.addEventListener('click', (e) => {
  const b = e.target.closest('a.back'), van = history.state && history.state.van;
  if (!b || van == null || !NAAM[naamVan(van)] || naamVan(van) === current) return;
  e.preventDefault(); history.back();
});
window.addEventListener('hashchange', route);
function safeRerender() {
  const ae = document.activeElement;
  if (sheetOpen || (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName))) return;
  const y = window.scrollY;
  route();
  window.scrollTo(0, y);
}

// ---------- Overzicht ----------
function countStrip(today, all) {
  const item = (race) => {
    const d = daysBetween(today, race.date);
    if (d > 0) return `<a href="#/wedstrijd/${race === plan.MARATHON ? 'marathon' : 'rotterdam'}"><b>${d}</b> dagen tot ${esc(race === plan.MARATHON ? 'de marathon' : 'Rotterdam')}</a>`;
    if (d === 0) return `<span><b>Vandaag:</b> ${esc(race.name)}. Succes!</span>`;
    const res = all.find((a) => a.date === race.date && a.category === 'run' && a.distanceKm >= 40);
    return `<span>${esc(race === plan.MARATHON ? 'Marathon' : 'Rotterdam')}: <b>${res ? fmtDur(res.durationSec) : '✓'}</b></span>`;
  };
  return `<div class="countstrip">${item(plan.MARATHON)}${item(plan.ROTTERDAM)}</div>`;
}

// Wat staat er vandaag op het programma?
function todayPlan(today, all) {
  if (fitness.active(today)) { const r = fitness.todayRow(today); return r ? { t: r.t, hr: r.hr } : null; }
  const w = plan.weeks().find((x) => today >= x.start && today <= plan.weekEnd(x));
  if (!w) return null;
  if (w.status === 'ziek') return { t: 'Uitzieken: vandaag geen training', hr: '' };
  const rows = plan.dayPlan(w, S(), plan.actsInWeek(all, w.start));
  const dow = fromISO(today).getDay();
  const race = rows.find((r) => r.race);
  if (race && plan.raceIn(w) && plan.raceIn(w).date === today) return { t: race.t, hr: race.hr, race: true };
  if (plan.eigenDagen(w)) {
    const r = rows.find((x) => x.d === plan.DAG[(dow + 6) % 7]) || rows.find((x) => x.d === 'Za/zo');
    if (r.d === 'Za/zo' && r.done && !all.some((a) => a.date === today && a.category === 'run')) return { t: 'Rust: je lange duurloop is al gedaan', hr: '' };
    return { ...r, t: (r.d === 'Za/zo' && dow === 6 ? 'Vandaag of morgen: ' : '') + r.t };
  }
  const byDay = { 1: 'Ma', 2: 'Di', 3: 'Wo', 4: 'Do', 5: 'Vr' };
  if (byDay[dow]) return rows.find((r) => r.d === byDay[dow]);
  const lang = rows.find((r) => r.lang);
  if (!lang) return { t: 'Rust', hr: '' };
  if (lang.done && !all.some((a) => a.date === today && a.category === 'run')) return { t: 'Rust: je lange duurloop is al gedaan', hr: '' };
  return { ...lang, t: (dow === 6 && lang.d === 'Za/zo' ? 'Vandaag of morgen: ' : dow === 6 && lang.d === 'Zo' ? 'Rust, morgen: ' : '') + lang.t };
}
function todayCardHtml(today, all) {
  const p = todayPlan(today, all), rood = (check.warning(today) || {}).level === 'bad';
  const doneToday = all.filter((a) => a.date === today);
  const week = fitness.active(today) ? null : plan.weeks().find((x) => today >= x.start && today <= plan.weekEnd(x));
  return `<section class="card today">
    <div class="today-head"><h2>Vandaag</h2><span class="muted">${esc(fmtDate(today))}</span></div>
    ${rood ? '<p class="today-plan">Vandaag geen training</p>' : p ? `<p class="today-plan${p.race ? ' week-race' : ''}">${esc(p.t)}</p>${p.hr ? `<p class="today-hr">${esc(p.hr)}</p>` : ''}` : '<p class="muted">Geen schema voor vandaag.</p>'}
    ${coach.cardHtml(p)}
    ${p && /sportschool|kracht/i.test(p.t) && !/geen kracht/i.test(p.t) && !rood ? `<p><a class="btn btn-secondary" href="#/kracht/${dagVan(p.t)}">Bekijk je krachttraining</a></p>` : ''}
    ${doneToday.length ? `<h3>Gedaan</h3>${actList(doneToday)}` : ''}
    ${check.dagHtml(today)}
    ${week ? `<p><button class="btn btn-secondary" type="button" data-act="dagen" data-id="${week.id}">Dagen omwisselen</button></p>` : ''}
  </section>`;
}

function weekCardHtml(w, all, today) {
  const weeks = plan.weeks();
  const idx = weeks.findIndex((x) => x.id === w.id) + 1;
  const list = plan.actsInWeek(all, w.start);
  const st = plan.stats(list);
  const ev = plan.evaluate(w, st, today);
  const t = plan.target(w);
  const fin = today > plan.weekEnd(w);
  const days = plan.dayPlan(w, S(), list);
  return `<section class="card">
    <div class="card-head"><div><h2>Deze week</h2><div class="muted">Week ${idx} van ${weeks.length}${w.fase ? ' · ' + esc(w.fase) : ''} · ${weekRange(w.start)}</div></div>${badge(ev)}</div>
    ${w.focus ? `<p class="focus">${esc(w.focus)}</p>` : ''}
    ${meter('Kilometers', st.km, t, 'km', ratioCode(t ? st.km / t : 1, fin, ev.over && ev.over.ratio > 1.15))}
    ${meter('Lange loop', st.longest, w.lang, 'km', ratioCode(w.lang ? st.longest / w.lang : 1, fin, ev.over && ev.over.lang > 0))}
    ${meter('Sportschool', st.gymDays, w.gym, 'keer', ratioCode(w.gym ? st.gymDays / w.gym : 1, fin))}
    ${check.easyLineHtml(list)}
    <details class="table"><summary>Hele week bekijken</summary>${daysHtml(days, w.id)}</details>
  </section>`;
}
function fitnessWeekHtml(today, all) {
  const f = fitness.settings();
  const start = mondayOf(today);
  const list = plan.actsInWeek(all, start);
  const st = plan.stats(list);
  return `<section class="card">
    <div class="card-head"><div><h2>Deze week</h2><div class="muted">Fitnessritme · ${weekRange(start)}</div></div></div>
    ${f.focus ? `<p class="focus">${esc(f.focus)}</p>` : ''}
    ${meter('Kilometers', st.km, f.kmWeek, 'km', ratioCode(f.kmWeek ? st.km / f.kmWeek : 1, false))}
    ${meter('Sportschool', st.gymDays, f.gymWeek, 'keer', ratioCode(f.gymWeek ? st.gymDays / f.gymWeek : 1, false))}
    ${check.easyLineHtml(list)}
    <details class="table"><summary>Hele week bekijken</summary>${daysHtml(fitness.dayRows(start, list))}</details>
  </section>`;
}
/** De dagen van een week. Met een week-id kun je op een loop tikken om hem te veranderen. */
function daysHtml(days, id) {
  return `<ul class="days">${days.map((r) => {
    const t = `${esc(r.t)}${r.hr ? `<small>${esc(r.hr)}</small>` : ''}`;
    return `<li><span class="d${r.done ? ' ok' : ''}">${r.d}</span>${id && r.slot ? `<button class="dagknop" type="button" data-act="training" data-id="${esc(id)}" data-slot="${r.slot}"><span>${t}</span><em>Wijzig</em></button>` : `<span${r.race ? ' class="week-race"' : ''}>${t}</span>`}</li>`;
  }).join('')}</ul>`;
}

/** Alleen een test of wedstrijd krijgt een oordeel. Een trainingsloop zegt te weinig. */
function predBadge(x, diff) {
  if (diff <= 0) return badge({ code: 'good', icon: '✓', label: fmtDur(-diff) + ' onder doel' });
  return x.voluit ? badge({ code: diff <= 600 ? 'warn' : 'bad', icon: '!', label: fmtDur(diff) + ' boven doel' }) : badge({ code: 'future', icon: '', label: 'Uit een training' });
}
function predCardHtml(all, today) {
  const p = prognose(all, today);
  if (!p.best) return `<section class="card"><h2>Prognose marathon</h2><p class="muted">Nog geen loop van 10 km of langer.</p></section>`;
  const g = goalSec();
  const show = p.recent || p.best;
  const diff = show.t - g;
  return `<a class="card cardlink" href="#/voortgang/voorspelling">
    <div class="card-head"><h2>Prognose marathon</h2>${predBadge(show, diff)}</div>
    <div class="pred-row"><div class="pred-big">${fmtDur(show.t)}</div><div class="pred-goal">Doel <strong>${fmtDur(g)}</strong><br><span class="muted">${p.recent ? 'beste van de laatste 6 weken' : 'beste ooit'}</span></div></div>
    ${show.voluit ? '' : `<p class="muted">${esc(trainingsZin(today))}</p>`}
  </a>`;
}

function renderHome() {
  const today = todayISO(), all = acts(), weeks = plan.weeks();
  const cur = weeks.find((w) => today >= w.start && today <= plan.weekEnd(w));
  let html = countStrip(today, all) + '<a class="btn btn-secondary alleen-breed" href="#/groot">Groot overzicht</a>';
  html += check.warningHtml();
  html += doel.cardHtml(today);
  html += aanpassen.cardHtml(today) || aanpassen.undoHtml();
  html += todayCardHtml(today, all);
  html += voeding.reminderHtml(today);
  html += wedstrijd.homeCardHtml(today);
  html += terugblik.cardHtml();
  if (fitness.active(today)) html += fitnessWeekHtml(today, all);
  else if (cur) html += weekCardHtml(cur, all, today);
  else if (weeks.length && today < weeks[0].start) html += `<section class="card"><h2>Schema begint ${esc(fmtDateLong(weeks[0].start))}</h2></section>`;
  html += predCardHtml(all, today);
  html += bereikt.homeCardHtml();
  html += `<section class="card"><div class="card-head"><h2>Laatste trainingen</h2><a class="link" href="#/trainingen">Alles →</a></div>${actList(all.slice(0, 3))}</section>`;
  view.innerHTML = html;
}

// ---------- Trainingen ----------
function actList(list) {
  if (!list.length) return '<p class="empty">Nog geen trainingen.</p>';
  const alle = acts(), paren = schoenen.shoes();
  // Losse stukken van één training krijgen "deel 1 van 3".
  const deel = (a) => { const d = a.category === 'run' ? delen(a, alle) : []; return d.length > 1 ? `deel ${d.findIndex((x) => x.id === a.id) + 1} van ${d.length}` : ''; };
  return `<ul class="acts">${list.map((a) => {
    const pace = a.distanceKm && a.durationSec ? fmtPace(a.durationSec / a.distanceKm) + '/km' : '';
    const num = a.distanceKm
      ? `<strong>${fmtKm(a.distanceKm, 2)} km</strong><small>${fmtDur(a.durationSec)}${pace ? ' · ' + pace : ''}</small>`
      : `<strong>${a.durationSec ? Math.round(a.durationSec / 60) + ' min' : '–'}</strong><small>${a.avgHr ? 'hartslag ' + Math.round(a.avgHr) : ''}</small>`;
    const sub = [fmtDate(a.date) + (a.time ? ' ' + a.time : ''), a.testKm ? 'test ' + (a.testKm > 21 ? 'halve marathon' : a.testKm + ' km') : '', a.indoor ? 'loopband' : '', deel(a), schoenen.naamVan(a, paren), a.category === 'run' && a.avgHr && check.hrOk(a) == null ? '♥ ' + Math.round(a.avgHr) : '']
      .filter(Boolean).join(' · ');
    return `<li><button class="act" data-act="edit-act" data-id="${esc(a.id)}">
      <span class="act-ico cat-${a.category}" aria-hidden="true">${ICON[a.category] || ICON.other}</span>
      <span class="act-main"><span class="act-title">${esc(a.type)}</span><span class="act-sub">${esc(sub)} ${check.hrChip(a)}</span></span>
      <span class="act-num">${num}</span></button></li>`;
  }).join('')}</ul>`;
}

let actFilter = 'all';
const WEKEN = 6; // zoveel weken staan er meteen; de rest komt met "Toon oudere trainingen"
let actWeken = WEKEN;
function renderActs() {
  const alles = acts(), all = alles.filter((a) => actFilter === 'all' || a.category === actFilter);
  const groups = new Map();
  for (const a of all) {
    const k = mondayOf(a.date);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(a);
  }
  const chip = (v, l) => `<button class="chip" data-act="filter" data-v="${v}" aria-pressed="${actFilter === v}">${l}</button>`;
  let html = `<h1>Trainingen</h1>
    <div class="chips" role="group" aria-label="Filter">${chip('all', 'Alles')}${chip('run', 'Hardlopen')}${chip('gym', 'Sportschool')}${alles.some((a) => a.category === 'other') ? chip('other', 'Overig') : ''}</div>
    <p class="snel"><a class="link" href="#/routes">Routes op de kaart</a><a class="link" href="#/kracht">Kracht</a><a class="link" href="#/schoenen">Schoenen</a></p>${schoenen.meldingHtml()}`;
  if (!groups.size) html += '<section class="card"><p class="empty">Nog geen trainingen.</p></section>';
  for (const [k, list] of [...groups].slice(0, actWeken)) {
    const st = plan.stats(list);
    const bits = [];
    if (st.km) bits.push(fmtKm(st.km) + ' km');
    if (st.gymDays) bits.push(st.gymDays + '× sportschool');
    html += `<section class="card"><div class="group-head"><h2>Week van ${shortDate(k)}</h2><span class="muted">${bits.join(' · ')}</span></div>${actList(list)}</section>`;
  }
  if (groups.size > actWeken) html += `<p class="meerweken"><button class="btn btn-secondary" type="button" data-act="meer-weken">Toon oudere weken (${groups.size - actWeken})</button></p>`;
  html += `<button class="btn btn-accent fab" data-act="add" aria-label="Training toevoegen">${ICON.plus}Toevoegen</button>`;
  view.innerHTML = html;
}

function openActForm(id) {
  const src = id ? store.get(id) : null;
  const a = src || { date: todayISO(), category: 'run', type: 'Rustige duurloop', distanceKm: null, durationSec: null, avgHr: null, note: '' };
  const d = a.durationSec || 0;
  const h = Math.floor(d / 3600), m = Math.floor((d % 3600) / 60), s = Math.round(d % 60);
  openSheet(`<h2>${src ? 'Training aanpassen' : 'Training toevoegen'}</h2>
  <form id="actForm" novalidate>
    <label class="field"><span>Datum</span><input type="date" name="date" value="${esc(a.date)}" required></label>
    <fieldset class="field"><legend>Soort</legend><div class="seg">${['run', 'gym', 'other'].map((c) =>
      `<label><input type="radio" name="category" value="${c}" ${a.category === c ? 'checked' : ''}><span>${CAT[c]}</span></label>`).join('')}</div></fieldset>
    <label class="field"><span>Type training</span><select name="type"></select></label>
    <label class="field f-dist"><span>Afstand (km)</span><input name="dist" inputmode="decimal" autocomplete="off" placeholder="bijv. 10,5" value="${a.distanceKm != null ? String(a.distanceKm).replace('.', ',') : ''}"></label>
    <fieldset class="field"><legend>Tijd</legend><div class="dur">
      <label><input name="h" inputmode="numeric" autocomplete="off" value="${d ? h : ''}" placeholder="0" aria-label="uren"><small>uur</small></label>
      <label><input name="m" inputmode="numeric" autocomplete="off" value="${d ? m : ''}" placeholder="0" aria-label="minuten"><small>min</small></label>
      <label><input name="s" inputmode="numeric" autocomplete="off" value="${d ? s : ''}" placeholder="0" aria-label="seconden"><small>sec</small></label></div></fieldset>
    <div class="calc muted" id="calc" aria-live="polite"></div>
    ${schoenen.selectHtml(a)}
    <label class="field"><span>Gemiddelde hartslag (optioneel)</span><input name="hr" inputmode="numeric" autocomplete="off" value="${a.avgHr != null ? Math.round(a.avgHr) : ''}" placeholder="bijv. 140"></label>
    <label class="field"><span>Notitie</span><textarea name="note" rows="3">${esc(a.note || '')}</textarea></label>
    ${a.source === 'garmin' ? '<p class="hint">Geïmporteerd uit Garmin. Je kunt alles aanpassen; bij een volgende import wordt deze training niet dubbel toegevoegd.</p>' : ''}
    <p class="form-error" id="formErr" hidden></p>
    <div class="sheet-actions">
      <button class="btn btn-primary btn-big" type="submit">Opslaan</button>
      ${src ? '<button class="btn btn-danger" type="button" id="delAct">Verwijderen</button>' : ''}
      <button class="btn btn-ghost" type="button" data-close>Annuleren</button>
    </div>
  </form>`, (sh) => {
    const f = $('#actForm', sh), E = f.elements;
    const fillTypes = () => {
      const cat = E.category.value;
      let list = TYPES[cat].slice();
      if (a.category === cat && a.type && !list.includes(a.type)) list.unshift(a.type);
      const cur = E.type.value;
      E.type.innerHTML = list.map((t) => `<option>${esc(t)}</option>`).join('');
      E.type.value = list.includes(cur) ? cur : (a.category === cat && list.includes(a.type) ? a.type : list[0]);
      $('.f-dist', sh).hidden = cat === 'gym';
      const fs = $('.f-shoe', sh); if (fs) fs.hidden = cat !== 'run';
      calc();
    };
    const dur = () => (parseNum(E.h.value) || 0) * 3600 + (parseNum(E.m.value) || 0) * 60 + (parseNum(E.s.value) || 0);
    const calc = () => {
      const km = parseNum(E.dist.value), t = dur();
      $('#calc', sh).textContent = E.category.value !== 'gym' && km > 0 && t > 0 ? `Tempo ${fmtPace(t / km)} per km` : '';
    };
    fillTypes();
    f.addEventListener('change', (e) => { if (e.target.name === 'category') fillTypes(); });
    f.addEventListener('input', calc);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = (msg) => { const p = $('#formErr', sh); p.textContent = msg; p.hidden = false; p.scrollIntoView({ block: 'center' }); };
      const cat = E.category.value;
      const km = cat === 'gym' ? null : parseNum(E.dist.value);
      const t = dur();
      const hr = parseNum(E.hr.value);
      if (!E.date.value) return err('Vul een datum in.');
      if (cat === 'run' && !(km > 0)) return err('Vul de afstand in.');
      if (!(t > 0)) return err('Vul de tijd in.');
      if (hr != null && (hr < 40 || hr > 230)) return err('De hartslag lijkt niet te kloppen.');
      store.put({
        ...(src || {}), id: src ? src.id : uid(), kind: 'act', date: E.date.value, time: src ? src.time || '' : '',
        category: cat, type: E.type.value, distanceKm: km, durationSec: Math.round(t), avgHr: hr,
        note: E.note.value.trim(), source: src ? src.source : 'handmatig',
        shoeId: E.shoeId && cat === 'run' ? E.shoeId.value || null : (src ? src.shoeId || null : null)
      });
      closeSheet(); toast('Opgeslagen'); route();
    });
    const del = $('#delAct', sh);
    if (del) del.addEventListener('click', () => {
      if (!confirm('Deze training verwijderen?')) return;
      store.remove(src.id); closeSheet(); toast('Verwijderd'); route();
    });
  });
}

// ---------- Garmin-import ----------
function openImport() {
  openSheet(`<h2>Importeren uit Garmin</h2>
    <ol class="steps">
      <li>Open <strong>connect.garmin.com</strong> in een browser (op de computer gaat dit het makkelijkst).</li>
      <li>Ga naar <strong>Activiteiten → Alle activiteiten</strong> en scrol naar beneden tot alles geladen is.</li>
      <li>Klik rechtsboven op <strong>Exporteer CSV</strong>.</li>
      <li>Kies hieronder dat bestand.</li>
    </ol>
    <label class="btn btn-primary btn-big filebtn">${ICON.upload}Kies CSV-bestand<input type="file" id="impFile" accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel"></label>
    <label class="check"><input type="checkbox" id="impOther"> Ook wandelen, fietsen en andere sporten importeren</label>
    <div id="impResult" aria-live="polite"></div>
    <div class="sheet-actions"><button class="btn btn-ghost" type="button" data-close>Sluiten</button></div>`, (sh) => {
    let parsed = null;
    const show = () => {
      const box = $('#impResult', sh);
      if (!parsed) { box.innerHTML = ''; return; }
      const r = buildImport(parsed, store.allRaw('act'), $('#impOther', sh).checked);
      const runs = r.add.filter((x) => x.category === 'run').length;
      const gyms = r.add.filter((x) => x.category === 'gym').length;
      const others = r.add.length - runs - gyms;
      box.innerHTML = `<div class="summary">
        <div><span>Nieuw</span><strong>${r.add.length}</strong></div>
        <div><span>· hardlopen / sportschool${others ? ' / overig' : ''}</span><span>${runs} / ${gyms}${others ? ' / ' + others : ''}</span></div>
        <div><span>Al aanwezig, overgeslagen</span><strong>${r.dups.length}</strong></div>
        <div><span>Wandelen, fietsen e.d. (niet gekozen)</span><strong>${r.skipped.length}</strong></div>
        ${r.bad ? `<div><span>Regels die niet te lezen waren</span><strong>${r.bad}</strong></div>` : ''}
      </div>
      ${r.add.length ? `<details class="table"><summary>Bekijk de nieuwe trainingen</summary><div class="tbl-wrap"><table><thead><tr><th>Datum</th><th>Type</th><th class="num">km</th><th class="num">Tijd</th></tr></thead><tbody>
        ${r.add.map((x) => `<tr><td>${fmtDate(x.date)} ${x.time}</td><td>${esc(x.type)}</td><td class="num">${x.distanceKm ? fmtKm(x.distanceKm, 2) : ''}</td><td class="num">${fmtDur(x.durationSec)}</td></tr>`).join('')}
        </tbody></table></div></details>
        <div class="sheet-actions"><button class="btn btn-accent btn-big" type="button" id="impGo">${r.add.length} training${r.add.length === 1 ? '' : 'en'} importeren</button></div>`
        : '<p class="hint">Er zijn geen nieuwe trainingen in dit bestand.</p>'}`;
      const go = $('#impGo', sh);
      if (go) go.addEventListener('click', () => {
        store.putMany(r.add.map((x) => ({
          id: uid(), kind: 'act', date: x.date, time: x.time, category: x.category, type: x.type,
          distanceKm: x.distanceKm, durationSec: x.durationSec, avgHr: x.avgHr, maxHr: x.maxHr, ascent: x.ascent,
          indoor: x.indoor, note: '', source: 'garmin', garminKey: x.garminKey, garminType: x.garminType
        })));
        closeSheet(); toast(`${r.add.length} trainingen geïmporteerd`); route();
      });
    };
    $('#impFile', sh).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try { parsed = parseGarmin(await file.text()); show(); }
      catch (err) { parsed = null; $('#impResult', sh).innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
    });
    $('#impOther', sh).addEventListener('change', show);
  });
}

// ---------- Schema ----------
const openWeeks = new Set();
function weekHtml(w, i, all, today) {
  const list = plan.actsInWeek(all, w.start), st = plan.stats(list), ev = plan.evaluate(w, st, today), t = plan.target(w);
  const fin = today > plan.weekEnd(w), race = plan.raceIn(w);
  const isOpen = openWeeks.has(w.id) || (ev.code === 'now' && !openWeeks.has('closed-' + w.id));
  const show = ev.code !== 'future' && ev.code !== 'pause';
  const gemist = aanpassen.testZin(w, all, today);
  return `<article class="card week st-${ev.code}" id="${w.id}">
      <button class="week-head" data-act="toggle-week" data-id="${w.id}" aria-expanded="${isOpen}">
        <span><strong>Week ${i + 1}</strong> <span class="muted">${w.fase ? esc(w.fase) + ' · ' : ''}${weekRange(w.start)}</span>${race ? `<span class="week-race">${esc(race.name)} · ${race.short}</span>` : ''}</span>${badge(ev)}
      </button>
      ${w.focus ? `<p class="focus">${esc(w.focus)}</p>` : ''}
      ${show
        ? meter('Kilometers', st.km, t, 'km', ratioCode(t ? st.km / t : 1, fin, ev.over && ev.over.ratio > 1.15)) +
          meter(race ? 'Wedstrijd' : 'Lange loop', st.longest, w.lang, 'km', ratioCode(w.lang ? st.longest / w.lang : 1, fin, ev.over && ev.over.lang > 0)) +
          meter('Sportschool', st.gymDays, w.gym, 'keer', ratioCode(w.gym ? st.gymDays / w.gym : 1, fin))
        : `<p class="muted">Gepland: ${fmtKm(t)} km · lange loop ${fmtKm(w.lang)} km · sportschool ${w.gym}×</p>`}
      ${gemist ? `<p class="note-warn">${esc(gemist)}</p>` : ''}
      <div class="week-detail" ${isOpen ? '' : 'hidden'}>
        ${fin ? `<p>${esc(terugblik.oordeel(w, st, t ? st.km / t : null))}</p>` : ''}
        ${check.easyLineHtml(list)}
        ${daysHtml(plan.dayPlan(w, S(), list), fin ? '' : w.id)}
        <h3>Trainingen deze week</h3>${actList(list)}
        ${st.gymMin ? `<p class="muted">Sportschool totaal: ${st.gymMin} minuten</p>` : ''}
        <div class="inline-btns">${fin ? '' : `<button class="btn btn-secondary" type="button" data-act="dagen" data-id="${w.id}">Dagen omwisselen</button>`}<button class="btn btn-secondary" data-act="edit-week" data-id="${w.id}">Week aanpassen</button></div>
      </div>
    </article>`;
}
function renderSchema() {
  const today = todayISO(), all = acts(), weeks = plan.weeks();
  const oud = weeks.filter((w) => plan.weekEnd(w) < today), rest = weeks.slice(oud.length);
  let html = `<h1>Schema</h1>
    <p class="lead">Tik op een week om de dagen te zien. Tik daarna op een training om een andere te kiezen.</p>`;
  html += aanpassen.cardHtml(today) || aanpassen.undoHtml();
  if (today <= plan.ROTTERDAM.date) html += '<p class="snel"><a class="link" href="#/wedstrijd">Wedstrijdplan</a><a class="link" href="#/meer/uitleg">Wat betekenen de kleuren?</a></p>';
  if (oud.length) html += vouw('oudeweken', 'Eerdere weken', `week 1 tot en met ${oud.length}`, [...oud].reverse().map((w) => weekHtml(w, weeks.indexOf(w), all, today)).join(''));
  html += rest.map((w) => weekHtml(w, weeks.indexOf(w), all, today)).join('');
  html += vouw('fitness', 'Na Rotterdam', 'fitnessritme', `<p class="muted">Vanaf maandag 12 april 2027 staat dit weekritme op Overzicht in plaats van het marathonschema.</p>${fitness.summaryHtml()}
    <button class="btn btn-secondary" type="button" data-act="fit-edit">Aanpassen</button>`);
  view.innerHTML = html;
}

function openWeekForm(id) {
  const w = store.get(id);
  if (!w) return;
  const weeks = plan.weeks();
  const i = weeks.findIndex((x) => x.id === id);
  const prev = weeks[i - 1];
  const def = plan.defaultFor(w.start);
  const num = (n, v, l) => `<label class="field"><span>${l}</span><input name="${n}" inputmode="decimal" autocomplete="off" value="${String(v ?? 0).replace('.', ',')}"></label>`;
  openSheet(`<h2>Week ${i + 1} aanpassen</h2>
    <p class="muted">${weekRange(w.start)}</p>
    <form id="weekForm" novalidate>
      <fieldset class="field"><legend>Status</legend><div class="seg" style="--n:4">${Object.entries(plan.STATUS).map(([k, l]) =>
        `<label><input type="radio" name="status" value="${k}" ${(w.status || 'normaal') === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
      <label class="field"><span>Sportschool (aantal keer)</span><input name="gym" inputmode="numeric" autocomplete="off" value="${w.gym ?? 0}"></label>
      <label class="field"><span>Notitie van de week</span><input type="text" name="focus" value="${esc(w.focus || '')}"></label>
      <p class="hint">Een andere training kiezen? Sluit dit scherm en tik in de week op die training.</p>
      <details class="table"><summary>Alle lopen zelf typen</summary>
      <div class="grid2">
        ${num('wo', w.wo, 'Tempo of test (km)')}${num('dov', w.dov, 'Rustige loop (km)')}
        ${num('lang', w.lang, plan.raceIn(w) ? 'Wedstrijd (km)' : 'Lange duurloop (km)')}
      </div>
      <label class="field"><span>Tempo of test: training</span><input type="text" name="woT" value="${esc(plan.toon(w.woT))}"></label>
      <label class="field"><span>Rustige loop: training</span><input type="text" name="vrT" value="${esc(plan.toon(w.vrT))}"></label>
      <label class="field"><span>Lange duurloop: training</span><input type="text" name="langT" value="${esc(plan.toon(w.langT))}"></label>
      </details>
      <p class="muted" id="wkTotal"></p>
      <div class="inline-btns">
        ${prev ? '<button class="btn btn-secondary" type="button" id="wkPrev">Neem vorige week over</button>' : ''}
        ${def ? '<button class="btn btn-secondary" type="button" id="wkDef">Terug naar voorstel</button>' : ''}
      </div>
      <p class="hint">Ziek geweest of een week gemist? Zet die week op <b>Ziek</b> of <b>Gemist</b>; hij telt dan niet mee in de beoordeling.
        De app stelt daarna voor hoe je rustig terugkomt. Dat gaat pas in als jij het goed vindt.</p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button><button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#weekForm', sh), E = f.elements;
    const total = () => { $('#wkTotal', sh).textContent = 'Totaal gepland: ' + fmtKm(['wo', 'dov', 'lang'].reduce((s, k) => s + (parseNum(E[k].value) || 0), 0)) + ' km'; };
    const fill = (src) => { ['wo', 'dov', 'lang'].forEach((k) => { E[k].value = String(src[k] ?? 0).replace('.', ','); }); ['woT', 'vrT', 'langT'].forEach((k) => { E[k].value = plan.toon(src[k]); }); E.gym.value = src.gym; E.focus.value = src.focus || ''; total(); };
    total();
    f.addEventListener('input', total);
    const bp = $('#wkPrev', sh); if (bp) bp.addEventListener('click', () => fill(prev));
    const bd = $('#wkDef', sh); if (bd) bd.addEventListener('click', () => fill(def));
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = (k) => Math.max(0, parseNum(E[k].value) || 0), T = (k) => plan.bewaarTekst(E[k].value.trim());
      metTypes(() => store.put({ ...w, status: E.status.value, ma: 0, woT: T('woT'), vrT: T('vrT'), langT: T('langT'), wo: v('wo'), dov: v('dov'), lang: v('lang'), gym: Math.round(v('gym')), focus: E.focus.value.trim() }));
      closeSheet(); toast('Week opgeslagen'); route();
    });
  });
}

/** Een andere training kiezen voor één loop: voorbeeld, kilometers en dag. */
function openTraining(id, slot) {
  const w = store.get(id);
  if (!w || (slot === 'lang' && plan.raceIn(w))) return;
  const k = keuzes(w, slot), los = slot === 'lang' && plan.langDag(w) === '';
  const lijst = [], rij = (x, label) => { lijst.push(x); return `<label class="keus"><input type="radio" name="tr" value="${lijst.length - 1}"${x === k.nu ? ' checked' : ''}><span><b>${esc(plan.toon(x.t))}</b><small>${[x.km ? fmtKm(x.km) + ' km' : '', label].filter(Boolean).join(' · ')}</small></span></label>`; };
  const RUST = { t: 'Rust', km: 0 };
  let d = plan.dagen(w), km = k.nu.km, tekst = k.nu.t;
  openSheet(`<h2>Training kiezen</h2><p class="muted">Week van ${esc(weekRange(w.start))}</p>
    <form id="trForm" novalidate>
      <div class="keuzes">${k.voorstel.map((x) => rij(x, x.label)).join('')}${k.nu.km ? rij(RUST, 'Deze loop overslaan') : ''}</div>
      <details class="table"><summary>Meer voorbeelden</summary>${k.groepen.map(([n, l]) => `<h3>${n}</h3><div class="keuzes">${l.map((x) => rij(x, '')).join('')}</div>`).join('')}</details>
      <details class="table" id="trEigen"><summary>Eigen tekst</summary><label class="field"><span>Training</span><input type="text" name="eigen" autocomplete="off"></label></details>
      <div id="trLoop">
        <div class="field"><span id="trKmL">Kilometers</span><div class="stap"><button class="btn btn-secondary" type="button" data-stap="-1" aria-label="1 kilometer minder">−</button><input name="km" inputmode="decimal" autocomplete="off" aria-labelledby="trKmL"><button class="btn btn-secondary" type="button" data-stap="1" aria-label="1 kilometer meer">+</button></div></div>
        <label class="field"><span>Dag</span><select name="dag">${DAGNAAM.map((n, i) => `<option value="${i}">${los && i === 6 ? 'Zaterdag of zondag' : `${n} ${fmtDate(addDays(w.start, i), { weekday: false })}`}</option>`).join('')}</select></label>
      </div>
      <p class="hint" id="trUitleg" role="status"></p>
      <p class="form-error" id="trFout" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button><button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#trForm', sh), E = f.elements, NAAM = { wo: 'Je tempotraining', vr: 'Je rustige loop', lang: 'Je lange loop' };
    const toon = (metVeld = true) => {
      const rust = /^rust\b/i.test(tekst), was = plan.dagen(w), ander = plan.LOPEN.find((x) => x !== slot && d[x] !== was[x]);
      $('#trLoop', sh).hidden = rust;
      if (metVeld) E.km.value = String(km).replace('.', ',');
      E.dag.value = String(d[slot]);
      $('#trUitleg', sh).textContent = [loopUitleg(tekst, rust ? 0 : km), !rust && ander ? `${NAAM[ander]} gaat naar ${DAGNAAM[d[ander]].toLowerCase()}.` : ''].filter(Boolean).join(' ');
      $('#trFout', sh).hidden = true;
    };
    const zetKm = (v, metVeld) => { km = v; tekst = metKm(tekst, km); toon(metVeld); };
    E.eigen.value = plan.toon(k.nu.t); toon();
    f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-stap]');
      if (!b) return;
      const op = b.dataset.stap === '1', min = minKm(tekst);
      zetKm(op ? Math.floor(km) + 1 : Math.min(km, Math.max(min, Math.ceil(km) - 1)));
      if (!op && km <= min) $('#trUitleg', sh).textContent += ' Korter past deze training niet.';
    });
    f.addEventListener('input', (e) => {
      if (e.target.name === 'km') zetKm(parseNum(E.km.value) || 0, false);
      if (e.target.name === 'eigen') {
        tekst = E.eigen.value; if (!km) km = keuzes(w, slot).groepen[0][1][0].km;
        f.querySelectorAll('[name=tr]:checked').forEach((x) => { x.checked = false; }); toon();
      }
    });
    f.addEventListener('change', (e) => {
      if (e.target.name === 'tr') { const x = lijst[Number(e.target.value)]; tekst = x.t; km = x.km; E.eigen.value = plan.toon(tekst); toon(); }
      if (e.target.name === 'dag') { d = plan.verplaats(plan.dagen(w), slot, Number(E.dag.value)); toon(); }
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const rust = /^rust\b/i.test(tekst);
      if (!rust && !(km > 0 && km <= 60)) { const p = $('#trFout', sh); p.textContent = 'Vul de kilometers in, tussen 1 en 60.'; p.hidden = false; return; }
      metTypes(() => store.put({ ...store.get(id), ...wijziging(slot, tekst, km), ...(rust ? {} : { dagen: plan.dagenTekst(w, d) }) }));
      closeSheet(); toast('Training opgeslagen'); route();
    });
  });
}

const DAGNAAM = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];
/** Zelf kiezen op welke dag je elke training doet. Kies je een dag waarop al een loop staat, dan ruilen ze. */
function openDagen(id) {
  const w = store.get(id);
  if (!w) return;
  const race = plan.raceIn(w), soort = plan.krachtSoort(w), slots = plan.runSlots(w).filter((s) => s.km && !(race && s.slot === 'lang'));
  const items = slots.map((s) => [s.slot, `${s.text || 'Loop'} · ${fmtKm(s.km)} km`]);
  if (soort !== 'geen' && soort !== 'herstel') items.push(['ma', 'Sportschool: bovenlichaam'], ['do', 'Sportschool: full body']);
  let d = plan.dagen(w);
  openSheet(`<h2>Dagen omwisselen</h2><p class="muted">${weekRange(w.start)}. Kies per training de dag. Staat er op die dag al een loop, dan ruilen ze.</p>
    <form id="dagForm" novalidate>
      ${items.map(([k, t]) => `<label class="field"><span>${esc(t)}</span><select name="${k}">${DAGNAAM.map((n, i) => `<option value="${i}">${n} ${fmtDate(addDays(w.start, i), { weekday: false })}</option>`).join('')}</select></label>`).join('')}
      <p class="note-warn" id="dagLet" role="status" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button><button class="btn btn-secondary" type="button" id="dagVast">Terug naar mijn vaste dagen</button><button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#dagForm', sh), E = f.elements;
    const toon = () => {
      for (const [k] of items) E[k].value = String(d[k]);
      const zwaar = slots.filter((s) => s.slot === 'lang' || plan.isTempo(s.text)).map((s) => d[s.slot]).sort();
      const p = $('#dagLet', sh), naast = zwaar.some((x, i) => i && x - zwaar[i - 1] === 1);
      p.hidden = !naast; p.textContent = naast ? 'Je tempotraining en je lange loop vallen op twee dagen na elkaar. Het mag, maar een dag ertussen is beter voor je herstel.' : '';
    };
    toon();
    f.addEventListener('change', (e) => { d = plan.verplaats(d, e.target.name, Number(e.target.value)); toon(); });
    $('#dagVast', sh).addEventListener('click', () => { d = plan.basisDagen(w); toon(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      metTypes(() => store.put({ ...store.get(id), dagen: plan.dagenTekst(w, d) }));
      closeSheet(); toast('Dagen opgeslagen'); route();
    });
  });
}
view.addEventListener('change', (e) => { if (e.target.name === 'testdag') { aanpassen.kiesDag(e.target.value); route(); }
  if (e.target.name === 'wastest') {
    zetTest(e.target.dataset.id, Number(e.target.value)); toast('Opgeslagen'); route();
    zoekTests().then((n) => { if (n) safeRerender(); }).catch(() => {});
  }
});

// ---------- Voortgang ----------
// Grafieken beginnen eind augustus; weken vóór het schema hebben geen planning.
const HISTORY_START = '2026-08-24';
function weekSeries(all, today) {
  const planned = plan.weeks();
  const first = planned.length ? planned[0].start : plan.PLAN_START;
  const hist = [];
  for (let d = HISTORY_START; d < first; d = addDays(d, 7)) hist.push({ id: 'hist-' + d, start: d, lang: 0, gym: 0, history: true });
  let n = 0;
  return hist.concat(planned).map((w, i) => {
    const list = plan.actsInWeek(all, w.start);
    const st = plan.stats(list);
    const easy = list.filter((a) => a.category === 'run' && a.distanceKm && a.durationSec && check.isEasyRun(a));
    const eKm = easy.reduce((s, a) => s + a.distanceKm, 0), eSec = easy.reduce((s, a) => s + a.durationSec, 0);
    const name = w.history ? 'Voor het schema' : 'Week ' + (++n);
    return { w, i, name, st, past: w.start <= today, current: today >= w.start && today <= plan.weekEnd(w), pace: eKm ? eSec / eKm : null };
  });
}
const planLine = (x, v) => (x.w.history ? '' : `\nGepland: ${fmtKm(v)} km`);

let resizeTimer = null;
function renderProgress(sub) {
  const today = todayISO(), all = acts();
  const runs = all.filter((a) => a.category === 'run' && a.distanceKm);
  const longest = runs.reduce((m, a) => (!m || a.distanceKm > m.distanceKm ? a : m), null);
  const series = weekSeries(all, today);
  const done = series.filter((x) => x.past && !x.current);
  const last4 = done.slice(-4);
  const avg4 = last4.length ? last4.reduce((t, x) => t + x.st.km, 0) / last4.length : null;
  const paceWeeks = series.filter((x) => x.past && x.pace).slice(-4);
  const pace4 = paceWeeks.length ? paceWeeks.reduce((t, x) => t + x.pace, 0) / paceWeeks.length : null;
  const bp = bereikt.parts();
  const pg = prognose(all, today), es = check.easyStats(runs.filter((a) => a.date > addDays(today, -28)));

  view.innerHTML = `<h1>Voortgang</h1>
    ${bp.hero}${bp.nudges}
    <section class="card" id="voorspelling">${predDetail(pg, today)}</section>
    <div class="tiles">
      <div class="tile"><div class="v">${longest ? fmtKm(longest.distanceKm, 1) + ' km' : '–'}</div><div class="l">Langste loop${longest ? ' · ' + fmtDate(longest.date, { year: true }) : ''}</div></div>
      <div class="tile"><div class="v">${avg4 != null ? fmtKm(avg4, 0) + ' km' : '–'}</div><div class="l">Gemiddeld per week (laatste ${last4.length || 4} weken)</div></div>
      <div class="tile"><div class="v">${pace4 ? fmtPace(pace4) : '–'}</div><div class="l">Tempo rustige lopen, per km (laatste 4 weken)</div></div>
      <div class="tile"><div class="v">${es.n ? `${es.ok} van ${es.n}` : '–'}</div><div class="l">Rustige lopen echt rustig (laatste 4 weken)</div></div>
    </div>
    ${groot.linkHtml()}${loopanalyse.linkHtml()}
    <section class="card"><h2>Kilometers per week</h2>
      <div class="chart-legend"><span><i class="sw sw-done"></i>Gedaan</span><span><i class="sw sw-plan"></i>Gepland</span></div>
      <div class="chart" id="chKm"></div>${tableKm(series)}</section>
    <section class="card"><h2>Langste loop per week</h2>
      <div class="chart-legend"><span><i class="sw sw-done"></i>Gedaan</span><span><i class="sw sw-plan"></i>Gepland</span></div>
      <div class="chart" id="chLr"></div></section>
    <section class="card"><h2>Tempo-ontwikkeling</h2>
      <p class="muted">Gemiddeld tempo van je rustige en lange lopen per week (zonder interval en wedstrijden). Hoger = sneller.</p>
      <div class="chart-legend"><span><i class="sw sw-done"></i>Tempo per km</span><span><i class="sw sw-goal"></i>Marathon-doeltempo</span></div>
      <div class="chart" id="chPace"></div></section>
    ${bp.thenNow}
    ${bp.next}
    ${bp.done}`;

  const draw = () => {
    const el = $('#chKm'); if (!el) return;
    const w = el.clientWidth;
    const lbl = (x) => shortDate(x.w.start);
    el.innerHTML = charts.bars({
      width: w, slot: 30, label: 'Kilometers per week', fmt: (v) => fmtKm(v, 0),
      items: series.map((x) => ({
        label: lbl(x), value: x.past ? x.st.km : 0, plan: plan.target(x.w), current: x.current,
        tip: `${x.name} · ${weekRange(x.w.start)}\nGedaan: ${x.past ? fmtKm(x.st.km) + ' km' : '–'}${planLine(x, plan.target(x.w))}`
      }))
    });
    $('#chLr').innerHTML = charts.bars({
      width: w, slot: 30, label: 'Langste loop per week', fmt: (v) => fmtKm(v, 0),
      items: series.map((x) => ({
        label: lbl(x), value: x.past ? x.st.longest : 0, plan: x.w.lang, current: x.current,
        tip: `${x.name} · ${weekRange(x.w.start)}\nLangste loop: ${x.past ? fmtKm(x.st.longest) + ' km' : '–'}${planLine(x, x.w.lang)}`
      }))
    });
    const pItems = series.filter((x) => x.past);
    $('#chPace').innerHTML = charts.paceLine({
      width: $('#chPace').clientWidth, slot: 30, label: 'Tempo per week', goal: goalSec() / MARA, fmtY: fmtPace,
      items: pItems.map((x) => ({
        label: lbl(x), value: x.pace, current: x.current,
        tip: `${x.name} · ${weekRange(x.w.start)}\nTempo: ${x.pace ? fmtPace(x.pace) + '/km' : 'geen rustige lopen'}`
      }))
    });
    const pc = $('#chPred');
    if (pc) pc.innerHTML = charts.line({
      width: pc.clientWidth, slot: 44, height: 200, label: 'Prognose per loop', goal: goalSec() / 60,
      fmtY: (v) => fmtDur(Math.round(v) * 60).replace(/:00$/, ''),
      items: pg.list.map((x) => ({
        label: shortDate(x.a.date), value: x.t / 60,
        tip: `${fmtDate(x.a.date, { year: true })} · ${fmtKm(x.km, 2)} km in ${fmtDur(x.sec)}\nPrognose: ${fmtDur(x.t)}`
      }))
    });
    // Begin bij de huidige week; naar links scrollen = verder terug.
    view.querySelectorAll('.chart-scroll').forEach((sc) => {
      const now = sc.querySelector('.ax-now');
      const x = now ? +now.getAttribute('x') : sc.scrollWidth;
      sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.75);
    });
  };
  draw();
  window.onresize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (current === 'voortgang') draw(); else if (current === 'lichaam' && body.render.onResize) body.render.onResize(); }, 150); };
  if (vers && sub === 'voorspelling') setTimeout(() => $('#voorspelling').scrollIntoView({ block: 'start' }), 0);
}

function tableKm(series) {
  return `<details class="table"><summary>Toon als tabel</summary><div class="tbl-wrap"><table>
    <thead><tr><th>Week</th><th class="num">Gedaan</th><th class="num">Gepland</th><th class="num">Langste</th><th class="num">Sportschool</th></tr></thead><tbody>
    ${series.map((x) => `<tr><td>${x.w.history ? '' : x.name.replace('Week ', '') + ' · '}${weekRange(x.w.start)}</td><td class="num">${x.past ? fmtKm(x.st.km) : ''}</td><td class="num">${x.w.history ? '–' : fmtKm(plan.target(x.w))}</td><td class="num">${x.past ? fmtKm(x.st.longest) : ''}</td><td class="num">${x.past ? x.st.gymDays + (x.w.history ? '' : '/' + x.w.gym) : ''}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}

function predDetail(pg, today) {
  const g = goalSec();
  let html = '<h2>Prognose marathon</h2>';
  if (!pg.best) return html + '<p>Nog geen loop van 10 km of langer.</p>';
  const line = (x, l) => `<div class="pred-line"><div><div class="muted">${l}</div><div class="pred-big">${fmtDur(x.t)}</div><div class="muted small">${fmtDate(x.a.date, { year: true })} · ${fmtKm(x.km, 2)} km in ${fmtDur(x.sec)}${x.a.test ? ' (test)' : ''}</div></div>${predBadge(x, x.t - g)}</div>`;
  html += line(pg.best, 'Beste prognose');
  if (pg.recent && pg.recent !== pg.best) html += line(pg.recent, 'Beste van de laatste 6 weken');
  else if (!pg.recent) html += '<p class="muted">De laatste 6 weken geen loop van 10 km of langer.</p>';
  if (!(pg.recent || pg.best).voluit) html += `<p>${esc(pg.recent && pg.recent !== pg.best ? trainingsZin(today).replace('Dit komt', 'De onderste tijd komt') : trainingsZin(today))}</p>`;
  html += `<p class="muted">Doel <b>${fmtDur(g)}</b> (${fmtPace(g / MARA)}/km). De stippellijn in de grafiek is je doel; elke punt is één loop van 10 km of langer.</p>
    <div class="chart" id="chPred"></div>
    <details class="table"><summary>Hoe werkt het?</summary><ul class="steps">
      <li>Elke loop van 10 km of langer wordt omgerekend naar 42,2 km met de formule van Riegel: tijd × (42,195 / afstand)<sup>1,06</sup>. Loopband telt mee. Bij een test telt alleen het snelle stuk, zonder in- en uitlopen.</li>
      <li>Rustige lopen geven een te langzame prognose, want je liep ze niet voluit. Alleen een test of wedstrijd krijgt daarom een oordeel.</li>
      <li>Zie het als richting. Warmte, wind en voeding op de dag zelf maken ook verschil.</li>
    </ul></details>`;
  return html;
}

// ---------- Weergave ----------
const THEMA_KEY = 'marathontracker.thema';
const thema = () => { try { return localStorage.getItem(THEMA_KEY) || 'auto'; } catch (e) { return 'auto'; } };
const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
function applyThema() {
  const t = thema();
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const dark = t === 'donker' || (t === 'auto' && darkMq.matches);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = dark ? '#161a1f' : '#7d2a19';
}
darkMq.addEventListener('change', applyThema);
applyThema();
function themaCardHtml() {
  const t = thema();
  const opt = (v, l, sub) => `<label><input type="radio" name="thema" value="${v}" ${t === v ? 'checked' : ''}><span>${l}<small>${sub}</small></span></label>`;
  return `<section class="card"><h2>Weergave</h2>
    <div class="seg seg-thema" role="radiogroup" aria-label="Kleurenschema">${opt('auto', 'Automatisch', 'zoals je telefoon')}${opt('licht', 'Licht', 'Atletiekbaan')}${opt('donker', 'Donker', 'Nachtloop')}</div></section>`;
}
view.addEventListener('change', (e) => {
  if (!e.target.dataset.schoen) return;
  schoenen.kies(e.target.dataset.schoen, e.target.value);
  if (current === 'schoenen') { e.target.blur(); safeRerender(); }
});
view.addEventListener('change', (e) => {
  if (e.target.name !== 'thema') return;
  try { localStorage.setItem(THEMA_KEY, e.target.value); } catch (er) { /* */ }
  applyThema();
});

// ---------- Meer ----------
let pendingEmail = '';
try { pendingEmail = localStorage.getItem('marathontracker.loginEmail') || ''; } catch (e) { /* */ }
let installEvt = null, terugTekst = '';
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (current === 'meer') safeRerender(); });

function syncSection() {
  if (!sync.configured()) {
    return `<p>Synchronisatie is nog niet ingesteld. Tot die tijd blijft alles op dit apparaat bewaard.</p>
      <p class="muted">Volg stap 2 van de handleiding (Supabase) om ook op je computer te kunnen kijken.</p>`;
  }
  if (!sync.loggedIn() && ('dashboard' in document.documentElement.dataset || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    return `<p>Log hier één keer in met een link uit je e-mail. <strong>Klik niet op die link, maar kopieer hem.</strong> Klik je erop, dan log je in je browser in en niet hier.</p>
      <form id="loginForm" novalidate><label class="field"><span>E-mailadres</span><input type="email" name="email" autocomplete="email" required value="${esc(pendingEmail)}"></label>
      <button class="btn ${pendingEmail ? 'btn-ghost' : 'btn-primary btn-big'}" type="submit">Stuur inloglink</button></form>
      ${pendingEmail ? `<p style="margin-top:16px">Open de nieuwste mail. Klik met de <strong>rechtermuisknop</strong> op <strong>Sign in</strong>, kies <strong>Link kopiëren</strong> en plak hem hieronder.</p>
      <form id="linkForm" novalidate><label class="field"><span>Gekopieerde link</span><input name="link" autocomplete="off" spellcheck="false" required></label>
      <button class="btn btn-primary btn-big" type="submit">Inloggen</button></form>` : ''}
      <p class="form-error" id="loginErr" hidden></p>`;
  }
  if (!sync.loggedIn()) {
    return `<p>Log één keer in op elk apparaat. Je krijgt een e-mail met een inloglink.</p>
      <form id="loginForm" novalidate><label class="field"><span>E-mailadres</span><input type="email" name="email" autocomplete="email" required value="${esc(pendingEmail)}"></label>
      <button class="btn btn-primary btn-big" type="submit">Stuur inloglink</button></form>
      ${pendingEmail ? `<p style="margin-top:16px"><strong>Kijk in je mail</strong> (${esc(pendingEmail)}). Open de mail <em>op dit apparaat</em> en tik op <strong>Sign in</strong>. De app opent dan en je bent ingelogd. Geen mail? Kijk ook bij ongewenste e-mail.</p>
      <details style="margin-top:8px"><summary>Staat er een code in de mail?</summary>
      <form id="codeForm" novalidate style="margin-top:12px"><label class="field"><span>Code uit de e-mail</span><input name="code" inputmode="numeric" autocomplete="one-time-code" required></label>
      <button class="btn btn-accent btn-big" type="submit">Inloggen</button></form></details>` : ''}
      <p class="form-error" id="loginErr" hidden></p>`;
  }
  const m = store.meta();
  const st = sync.status();
  const when = m.lastSync ? new Date(m.lastSync).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) : 'nog niet';
  return `<p>Ingelogd als <strong>${esc(sync.email())}</strong>.</p>
    <p class="muted">Laatst bijgewerkt: ${when}${store.dirtyCount() ? ` · ${store.dirtyCount()} wijziging(en) wachten` : ''}${st.code === 'error' ? ` · fout: ${esc(st.msg)}` : ''}</p>
    <div class="stack"><button class="btn btn-primary" data-act="sync-now">Nu synchroniseren</button>
    <button class="btn btn-ghost" data-act="logout">Uitloggen op dit apparaat</button></div>`;
}

function settingsHtml() {
  const s = S(), std = plan.standaardDagen();
  const keuze = (naam, legend, opties, nu) => `<fieldset class="field"><legend>${legend}</legend><div class="seg" style="--n:${opties.length}">${opties.map(([v, l]) => `<label><input type="radio" name="${naam}" value="${v}" ${nu === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`;
  return `<section class="card"><h2>Instellingen</h2>
      <form id="setForm" novalidate>
        <label class="field"><span>Doeltijd marathon (u:mm:ss)</span><input name="goal" inputmode="numeric" value="${fmtDur(goalSec())}"></label>
        <label class="field"><span>Rustig lopen is onder (hartslag, bpm)</span><input name="easyHr" inputmode="numeric" value="${plan.easyHr()}"></label>
        ${keuze('dovDag', 'Rustige loop meestal op', [['do', 'Donderdag'], ['vr', 'Vrijdag']], std.dov)}
        ${keuze('langDag', 'Lange duurloop meestal op', [['za', 'Zaterdag'], ['zo', 'Zondag'], ['', 'Wisselt']], std.lang)}
        <div class="grid2">
          <label class="field"><span>Maximale hartslag</span><input name="maxHr" inputmode="numeric" value="${s.maxHr || 174}"></label>
          <label class="field"><span>Naam op exports</span><input type="text" name="owner" value="${esc(owner())}"></label>
        </div>
        <p class="form-error" id="setErr" hidden></p>
        <button class="btn btn-primary btn-big" type="submit">Instellingen opslaan</button>
      </form></section>`;
}
function renderMore(sub) {
  const naar = vers && sub;
  if (naar) openVakken.add(sub);
  const st = sync.status(), kop = (t) => `<h2 class="groepkop">${t}</h2>`;
  view.innerHTML = `<h1>Meer</h1>
    ${installEvt ? `<section class="card"><h2>App installeren</h2><p>Zet de Marathontracker als app op je beginscherm.</p><button class="btn btn-accent btn-big" data-act="install">Installeren</button></section>` : ''}
    ${sync.loggedIn() ? '' : vouw('sync', 'Inloggen', '', syncSection(), true)}
    ${settingsHtml()}${themaCardHtml()}
    ${kop('Koppelingen')}
    ${sync.loggedIn() ? vouw('sync', 'Synchroniseren', st.code === 'error' ? 'er ging iets mis' : 'ingelogd', syncSection()) : ''}
    ${vouw('garmin', 'Trainingen uit Garmin', '', `<div id="linkCard"><p class="muted">Even kijken…</p></div>
      <h3>Met een bestand</h3><p>Alleen nodig als het automatisch ophalen niet werkt. Kies een CSV-export van Garmin Connect. Dubbele trainingen worden overgeslagen.</p>
      <button class="btn btn-secondary" data-act="import">${ICON.upload}Garmin-bestand kiezen</button>`)}
    ${vouw('horloge', 'Schema op je horloge', '', workouts.cardHtml())}
    ${vouw('agenda', 'Schema in je agenda', '', `<p>Download je trainingen vanaf vandaag als agendabestand. Elke training wordt een afspraak voor de hele dag, met wat je moet doen.</p>
      <button class="btn btn-secondary btn-big" data-act="export-ics">Agendabestand downloaden</button>
      <h3>Zo zet je het in Google Agenda</h3><ol class="steps">
        <li>Download het bestand op je computer.</li>
        <li>Ga naar <b>calendar.google.com</b> → tandwiel → <b>Instellingen</b> → <b>Importeren en exporteren</b>.</li>
        <li>Kies het bestand <b>marathonschema.ics</b> en klik op <b>Importeren</b>.</li>
      </ol><p class="muted">Schema aangepast? Importeer het opnieuw: bestaande afspraken worden dan bijgewerkt.</p>`)}
    ${kop('Bewaren')}
    ${vouw('backup', 'Back-up', '', `<p>Alles in één bestand: je trainingen, schema, metingen en de meetpunten van de Loopanalyse. Bewaar het bijvoorbeeld in OneDrive.</p>
      <div class="stack"><button class="btn btn-primary btn-big" data-act="export-json">Back-up downloaden</button>
        <label class="btn btn-secondary btn-big filebtn">Back-up terugzetten<input type="file" id="restoreFile"></label></div>
      <p class="muted">Terugzetten kan ook met een oudere back-up. Wat nieuwer is op dit toestel, blijft staan.</p><p role="status">${esc(terugTekst)}</p>`)}
    ${vouw('export', 'Overzicht en Excel', '', `<div class="stack">
        <button class="btn btn-secondary btn-big" data-act="export-report">Overzicht op A4 (HTML)</button>
        <button class="btn btn-secondary" data-act="export-acts">Trainingen voor Excel (CSV)</button>
        <button class="btn btn-secondary" data-act="export-plan">Schema voor Excel (CSV)</button></div>`)}
    ${kop('Hulp')}
    ${vouw('uitleg', 'Uitleg van kleuren en woorden', '', uitleg.html() + '<p><a class="link" href="https://github.com/danielbrandwijk/marathontracker/blob/main/HANDLEIDING.md" target="_blank" rel="noopener">Hele handleiding openen</a></p>')}
    ${vouw('terugzetten', 'Schema terugzetten', '', `<p>Zet deze week en alle weken daarna terug naar het oorspronkelijke schema. Eerdere weken en je trainingen blijven zoals ze zijn. Je kunt dit terugdraaien bij Schema.</p>
      <button class="btn btn-danger" data-act="reset-plan">Schema terugzetten</button>`)}`;
  if (naar) setTimeout(() => { const el = view.querySelector(`[data-vouw="${CSS.escape(sub)}"]`); if (el) el.scrollIntoView({ block: 'start' }); }, 0);

  koppeling.fillCard(() => renderMore(), toast);
  const lf = $('#loginForm');
  if (lf) lf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const em = lf.elements.email.value.trim();
    const errEl = $('#loginErr');
    if (!/^\S+@\S+\.\S+$/.test(em)) { errEl.textContent = 'Vul een geldig e-mailadres in.'; errEl.hidden = false; return; }
    const btn = lf.querySelector('button'); btn.disabled = true; btn.textContent = 'Bezig…';
    try {
      await sync.sendCode(em);
      pendingEmail = em;
      try { localStorage.setItem('marathontracker.loginEmail', em); } catch (x) { /* */ }
      toast('E-mail verstuurd'); renderMore();
    } catch (err) { errEl.textContent = 'Versturen lukte niet: ' + err.message; errEl.hidden = false; btn.disabled = false; btn.textContent = 'Stuur inloglink'; }
  });
  const kf = $('#linkForm');
  if (kf) kf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = kf.querySelector('button'); btn.disabled = true; btn.textContent = 'Bezig…';
    try { await sync.verifyLink(kf.elements.link.value); toast('Ingelogd'); renderMore(); }
    catch (err) { const el = $('#loginErr'); el.textContent = 'Inloggen lukte niet: ' + err.message; el.hidden = false; btn.disabled = false; btn.textContent = 'Inloggen'; }
  });
  const cf = $('#codeForm');
  if (cf) cf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = cf.querySelector('button'); btn.disabled = true; btn.textContent = 'Bezig…';
    try { await sync.verifyCode(pendingEmail, cf.elements.code.value); toast('Ingelogd'); renderMore(); }
    catch (err) { const el = $('#loginErr'); el.textContent = 'Inloggen lukte niet: ' + err.message; el.hidden = false; btn.disabled = false; btn.textContent = 'Inloggen'; }
  });

  $('#setForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const E = e.target.elements;
    const err = (m) => { const p = $('#setErr'); p.textContent = m; p.hidden = false; };
    const maxHr = parseNum(E.maxHr.value), easyHr = Math.round(parseNum(E.easyHr.value) || 0);
    const parts = E.goal.value.trim().split(':').map(Number);
    const gs = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts.length === 2 ? parts[0] * 3600 + parts[1] * 60 : NaN;
    if (!(maxHr > 120 && maxHr < 230)) return err('Controleer de maximale hartslag.');
    if (!(easyHr >= 110 && easyHr < 160)) return err('Kies voor rustig lopen een hartslag tussen 110 en 159.');
    if (!(gs > 7200 && gs < 8 * 3600)) return err('Schrijf de doeltijd als 4:00:00.');
    store.put({ ...S(), id: 'settings', kind: 'settings', owner: E.owner.value.trim() || OWNER_DEFAULT, maxHr, easyHr, dovDag: E.dovDag.value, langDag: E.langDag.value });
    if (gs !== goalSec()) doel.zet(gs);
    toast('Instellingen opgeslagen'); renderMore();
  });

  $('#restoreFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      terugTekst = await zetBackupTerug(await file.arrayBuffer());
      toast('Teruggezet'); renderMore();
    } catch (err) { alert('Terugzetten lukte niet: ' + err.message); }
    e.target.value = '';
  });
}

// ---------- exports ----------
const fileBase = () => `Marathonvoorbereiding ${owner()} ${todayISO()}`;
async function exportJSON() {
  const data = {
    titel: 'Marathonvoorbereiding', eigenaar: owner(), exportdatum: new Date().toISOString(), versie: 2,
    records: store.allRaw(), loopanalyse: await loopanalyse.voorBackup()
  };
  downloadFile(fileBase() + ' back-up.json.gz', await backup.inpakken(data), 'application/gzip');
}
/** Neemt de back-up van nu, de oude back-up (JSON) en de oude back-up van de Loopanalyse. */
async function zetBackupTerug(buf) {
  let j;
  try { j = await backup.uitpakken(buf); } catch (e) { j = null; }
  const los = backup.isLoopanalyse(j);
  if (!los && !(j && Array.isArray(j.records))) throw new Error('dit is geen back-up van de Marathontracker.');
  const zinnen = [];
  if (!los) { const n = store.mergeBackup(j.records); zinnen.push(n ? `${n} ${n === 1 ? 'onderdeel' : 'onderdelen'} teruggezet.` : 'Je trainingen en schema waren al bij.'); }
  if (los || j.loopanalyse) zinnen.push(await loopanalyse.zetTerug(los ? j : j.loopanalyse));
  return zinnen.join(' ');
}
const nl = (n, d = 2) => (n == null || n === '' ? '' : Number(n).toLocaleString('nl-NL', { maximumFractionDigits: d, useGrouping: false }));
function exportActs() {
  const rows = [
    ['Marathonvoorbereiding – trainingen'], ['Eigenaar', owner()], ['Exportdatum', fmtNL(todayISO())], [],
    ['Datum', 'Tijdstip', 'Categorie', 'Type', 'Afstand (km)', 'Duur', 'Tempo (min/km)', 'Gem. hartslag', 'Max. hartslag', 'Notitie', 'Bijzonderheden die dag', 'Bron']
  ];
  acts().slice().reverse().forEach((a) => rows.push([
    fmtNL(a.date), a.time || '', CAT[a.category], a.type, nl(a.distanceKm), fmtDur(a.durationSec),
    a.distanceKm && a.durationSec ? fmtPace(a.durationSec / a.distanceKm) : '', nl(a.avgHr, 0), nl(a.maxHr, 0),
    a.note || '', check.dagTekst(a.date), a.source === 'garmin' ? 'Garmin' : 'Handmatig'
  ]));
  downloadFile(fileBase() + ' trainingen.csv', toCSV(rows), 'text/csv;charset=utf-8');
}
function exportPlan() {
  const today = todayISO(), all = acts();
  const rows = [
    ['Marathonvoorbereiding – schema'], ['Eigenaar', owner()], ['Exportdatum', fmtNL(todayISO())], [],
    ['Week', 'Van', 'Tot', 'Status', 'Fase', 'Notitie', 'Woensdag', 'Wo (km)', 'Rustige loop', 'Rustig (km)', 'Lange duurloop', 'Lang (km)', 'Gepland totaal (km)',
      'Gedaan (km)', 'Langste loop gedaan (km)', 'Sportschool gepland', 'Sportschool gedaan', 'Beoordeling']
  ];
  plan.weeks().forEach((w, i) => {
    const st = plan.stats(plan.actsInWeek(all, w.start));
    const ev = plan.evaluate(w, st, today);
    const past = w.start <= today;
    rows.push([i + 1, fmtNL(w.start), fmtNL(plan.weekEnd(w)), plan.STATUS[w.status] || 'Normaal', w.fase || '', w.focus || '',
      plan.toon(w.woT), nl(w.wo), plan.toon(w.vrT), nl(w.dov), plan.toon(w.langT), nl(w.lang), nl(plan.target(w)),
      past ? nl(st.km) : '', past ? nl(st.longest) : '', w.gym, past ? st.gymDays : '', ev.label]);
  });
  downloadFile(fileBase() + ' schema.csv', toCSV(rows), 'text/csv;charset=utf-8');
}

// ---------- klikken ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act, id = t.dataset.id;
  switch (act) {
    case 'add': openActForm(); break;
    case 'edit-act': { const a = store.get(id); if (a && (a.category === 'run' || (a.extId && a.extId.startsWith('icu-')))) location.hash = '#/training/' + encodeURIComponent(id); else openActForm(id); break; }
    case 'edit-form': openActForm(id); break;
    case 'wo-push': t.disabled = true; workouts.push().then((r) => { toast(`${r.saved} trainingen in Intervals.icu gezet`); route(); }).catch((e) => { toast(e.message); t.disabled = false; }); break;
    case 'wo-unpush': if (!confirm('De geplande trainingen uit de kalender van Intervals.icu halen?')) break; t.disabled = true; workouts.unpush().then((r) => { toast(`${r.deleted} trainingen verwijderd`); route(); }).catch((e) => { toast(e.message); t.disabled = false; }); break;
    case 'fuel-edit': voeding.openForm(id); break;
    case 'race-edit': wedstrijd.openForm(id); break;
    case 'race-print': wedstrijd.download(id, owner()); break;
    case 'adj-yes': if (aanpassen.decide(true)) { toast('Schema aangepast'); route(); } break;
    case 'adj-no': if (aanpassen.decide(false)) { toast('Schema blijft zoals het was'); route(); } break;
    case 'adj-undo': if (aanpassen.undo()) { toast('Teruggedraaid'); route(); } break;
    case 'import': openImport(); break;
    case 'filter': actFilter = t.dataset.v; actWeken = WEKEN; renderActs(); break;
    case 'meer-weken': { const y = window.scrollY; actWeken += 10; renderActs(); window.scrollTo(0, y); break; }
    case 'edit-week': openWeekForm(id); break;
    case 'dagen': openDagen(id); break;
    case 'training': openTraining(id, t.dataset.slot); break;
    case 'body-new': body.openMeasureForm(); break;
    case 'body-edit': body.openMeasureForm(store.get(id)); break;
    case 'goal-new': body.openGoalForm(); break;
    case 'goal-edit': body.openGoalForm(id); break;
    case 'check-edit': check.openForm(t.dataset.date); break;
    case 'check-voorbij': check.voorbij(); toast('Opgeslagen'); route(); break;
    case 'check-nagekeken': if (confirm('Heeft een arts ernaar gekeken, en mag je weer trainen?')) { check.nagekeken(); toast('Opgeslagen'); route(); } break;
    case 'mig-new': { const d = t.closest('#checkForm'); migraine.openForm(null, d ? d.elements.date.value : ''); break; }
    case 'mig-edit': migraine.openForm(id); break;
    case 'doel-kies': doel.kies(Number(t.dataset.v)); toast('Doeltijd opgeslagen'); route(); break;
    case 'shoe-meer': schoenen.meer(); safeRerender(); break;
    case 'shoe-new': schoenen.openForm(); break;
    case 'shoe-edit': schoenen.openForm(id); break;
    case 'fit-edit': fitness.openForm(); break;
    case 'review-close': terugblik.dismiss(t.dataset.v); route(); break;
    case 'toggle-week': {
      const det = t.parentElement.querySelector('.week-detail');
      const open = det.hidden;
      det.hidden = !open;
      t.setAttribute('aria-expanded', String(open));
      if (open) { openWeeks.add(id); openWeeks.delete('closed-' + id); } else { openWeeks.delete(id); openWeeks.add('closed-' + id); }
      break;
    }
    case 'sync-now': await sync.sync(); renderMore(); break;
    case 'logout': if (confirm('Uitloggen op dit apparaat? Je gegevens blijven hier bewaard.')) { sync.logout(); renderMore(); } break;
    case 'export-json': t.disabled = true; exportJSON().catch(() => toast('Back-up maken is niet gelukt')).then(() => { t.disabled = false; }); break;
    case 'export-report': rapport.downloadReport(owner(), S(), fileBase()); break;
    case 'export-ics': rapport.downloadICS(owner()); break;
    case 'export-acts': exportActs(); break;
    case 'export-plan': exportPlan(); break;
    case 'reset-plan':
      if (confirm('Deze week en alle weken daarna terugzetten naar het oorspronkelijke schema?')) {
        const n = aanpassen.herstel(); toast(n ? `${n} ${n === 1 ? 'week' : 'weken'} teruggezet` : 'Je schema was al het oorspronkelijke');
      }
      break;
    case 'install':
      if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; renderMore(); }
      break;
  }
});
$('#syncBtn').addEventListener('click', () => { location.hash = '#/meer'; });

// ---------- tooltip grafieken ----------
const tip = $('#tip');
function showTip(el, x, y) {
  tip.textContent = el.getAttribute('data-tip');
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2));
  let top = y - r.height - 14;
  if (top < 8) top = y + 18;
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
}
const hideTip = () => { tip.hidden = true; };
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = e.target.closest && e.target.closest('[data-tip]');
  if (el) showTip(el, e.clientX, e.clientY); else hideTip();
});
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest && e.target.closest('[data-tip]');
  if (el) showTip(el, e.clientX, e.clientY); else hideTip();
});
window.addEventListener('scroll', hideTip, { passive: true });

// ---------- synchronisatie-knop ----------
function renderSyncBtn(st) {
  const b = $('#syncBtn');
  const n = store.dirtyCount();
  const map = {
    ok: ['ok', 'Bijgewerkt'], busy: ['busy', 'Bezig…'], offline: ['offline', n ? `Offline · ${n} wacht` : 'Offline'],
    login: ['login', 'Inloggen'], local: ['local', 'Op dit apparaat'], error: ['error', 'Sync-fout'], idle: ['local', '…']
  };
  const [cls, txt] = map[st.code] || map.idle;
  b.className = 'syncbtn s-' + cls;
  b.innerHTML = `<span class="dot" aria-hidden="true"></span>${txt}`;
  b.title = st.msg || '';
  b.setAttribute('aria-label', 'Synchronisatie: ' + txt);
}

// ---------- start ----------
body.init({ openSheet, closeSheet, toast, rerender: () => route() });
check.init({ openSheet, closeSheet, toast, rerender: () => route() });
schoenen.init({ openSheet, closeSheet, toast, rerender: () => route() });
fitness.init({ openSheet, closeSheet, toast, rerender: () => route() });
voeding.init({ openSheet, closeSheet, toast, rerender: () => route() });
migraine.init({ openSheet, closeSheet, toast, rerender: () => route() });
loopanalyse.init({ toast, rerender: () => route() });
wedstrijd.init({ openSheet, closeSheet, toast, rerender: () => route() });
ensureSeeds();
const red = sync.handleRedirect();
if (red && red.error) setTimeout(() => toast('Inloggen mislukt: ' + red.error), 300);
else if (red) setTimeout(() => toast('Ingelogd'), 300);
sync.onStatus((st) => { renderSyncBtn(st); if (current === 'meer' && st.code !== 'busy') safeRerender(); });

// Kalender van Intervals.icu (en je horloge) bijhouden als het schema verandert.
let woTimer = null;
function planSync() {
  clearTimeout(woTimer);
  woTimer = setTimeout(() => workouts.autoSync().then((n) => { if (n) toast('Schema op je horloge bijgewerkt'); }).catch(() => { /* volgende keer opnieuw */ }), 6000);
}
// In het Docentdashboard: geef een korte samenvatting door voor het overzicht daar.
const ouder = lokaleOuder();
let samenTimer = null;
function naarDashboard() {
  if (!ouder) return;
  clearTimeout(samenTimer);
  samenTimer = setTimeout(() => {
    const today = todayISO(), all = acts();
    const inhoud = sync.loggedIn() ? maakSamenvatting(today, all, (d) => todayPlan(d, all)) : { v: 1, inloggen: true };
    window.top.postMessage({ marathontracker: inhoud }, ouder);
  }, 800);
}
let syncTimer = null;
store.subscribe((source) => {
  renderSyncBtn(sync.status());
  naarDashboard();
  if (source !== 'sync') planSync();
  if (source === 'local') { clearTimeout(syncTimer); syncTimer = setTimeout(() => sync.sync(), 1500); }
  if (source === 'remote') { plan.migrate(); safeRerender(); }
});

route();
sync.sync();
naarDashboard();
// Nieuwe lopen en herstelcijfers ophalen: bij openen en elke keer dat je terugkeert naar de app.
let haalt = false;
async function ophalen() {
  if (haalt) return;
  haalt = true;
  try {
    await koppeling.onStart(toast);
    if (await coach.refresh().catch(() => false) && current === '') safeRerender();
    if (await zoekTests().catch(() => 0)) safeRerender();
    await loopanalyse.ophalen();
    if (ouder && sync.loggedIn() && await groot.haalConditie(groot.gegevens(todayISO(), acts()).van).catch(() => false)) naarDashboard();
  } finally { haalt = false; }
}
ophalen();
planSync();
window.addEventListener('online', () => sync.sync());
window.addEventListener('offline', () => sync.sync());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sync.sync(); safeRerender(); ophalen(); } });
setInterval(() => { if (document.visibilityState === 'visible') sync.sync(); }, 5 * 60 * 1000);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* offline-modus niet beschikbaar */ });
}
