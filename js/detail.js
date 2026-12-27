// Detailpagina van één training: grafieken, kilometers, zones en hartslagdrift (gegevens uit Intervals.icu).
import * as store from './store.js';
import * as sync from './sync.js';
import { fmtDate, fmtDur, fmtPace, fmtKm, esc } from './util.js';
import { EASY_HR, isEasyRun } from './check.js';
import * as vergelijk from './vergelijk.js';
import * as voeding from './voeding.js';
import * as routekaart from './routes.js';
import * as loopanalyse from './loopanalyse.js';

const cache = new Map();
const ZONES = [
  { max: EASY_HR, l: 'Rustig (onder 145)', c: 'var(--done)' },
  { max: 160, l: 'Gemiddeld (145–159)', c: 'var(--info)' },
  { max: 167, l: 'Drempel (160–166)', c: 'var(--warn)' },
  { max: 999, l: 'Hard (167 en hoger)', c: 'var(--bad)' }
];

export async function load(id) {
  if (cache.has(id)) return cache.get(id);
  const d = await sync.fn('intervals', { action: 'activity', id });
  cache.set(id, d);
  return d;
}

// ---- berekeningen ----
function valid(s) {
  const t = s.time, n = t ? t.length : 0;
  return n > 10 && s.distance && s.distance.length === n;
}
export function splits(s) {
  if (!valid(s)) return [];
  const { time, distance, hr } = s;
  const out = [];
  let i0 = 0, next = 1000;
  for (let i = 1; i < time.length; i++) {
    const last = i === time.length - 1;
    if (distance[i] >= next || last) {
      const dm = distance[i] - distance[i0], dt = time[i] - time[i0];
      if (dm > 200) {
        let hs = 0, hn = 0;
        if (hr) for (let j = i0; j <= i; j++) if (hr[j] > 40) { hs += hr[j]; hn++; }
        out.push({ km: out.length + 1, dist: dm, sec: dt, pace: dt / (dm / 1000), hr: hn ? hs / hn : null, part: dm < 990 });
      }
      i0 = i; next += 1000;
    }
  }
  return out;
}
export function zoneTimes(s) {
  if (!s.hr || !s.time) return null;
  const tot = ZONES.map(() => 0);
  for (let i = 1; i < s.time.length; i++) {
    const dt = Math.min(10, s.time[i] - s.time[i - 1]); const h = s.hr[i];
    if (!(h > 40) || !(dt > 0)) continue;
    tot[ZONES.findIndex((z) => h < z.max)] += dt;
  }
  const sum = tot.reduce((a, b) => a + b, 0);
  return sum ? tot.map((t, i) => ({ ...ZONES[i], sec: t, share: t / sum })) : null;
}
// Hartslagdrift: tempo per hartslag in de eerste helft tegenover de tweede helft (eerste 10 min telt niet mee).
export function decoupling(s) {
  if (!valid(s) || !s.hr) return null;
  const { time, distance, hr } = s;
  const end = time[time.length - 1];
  if (end < 45 * 60) return null;
  const start = Math.min(600, end * 0.15), mid = (start + end) / 2;
  const half = (a, b) => {
    let i = time.findIndex((t) => t >= a); let j = time.findIndex((t) => t >= b); if (j < 0) j = time.length - 1;
    let hs = 0, hn = 0; for (let k = i; k <= j; k++) if (hr[k] > 40) { hs += hr[k]; hn++; }
    const sp = (distance[j] - distance[i]) / (time[j] - time[i]);
    return hn && sp > 0 ? sp / (hs / hn) : null;
  };
  const a = half(start, mid), b = half(mid, end);
  return a && b ? ((a - b) / a) * 100 : null;
}

// ---- grafiek ----
function chart(s, key, { label, fmt, invert = false, band = null, color }) {
  const x = s.distance, y = s[key];
  if (!x || !y || y.length !== x.length) return '';
  const pts = [];
  const step = Math.max(1, Math.floor(x.length / 320));
  for (let i = 0; i < x.length; i += step) {
    let sum = 0, n = 0; for (let j = i; j < Math.min(x.length, i + step); j++) if (y[j] != null && y[j] > 0) { sum += y[j]; n++; }
    if (n) pts.push([x[i] / 1000, sum / n]);
  }
  if (pts.length < 5) return '';
  const vals = pts.map((p) => p[1]).sort((a, b) => a - b);
  let lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
  if (band) { lo = Math.min(lo, band); hi = Math.max(hi, band); }
  const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad;
  const W = 600, H = 220, L = 70, B = 34, T = 12;
  const maxX = pts[pts.length - 1][0] || 1;
  const px = (v) => L + (v / maxX) * (W - L - 6);
  const py = (v) => { const c = Math.max(lo, Math.min(hi, v)); const r = (c - lo) / (hi - lo); return T + (invert ? r : 1 - r) * (H - T - B); };
  const d = pts.map((p, i) => (i ? 'L' : 'M') + px(p[0]).toFixed(1) + ' ' + py(p[1]).toFixed(1)).join('');
  const ticks = [0, 0.5, 1].map((r) => lo + (hi - lo) * (invert ? 1 - r : r));
  const kmTicks = []; const kStep = maxX > 25 ? 10 : maxX > 10 ? 5 : 2;
  for (let k = 0; k <= maxX; k += kStep) kmTicks.push(k);
  return `<figure class="dchart"><figcaption>${label}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)} per kilometer">
      ${ticks.map((v) => `<line x1="${L}" x2="${W}" y1="${py(v)}" y2="${py(v)}" class="grid"/><text x="${L - 8}" y="${py(v) + 7}" text-anchor="end">${fmt(v)}</text>`).join('')}
      ${band ? `<line x1="${L}" x2="${W}" y1="${py(band)}" y2="${py(band)}" class="band"/>` : ''}
      ${kmTicks.map((k) => `<text x="${px(k)}" y="${H - 6}" text-anchor="middle">${k}</text>`).join('')}
      <path d="${d}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
    </svg></figure>`;
}

