// Groot overzicht voor een breed scherm: weken, lopen, kalender en conditie naast elkaar.
// Wijs je een week aan, dan licht die in alle grafieken op; klikken zet hem vast. Op een telefoon staat alles onder elkaar.
import * as store from './store.js';
import * as sync from './sync.js';
import * as plan from './plan.js';
import * as coach from './coach.js';
import * as schoenen from './schoenen.js';
import { isEasyRun } from './check.js';
import { prognose } from './prognose.js';
import { todayISO, addDays, mondayOf, daysBetween, fmtDate, fmtDur, fmtPace, fmtKm, esc } from './util.js';

export const BEGIN = '2026-08-24';
const KEY = 'marathontracker.conditie', RECENT = 42;
const DAG = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
export const linkHtml = () => '<a class="card cardlink" href="#/groot"><h2>Groot overzicht</h2><p class="muted">Alles naast elkaar, gemaakt voor je computer.</p></a>';

// ---------- gegevens ----------
export function gegevens(today, acts) {
  const schema = new Map(plan.weeks().map((w) => [w.start, w])), weken = [];
  const eerste = acts.reduce((m, a) => (a.date < m ? a.date : m), today);
  for (let d = mondayOf(eerste > BEGIN ? eerste : BEGIN); d <= today; d = addDays(d, 7)) {
    const list = plan.actsInWeek(acts, d), w = schema.get(d);
    weken.push({ start: d, list, st: plan.stats(list), doel: w ? plan.target(w) : 0, fase: w ? w.fase || '' : '' });
  }
  const van = weken.length ? weken[0].start : today;
  const lopen = acts.filter((a) => a.category === 'run' && a.date >= van && a.date <= today && a.distanceKm >= 1 && a.durationSec)
    .map((a) => ({ a, id: a.id, wk: mondayOf(a.date), km: a.distanceKm, tempo: a.durationSec / a.distanceKm, hs: a.avgHr || null, recent: a.date > addDays(today, -RECENT) }));
  return { weken, lopen, van };
}
/** Hoe donker is een dag? 0 = niets, 1 t/m 4 = steeds meer kilometers. */
export const stap = (km) => (!km ? 0 : km < 8 ? 1 : km < 14 ? 2 : km < 21 ? 3 : 4);
/** Mooie verdeling van een as: [laag, hoog, stap]. */
export function as(lo, hi, stappen, n = 5) {
  if (hi - lo < 1e-9) { lo -= stappen[0]; hi += stappen[0]; }
  const s = stappen.find((x) => (hi - lo) / x <= n) || stappen[stappen.length - 1];
  return [Math.floor(lo / s) * s, Math.ceil(hi / s) * s, s];
}

// ---------- tekenen ----------
const M = { l: 44, r: 12, t: 14, b: 38 };
const vlak = (W, H, label, body) => `<svg class="chart-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${body}</svg>`;
function rooster(W, H, [lo, hi, s], fmt, omgekeerd = false) {
  const ih = H - M.t - M.b, y = (v) => M.t + (omgekeerd ? (v - lo) : (hi - v)) / (hi - lo) * ih;
  let g = '';
  for (let v = lo; v <= hi + 1e-9; v += s) g += `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  return { y, g };
}
const kort = (d) => fmtDate(d, { weekday: false });

function wekenSvg(d, W, H = W > 500 ? 370 : 250) {
  const max = Math.max(10, ...d.weken.map((w) => Math.max(w.st.km, w.doel))), { y, g } = rooster(W, H, as(0, max, [5, 10, 20, 50]), (v) => v);
  const slot = (W - M.l - M.r) / d.weken.length, bw = Math.min(26, slot * 0.66), om = Math.max(1, Math.ceil(46 / slot));
  return vlak(W, H, 'Kilometers per week', g + d.weken.map((w, i) => {
    const x = M.l + i * slot, h = y(0) - y(w.st.km), b = x + (slot - bw) / 2;
    return `<g data-wk="${w.start}" data-tip="${esc(`Week van ${kort(w.start)}${w.fase ? ' · ' + w.fase : ''}\nGelopen: ${fmtKm(w.st.km)} km${w.doel ? `\nGepland: ${fmtKm(w.doel)} km` : ''}\nLangste loop: ${fmtKm(w.st.longest)} km`)}">
      <rect x="${x}" y="${M.t}" width="${slot}" height="${H - M.t - M.b}" class="g-raak"/>
      ${h > 0.5 ? `<path d="M${b} ${y(0)}v${-Math.max(0, h - 4)}q0 -${Math.min(4, h)} 4 -${Math.min(4, h)}h${bw - 8}q4 0 4 ${Math.min(4, h)}v${Math.max(0, h - 4)}z" class="g-staaf"/>` : ''}
      ${w.doel ? `<line x1="${b - 3}" x2="${b + bw + 3}" y1="${y(w.doel)}" y2="${y(w.doel)}" class="m-target"/>` : ''}
      ${(d.weken.length - 1 - i) % om === 0 ? `<text x="${x + slot / 2}" y="${H - 18}" text-anchor="middle">${kort(w.start)}</text>` : ''}</g>`;
  }).join(''));
}

export const BEELD = {
  tempo: { naam: 'Afstand en tempo', x: 'km', y: 'tempo', uitleg: 'Hoger is sneller, verder naar rechts is langer.' },
  hartslag: { naam: 'Afstand en hartslag', x: 'km', y: 'hs', uitleg: 'Lager is rustiger. De stippellijn is je grens voor rustig.' },
  groei: { naam: 'Hartslag en tempo', x: 'hs', y: 'tempo', uitleg: 'Liggen de gekleurde stippen hoger dan de grijze bij dezelfde hartslag, dan ben je sneller geworden.' }
};
const AS = {
  km: { t: 'Afstand (km)', stap: [2, 5, 10], f: (v) => v },
  hs: { t: 'Gemiddelde hartslag (bpm)', stap: [5, 10, 20], f: (v) => v },
  tempo: { t: 'Tempo (min/km)', stap: [15, 30, 60], f: fmtPace }
};
export function lopenSvg(d, soort, W, H = 300) {
  const b = BEELD[soort], l = d.lopen.filter((p) => p[b.x] != null && p[b.y] != null);
  if (l.length < 2) return '<p class="empty">Hiervoor zijn nog te weinig lopen met deze gegevens.</p>';
  const rij = (k) => l.map((p) => p[k]), grens = plan.easyHr(), lijn = b.y === 'hs';
  const [xl, xh, xs] = as(b.x === 'km' ? 0 : Math.min(...rij(b.x)), Math.max(...rij(b.x)), AS[b.x].stap, 9);
  const { y, g } = rooster(W, H, as(Math.min(...rij(b.y), ...(lijn ? [grens] : [])), Math.max(...rij(b.y), ...(lijn ? [grens] : [])), AS[b.y].stap), AS[b.y].f, b.y === 'tempo');
  const x = (v) => M.l + (v - xl) / (xh - xl) * (W - M.l - M.r);
  let as_ = '';
  for (let v = xl; v <= xh + 1e-9; v += xs) as_ += `<text x="${x(v)}" y="${H - 20}" text-anchor="middle">${v}</text>`;
  const stip = (p) => `<a href="#/training/${encodeURIComponent(p.id)}" data-wk="${p.wk}" data-tip="${esc(`${p.a.type} · ${fmtDate(p.a.date)}\n${fmtKm(p.km, 2)} km · ${fmtPace(p.tempo)}/km${p.hs ? ` · ${Math.round(p.hs)} bpm` : ''}${p.a.indoor ? '\nLoopband' : ''}`)}" aria-label="${esc(`${p.a.type} ${fmtDate(p.a.date)}, ${fmtKm(p.km)} km`)}">
    <circle cx="${x(p[b.x])}" cy="${y(p[b.y])}" r="11" class="g-raak"/><circle cx="${x(p[b.x])}" cy="${y(p[b.y])}" r="5.5" class="g-stip ${p.recent ? 'nieuw' : ''}"/></a>`;
  return vlak(W, H, `${b.naam}, elke stip is één loop`, g + as_ + `<text x="${(W + M.l) / 2}" y="${H - 3}" text-anchor="middle">${AS[b.x].t}</text>`
    + (lijn ? `<line x1="${M.l}" x2="${W - M.r}" y1="${y(grens)}" y2="${y(grens)}" class="m-goal"/>` : '')
    + [...l].sort((p, q) => p.recent - q.recent).map(stip).join(''));
}

export function kalenderSvg(d, today, W) {
  const n = d.weken.length, c = Math.max(9, Math.min(38, Math.floor((W - 30) / n))), v = c - 3, H = 7 * c + 24;
  const mnd = d.weken.map((w) => kort(w.start).split(' ')[1]), begin = mnd.map((m, i) => (!i || m !== mnd[i - 1] ? i : -1)).filter((i) => i >= 0);
  // Staat een maand maar met één week op de kaart, dan is er geen plek voor de naam.
  const maand = begin.map((i, k) => ((begin[k + 1] ?? 99) - i) * c < 26 ? '' : `<text x="${28 + i * c}" y="11">${mnd[i]}</text>`).join('');
  const kol = d.weken.map((w, i) => {
    return DAG.map((_, j) => {
      const dag = addDays(w.start, j); if (dag > today) return '';
      const l = w.list.filter((a) => a.date === dag), km = l.reduce((s, a) => s + (a.category === 'run' ? a.distanceKm || 0 : 0), 0), gym = l.some((a) => a.category === 'gym');
      const x = 28 + i * c, y = 18 + j * c;
      return `<g data-wk="${w.start}" data-tip="${esc(`${fmtDate(dag)}\n${[km ? `${fmtKm(km)} km gelopen` : '', gym ? 'Sportschool' : ''].filter(Boolean).join(' · ') || 'Geen training'}`)}"><rect x="${x}" y="${y}" width="${v}" height="${v}" rx="3" class="g-dag s${stap(km)}"/>${gym ? `<circle cx="${x + v / 2}" cy="${y + v / 2}" r="${Math.max(2, v / 6)}" class="g-gym ${stap(km) > 2 ? 'licht' : ''}"/>` : ''}</g>`;
    }).join('');
  }).join('');
  return vlak(Math.max(W, 30 + n * c), H, 'Trainingskalender: per dag of je liep of naar de sportschool ging', maand + DAG.map((t, j) => (j % 2 ? '' : `<text x="0" y="${18 + j * c + v * 0.8}">${t}</text>`)).join('') + kol);
}

/** Conditie (gemiddelde belasting van 6 weken) en vermoeidheid (van 1 week), zoals Intervals.icu ze berekent. */
const bewaard = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
export function conditie(van, today) {
  const per = new Map();
  for (const x of [...((bewaard() || {}).days || []), ...coach.days()]) if (x.ctl != null && x.atl != null && x.date >= van && x.date <= today) per.set(x.date, { date: x.date, ctl: +x.ctl, atl: +x.atl });
  return [...per.values()].sort((a, b) => a.date.localeCompare(b.date));
}
export async function haalConditie(van) {
  const b = bewaard();
  if (!sync.loggedIn() || (b && b.van === van && Date.now() - b.at < 3 * 3600e3)) return false;
  const r = await sync.fn('intervals', { action: 'wellness', oldest: van });
  localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), van, days: (r.days || []).map(({ date, ctl, atl }) => ({ date, ctl, atl })) }));
  return true;
}
export function conditieSvg(c, W, H = 250) {
  const van = c[0].date, dagen = Math.max(1, daysBetween(van, c[c.length - 1].date)), R = 96;
  const { y, g } = rooster(W, H, as(0, Math.max(10, ...c.map((x) => Math.max(x.ctl, x.atl))), [5, 10, 20, 50]), (v) => v);
  const x = (d) => M.l + daysBetween(van, d) / dagen * (W - M.l - R), pad = (k) => c.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('');
  const l = c[c.length - 1], dicht = Math.abs(y(l.ctl) - y(l.atl)) < 15, om = l.ctl >= l.atl ? 1 : -1;
  const ly = (k) => y(l[k]) + 4 + (dicht ? (k === 'ctl' ? -8 : 8) * om : 0), weken = new Map();
  c.forEach((p) => { const w = mondayOf(p.date); if (!weken.has(w)) weken.set(w, []); weken.get(w).push(p); });
  const lijst = [...weken], breed = 7 / dagen * (W - M.l - R), elk = Math.max(1, Math.ceil(50 / breed));
  return vlak(W, H, 'Conditie en vermoeidheid per dag', g + lijst.map(([w, ps], i) => {
    const e = ps[ps.length - 1], a = x(ps[0].date), z = i + 1 < lijst.length ? x(lijst[i + 1][1][0].date) : W - R;
    return `<g data-wk="${w}" data-tip="${esc(`Week van ${kort(w)}\nConditie: ${Math.round(e.ctl)}\nVermoeidheid: ${Math.round(e.atl)}\nVorm: ${teken(e.ctl - e.atl)}`)}"><rect x="${a}" y="${M.t}" width="${Math.max(2, z - a)}" height="${H - M.t - M.b}" class="g-raak"/>${(lijst.length - 1 - i) % elk === 0 ? `<text x="${a}" y="${H - 18}">${kort(ps[0].date)}</text>` : ''}</g>`;
  }).join('') + `<path d="${pad('atl')}" class="g-atl"/><path d="${pad('ctl')}" class="g-ctl"/>
    <text x="${W - R + 6}" y="${ly('ctl')}" class="g-naam">Conditie</text><text x="${W - R + 6}" y="${ly('atl')}" class="g-naam">Vermoeidheid</text>`);
}
const teken = (v) => (v > 0 ? '+' : '') + Math.round(v);
export function vormZin(v) {
  if (v < -30) return 'Je bent erg vermoeid. Plan genoeg rust.';
  if (v < -10) return 'Je traint stevig. Dat hoort bij opbouwen.';
  if (v <= 5) return 'Je belasting en je herstel zijn ongeveer in balans.';
  return 'Je bent uitgerust. Dat wil je vlak voor de wedstrijd.';
}

// ---------- pagina ----------
let vast = null, beeld = 'groei', laatste = null;
function weekHtml(d, start) {
  const i = d.weken.findIndex((w) => w.start === start), w = d.weken[i], paren = schoenen.shoes();
  const runs = [...w.list].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return `<div class="card-head"><div><h2>Week van ${kort(start)}</h2><div class="muted">${fmtKm(w.st.km)}${w.doel ? ` van ${fmtKm(w.doel)}` : ''} km · ${w.st.gymDays}× sportschool${w.fase ? ' · ' + esc(w.fase) : ''}</div></div>
      <div class="g-blader"><button class="btn btn-secondary btn-small" type="button" data-groot="-1" ${i ? '' : 'disabled'} aria-label="Vorige week">‹</button><button class="btn btn-secondary btn-small" type="button" data-groot="1" ${i < d.weken.length - 1 ? '' : 'disabled'} aria-label="Volgende week">›</button></div></div>
    ${runs.length ? `<div class="tbl-wrap"><table><thead><tr><th>Dag</th><th>Training</th><th class="num">Km</th><th class="num">Tijd</th><th class="num">Tempo</th><th class="num">Hartslag</th>${paren.length > 1 ? '<th>Schoen</th>' : ''}</tr></thead><tbody>${runs.map((a) => `<tr><td>${fmtDate(a.date)}</td><td><a class="g-open" href="#/training/${encodeURIComponent(a.id)}">${esc(a.type)}</a></td><td class="num">${a.distanceKm ? fmtKm(a.distanceKm) : '–'}</td><td class="num">${fmtDur(a.durationSec)}</td><td class="num">${a.category === 'run' && a.distanceKm && a.durationSec ? fmtPace(a.durationSec / a.distanceKm) : '–'}</td><td class="num">${a.avgHr ? Math.round(a.avgHr) : '–'}</td>${paren.length > 1 ? `<td>${esc(schoenen.naamVan(a, paren))}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">Geen trainingen in deze week.</p>'}`;
}

export function render(view, nogHier) {
  const today = todayISO(), acts = store.all('act'), d = gegevens(today, acts);
  const kop = '<a class="link back" href="#/voortgang">← Voortgang</a><h1>Groot overzicht</h1>';
  if (!d.lopen.length) { view.innerHTML = kop + `<section class="card"><p>Nog geen lopen om te laten zien.${sync.loggedIn() ? '' : ' <a class="link" href="#/meer">Log eerst in</a>, dan komen je trainingen vanzelf.'}</p></section>`; return; }
  if (!d.weken.some((w) => w.start === vast)) vast = null;
  const klaar = d.weken.slice(0, -1).slice(-4), gem = (f) => (klaar.length ? klaar.reduce((s, w) => s + f(w), 0) / klaar.length : null);
  const dagen = (w) => new Set(w.list.map((a) => a.date)).size, p = prognose(acts, today), pr = p.recent || p.best;
  const rustig = d.lopen.filter((x) => x.recent && isEasyRun(x.a)), rk = rustig.reduce((s, x) => s + x.km, 0), rs = rustig.reduce((s, x) => s + x.a.durationSec, 0);
  const tegel = (v, l) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  view.innerHTML = `${kop}
    <div class="tiles g-tegels">${tegel(`${fmtKm(d.lopen.reduce((s, x) => s + x.km, 0), 0)} km`, `Gelopen sinds ${kort(d.van)}`)}${tegel(gem((w) => w.st.km) == null ? '–' : `${fmtKm(gem((w) => w.st.km), 0)} km`, 'Gemiddeld per week (laatste 4)')}${tegel(gem(dagen) == null ? '–' : fmtKm(gem(dagen)), 'Trainingsdagen per week (laatste 4)')}${tegel(rk ? fmtPace(rs / rk) : '–', 'Tempo rustige lopen (laatste 6 weken)')}${tegel(pr ? fmtDur(pr.t) : '–', 'Prognose marathon')}</div>
    <div class="g-rooster" id="grootVak">
      <section class="card"><h2>Kilometers per week</h2><div class="chart-legend"><span><i class="sw sw-done"></i>Gelopen</span><span><i class="sw g-doel"></i>Gepland</span></div><div class="g-graf" data-graf="weken"></div></section>
      <section class="card"><h2>Alle lopen</h2><div class="chips" role="group" aria-label="Wat wil je zien?">${Object.entries(BEELD).map(([k, b]) => `<button class="chip" type="button" data-beeld="${k}" aria-pressed="${k === beeld}">${b.naam}</button>`).join('')}</div>
        <div class="chart-legend"><span><i class="sw g-rond nieuw"></i>Laatste 6 weken</span><span><i class="sw g-rond"></i>Eerder</span></div><div class="g-graf" data-graf="lopen"></div><p class="muted small" id="grootUitleg"></p></section>
      <section class="card"><h2>Trainingskalender</h2><div class="g-graf g-schuif" data-graf="kalender"></div><div class="chart-legend g-schaal"><span>Gelopen: minder ${[1, 2, 3, 4].map((s) => `<i class="sw g-vak s${s}"></i>`).join('')} meer</span><span><i class="sw g-punt"></i>Sportschool</span></div></section>
      <section class="card"><h2>Conditie en vermoeidheid</h2><div class="g-graf" data-graf="conditie"></div><p id="grootVorm"></p><p class="muted small">Berekend door Intervals.icu uit hoe lang en hoe zwaar je trainde. Conditie telt ongeveer 6 weken mee, vermoeidheid ongeveer 1 week. Vorm is het verschil. Zie het als een schatting.</p></section>
      <section class="card g-heel" id="grootWeek" aria-live="polite"></section>
    </div>`;
  const vak = view.querySelector('#grootVak'), el = (k) => vak.querySelector(`[data-graf="${k}"]`);
  const nu = () => vast || d.weken[d.weken.length - 1].start;
  const licht = (wk) => { vak.classList.toggle('kiest', !!wk); vak.querySelectorAll('[data-wk]').forEach((x) => x.classList.toggle('aan', x.dataset.wk === wk)); };
  const week = () => { vak.querySelector('#grootWeek').innerHTML = weekHtml(d, nu()); };
  const lopen = () => { el('lopen').innerHTML = lopenSvg(d, beeld, el('lopen').clientWidth); vak.querySelector('#grootUitleg').textContent = BEELD[beeld].uitleg + ' Klik op een stip om de loop te openen.'; };
  const cond = () => {
    const c = conditie(d.van, today);
    if (c.length < 2) { el('conditie').innerHTML = `<p class="empty">Nog geen gegevens uit Intervals.icu.${sync.loggedIn() ? '' : ' Log in om ze op te halen.'}</p>`; vak.querySelector('#grootVorm').textContent = ''; return; }
    el('conditie').innerHTML = conditieSvg(c, el('conditie').clientWidth);
    const l = c[c.length - 1], v = l.ctl - l.atl;
    vak.querySelector('#grootVorm').innerHTML = `Vorm op ${kort(l.date)}: <b>${teken(v)}</b>. ${vormZin(v)}`;
  };
  const teken_ = (weer = false) => {
    laatste = innerWidth;
    const breed = el('weken').clientWidth;
    el('weken').innerHTML = wekenSvg(d, el('weken').clientWidth); lopen();
    el('kalender').innerHTML = kalenderSvg(d, today, el('kalender').clientWidth); el('kalender').scrollLeft = 1e4;
    cond(); licht(vast);
    // Door de inhoud kan er een schuifbalk bijkomen; dan is er minder plek dan net gemeten.
    if (!weer && el('weken').clientWidth !== breed) teken_(true);
  };
  vak.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const g = e.target.closest('[data-wk]'); licht(g ? g.dataset.wk : vast); });
  vak.addEventListener('pointerleave', () => licht(vast));
  vak.addEventListener('click', (e) => {
    const b = e.target.closest('[data-beeld]'), s = e.target.closest('[data-groot]'), g = e.target.closest('[data-wk]');
    if (b) { beeld = b.dataset.beeld; vak.querySelectorAll('[data-beeld]').forEach((x) => x.setAttribute('aria-pressed', x === b)); lopen(); licht(vast); } else if (s) {
      const richting = s.dataset.groot; vast = addDays(nu(), 7 * richting); week(); licht(vast);
      const k = vak.querySelector(`[data-groot="${richting}"]`); if (!k.disabled) k.focus();
    } else if (g && !e.target.closest('a')) { vast = vast === g.dataset.wk ? null : g.dataset.wk; week(); licht(vast); }
  });
  week(); teken_();
  let t = null;
  window.onresize = () => { clearTimeout(t); t = setTimeout(() => { if (nogHier() && vak.isConnected && innerWidth !== laatste) teken_(); }, 150); };
  haalConditie(d.van).then((nieuw) => { if (nieuw && nogHier() && vak.isConnected) { cond(); licht(vast); } }).catch(() => { /* blijft bij wat er al was */ });
}