// ---- pagina ----
export function shellHtml(a) {
  return `<a class="link back" href="#/trainingen">← Trainingen</a>
    <h1>${esc(a.type)}${a.indoor ? ' (loopband)' : ''}</h1>
    <p class="muted">${esc(fmtDate(a.date, { year: true }))}${a.time ? ' · ' + esc(a.time) : ''}</p>
    <div class="tiles">
      ${a.distanceKm ? `<div class="tile"><div class="v">${fmtKm(a.distanceKm, 2)} km</div><div class="l">Afstand</div></div>` : ''}
      <div class="tile"><div class="v">${fmtDur(a.durationSec)}</div><div class="l">Tijd</div></div>
      ${a.distanceKm ? `<div class="tile"><div class="v">${fmtPace(a.durationSec / a.distanceKm)}</div><div class="l">Tempo per km</div></div>` : ''}
      ${a.avgHr ? `<div class="tile"><div class="v">${Math.round(a.avgHr)}</div><div class="l">Gem. hartslag</div></div>` : ''}
    </div>
    <div id="detailCmp">${a.extId && a.extId.startsWith('icu-') ? '' : vergelijk.cardHtml(a)}</div>
    ${voeding.detailHtml(a)}
    <div id="detailRoute"></div>
    <div id="detailMeting"></div>
    <div id="detailBody">${a.extId && a.extId.startsWith('icu-') ? '<section class="card"><p class="muted">Grafieken ophalen uit Intervals.icu…</p></section>' : ''}</div>
    <div class="stack"><button class="btn btn-secondary" data-act="edit-form" data-id="${esc(a.id)}">Gegevens aanpassen</button></div>`;
}

// Loopband: het horloge corrigeert na afloop de totale afstand, maar niet de meetpunten. Schaal ze mee.
export function calibrate(a, d) {
  const s = { ...(d.streams || {}) };
  const dist = s.distance, end = dist && dist.length ? dist[dist.length - 1] : 0;
  const target = (a.distanceKm || 0) * 1000;
  let f = 1;
  if (end > 500 && target > 500 && Math.abs(target / end - 1) > 0.02) f = target / end;
  if (f !== 1) {
    s.distance = dist.map((v) => (v == null ? v : v * f));
    if (s.speed) s.speed = s.speed.map((v) => (v == null ? v : v * f));
  }
  const intervals = (d.intervals || []).map((x) => ({ ...x, distance: x.distance != null ? x.distance * f : null }));
  return { s, intervals, f, raw: end };
}

export function bodyHtml(a, d) {
  const cal = calibrate(a, d);
  const s = cal.s;
  const sp = splits(s);
  const zt = zoneTimes(s);
  const dc = decoupling(s);
  let html = '';
  const isEasy = isEasyRun(a);
  if (dc != null) {
    const code = dc < 5 ? 'good' : dc < 8 ? 'warn' : 'bad';
    const txt = dc < 5 ? 'Je hartslag bleef stabiel bij hetzelfde tempo: je duurvermogen is goed.'
      : dc < 8 ? 'Je hartslag liep in de tweede helft wat op. Meer rustige kilometers maken dit kleiner; let ook op drinken.'
      : 'Je hartslag liep flink op in de tweede helft. Mogelijk te snel gestart, te warm of te weinig gedronken.';
    html += `<section class="card"><div class="card-head"><h2>Hartslagdrift</h2><span class="pill pill-${code}">${fmtKm(dc, 1)}%</span></div>
      <p>${txt}</p><p class="muted small">Vergelijkt tempo per hartslag in de eerste en tweede helft. Onder 5% is goed${isEasy ? '' : '; bij intervallen zegt dit minder'}.</p></section>`;
  }
  const hrC = chart(s, 'hr', { label: 'Hartslag (bpm)', fmt: (v) => Math.round(v), band: EASY_HR, color: 'var(--bad)' });
  const pc = s.speed ? { ...s, pace: s.speed.map((v) => (v > 0.8 ? 1000 / v : null)) } : s;
  const paceC = chart(pc, 'pace', { label: 'Tempo (min/km)', fmt: (v) => fmtPace(v), invert: true, color: 'var(--done)' });
  const altC = chart(s, 'alt', { label: 'Hoogte (m)', fmt: (v) => Math.round(v), color: 'var(--ink-3)' });
  if (hrC || paceC) html += `<section class="card"><h2>Verloop</h2>${hrC}${paceC}${a.indoor ? '' : altC}<p class="muted small">Horizontaal: kilometers. Stippellijn bij hartslag: 145 bpm.</p></section>`;
  if (zt) {
    html += `<section class="card"><h2>Tijd per hartslagzone</h2><div class="zbar">${zt.map((z) => `<i style="width:${(z.share * 100).toFixed(1)}%;background:${z.c}"></i>`).join('')}</div>
      <ul class="zlist">${zt.map((z) => `<li><span class="sw" style="background:${z.c}"></span>${z.l}<b>${fmtDur(Math.round(z.sec))} · ${Math.round(z.share * 100)}%</b></li>`).join('')}</ul></section>`;
  }
  // Alleen echte herhalingen (met rust ertussen), niet de automatische ronden per kilometer.
  const ivs = cal.intervals;
  const work = ivs.filter((x) => x.type === 'WORK' && x.time);
  if (work.length >= 2 && ivs.some((x) => x.type && x.type !== 'WORK')) {
    html += `<section class="card"><h2>Herhalingen</h2><div class="tbl-wrap"><table><thead><tr><th>#</th><th class="num">Afstand</th><th class="num">Tijd</th><th class="num">Tempo</th><th class="num">Hartslag</th></tr></thead><tbody>
      ${work.map((x, i) => `<tr><td>${i + 1}</td><td class="num">${x.distance ? fmtKm(x.distance / 1000, 2) : '–'}</td><td class="num">${fmtDur(Math.round(x.time))}</td><td class="num">${x.distance ? fmtPace(x.time / (x.distance / 1000)) : '–'}</td><td class="num">${x.hr ? Math.round(x.hr) : '–'}</td></tr>`).join('')}
      </tbody></table></div></section>`;
  }
  if (sp.length) {
    const best = Math.min(...sp.filter((x) => !x.part).map((x) => x.pace));
    html += `<section class="card"><h2>Per kilometer</h2><div class="tbl-wrap"><table><thead><tr><th>Km</th><th class="num">Tempo</th><th class="num">Hartslag</th></tr></thead><tbody>
      ${sp.map((x) => `<tr${x.pace === best ? ' class="best"' : ''}><td>${x.part ? fmtKm(x.dist / 1000, 2) : x.km}</td><td class="num">${fmtPace(x.pace)}</td><td class="num ${x.hr && x.hr >= EASY_HR && isEasy ? 'hi' : ''}">${x.hr ? Math.round(x.hr) : '–'}</td></tr>`).join('')}
      </tbody></table></div></section>`;
  }
  if (cal.f !== 1) html = `<p class="muted small">${a.indoor ? 'Loopband: ' : ''}afstand gecorrigeerd van ${fmtKm(cal.raw / 1000, 2)} naar ${fmtKm(a.distanceKm, 2)} km, zoals op je horloge. Tempo's per km zijn daarop aangepast.</p>` + html;
  if (!html) html = '<section class="card"><p class="muted">Intervals.icu heeft voor deze training geen meetgegevens per seconde.</p></section>';
  return html;
}

export async function render(view, id, rerenderOk) {
  const a = store.get(id);
  if (!a) { view.innerHTML = '<section class="card"><p>Deze training bestaat niet meer.</p><a class="link" href="#/trainingen">← Trainingen</a></section>'; return; }
  view.innerHTML = shellHtml(a);
  loopanalyse.bijTraining(view.querySelector('#detailMeting'), a, rerenderOk);
  if (!(a.extId && a.extId.startsWith('icu-'))) return;
  const icuId = a.extId.slice(4);
  routekaart.bijTraining(view.querySelector('#detailRoute'), a, rerenderOk);
  try {
    const d = await load(icuId);
    if (!rerenderOk()) return;
    const el = view.querySelector('#detailBody'); if (el) el.innerHTML = bodyHtml(a, d);
    const cmp = view.querySelector('#detailCmp'); if (cmp) cmp.innerHTML = vergelijk.cardHtml(a, calibrate(a, d).s);
  } catch (e) {
    if (!rerenderOk()) return;
    const cmp = view.querySelector('#detailCmp'); if (cmp) cmp.innerHTML = vergelijk.cardHtml(a);
    const el = view.querySelector('#detailBody');
    if (el) el.innerHTML = `<section class="card"><p class="muted">Grafieken ophalen lukte niet: ${esc(e.message)}</p></section>`;
  }
}
