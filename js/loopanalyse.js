// Pagina Loopanalyse: FIT-bestanden inlezen en koppelen aan lopen die al in de app staan.
import * as store from './store.js';
import * as opslag from './loopopslag.js';
import { uitpakken, leesFit } from './fit.js';
import { koppel, teltMee } from './koppelfit.js';
import { schaal, VERSIE } from './meting.js';
import { meet, oordeel, verloop, GRENS, INLOPEN } from './drift.js';
import * as charts from './charts.js';
import { GROEPEN, stukken, gemiddelde, perMaand, MIN_STUKKEN } from './cadans.js';
import { vatSamen } from './looptekst.js';
import * as backup from './loopbackup.js';
import * as meethaal from './meethaal.js';
import { fmtDate, fmtKm, fmtDur, fmtPace, fmtNL, fromISO, mondayOf, addDays, todayISO, MAANDEN, parseNum, parseDur, toCSV, downloadFile, esc } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
let verslag = null; // [{ naam, fit?, status, act?, opties?, reden? }] van de laatste keer inlezen
let bezig = '';
export function init(ctx) { ui = ctx; }

const lopen = () => store.all('act').filter(teltMee).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
const loopTekst = (a) => `${fmtDate(a.date)}${a.time ? ' ' + a.time : ''} · ${fmtKm(a.distanceKm, 2)} km${a.indoor ? ' · loopband' : ''}`;
const fitTekst = (f) => `${fmtDate(f.date)} ${f.time} · ${fmtKm(f.afstandM / 1000, 2)} km${f.binnen ? ' · loopband' : ''}`;

export const linkHtml = () => '<a class="card cardlink" href="#/loopanalyse"><h2>Loopanalyse</h2><p class="muted">Hartslagdrift, cadans en staplengte →</p></a>';

const LABEL = {
  gekoppeld: ['good', 'Gekoppeld'], kies: ['warn', 'Kies zelf'], al: ['good', 'Al ingelezen'], dubbel: ['warn', 'Dubbel gekozen'],
  bezet: ['warn', 'Overgeslagen'], geenloop: ['warn', 'Overgeslagen'], oud: ['warn', 'Overgeslagen'], kort: ['warn', 'Overgeslagen'],
  over: ['warn', 'Overgeslagen'], fout: ['bad', 'Niet gelezen']
};
function uitleg(r) {
  switch (r.status) {
    case 'gekoppeld': return `Hoort bij je loop van ${loopTekst(r.act)}.`;
    case 'al': return `Hoort bij je loop van ${loopTekst(r.act)}. Er is niets veranderd.`;
    case 'dubbel': return 'Dit bestand zat er twee keer bij. Het telt één keer.';
    case 'bezet': return `Je loop van ${loopTekst(r.act)} heeft al een ander bestand.`;
    case 'geenloop': return 'Dit is geen hardlooptraining.';
    case 'oud': return 'Deze loop is van voor augustus 2026.';
    case 'kort': return 'Deze loop is korter dan 2 km.';
    case 'over': return 'Je hebt dit bestand niet gekoppeld.';
    default: return r.reden || '';
  }
}
function rijHtml(r, i) {
  const [code, label] = LABEL[r.status];
  const keuze = r.status !== 'kies' ? '' : r.opties.length
    ? `<label class="field"><span>Bij welke loop hoort dit bestand?</span><select data-kies="${i}"><option value="">Kies een loop</option>${r.opties.map((a) => `<option value="${esc(a.id)}">${esc(loopTekst(a))}</option>`).join('')}</select></label>
      <div class="fitknop"><button class="btn btn-primary" type="button" data-koppel="${i}">Koppelen</button><button class="btn btn-ghost" type="button" data-over="${i}">Overslaan</button></div>`
    : '<p class="muted small">Zet de loop eerst in de app en lees het bestand daarna opnieuw in.</p>';
  return `<li><div class="fitkop"><b>${esc(r.fit && r.fit.loop ? fitTekst(r.fit) : r.naam)}</b><span class="pill pill-${code}">${label}</span></div>
    <p class="muted">${esc(uitleg(r))}</p>${keuze}</li>`;
}
function verslagHtml() {
  if (bezig) return `<section class="card"><p>${esc(bezig)}</p></section>`;
  if (!verslag) return '';
  const n = (...s) => verslag.filter((r) => s.includes(r.status)).length;
  const kies = n('kies'), rest = n('dubbel', 'bezet', 'geenloop', 'oud', 'kort', 'over'), mis = n('fout');
  return `<section class="card"><h2>Importverslag</h2><div class="summary">
      <div><span>Gekoppeld</span><strong>${n('gekoppeld')}</strong></div>
      ${n('al') ? `<div><span>Al ingelezen</span><strong>${n('al')}</strong></div>` : ''}
      ${kies ? `<div><span>Kies zelf</span><strong>${kies}</strong></div>` : ''}
      ${rest ? `<div><span>Overgeslagen</span><strong>${rest}</strong></div>` : ''}
      ${mis ? `<div><span>Niet gelezen</span><strong>${mis}</strong></div>` : ''}</div>
    <ul class="fitlijst">${verslag.map(rijHtml).join('')}</ul></section>`;
}

// ---------- controle van de meting ----------
const isFit = (x) => x.bron !== 'icu';
/** Bewaart een bestand bij een loop; het vervangt de meetpunten van Intervals.icu. */
async function leg(fit, actId) {
  const weg = (await opslag.alles()).filter((x) => x.actId === actId && x.id !== fit.id).map((x) => x.id);
  await opslag.bewaar({ ...fit, bron: 'fit', controle: meet(fit.punten, fit.pauzes) }, actId, weg);
}
/** Eerder ingelezen lopen krijgen de controle alsnog. */
async function metControle(x) {
  if (x.controle && x.controle.v === VERSIE) return x;
  const p = await opslag.punten(x.id);
  if (!p) return x;
  const nieuw = { ...x, controle: meet(p, x.pauzes) };
  await opslag.werkBij(nieuw);
  return nieuw;
}
const keer = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;
/** Wat er aan de meting opvalt: [{ kop, tekst, code }]. */
export function bevindingen(a, x) {
  const c = x.controle, uit = [];
  if (!c) return uit;
  if (c.geenHs) uit.push({ kop: 'Hartslag', code: 'warn', kort: 'geen hartslag', tekst: 'Deze loop heeft geen hartslag. Er is niets ingevuld.' });
  else {
    const d = [];
    if (c.ontbreekt >= 1) d.push(`Er ontbreekt ${fmtDur(c.ontbreekt)} aan hartslag (${fmtKm(100 * c.ontbreekt / c.totaal, 1)}%).`);
    if (c.uitschieters.length) d.push(`${keer(c.uitschieters.length, 'korte uitschieter', 'korte uitschieters')}, samen ${Math.round(c.raar)} seconden: ${c.uitschieters.slice(0, 3).map((u) => `${u.hs} na ${fmtDur(u.van)} (eromheen ${u.normaal})`).join(', ')}${c.uitschieters.length > 3 ? ' en meer' : ''}.`);
    if (d.length) d.push(c.teVeel ? 'Dat is te veel om hartslagdrift te berekenen.' : 'Dit telt niet mee en is niet ingevuld.');
    uit.push({ kop: 'Hartslag', code: c.teVeel ? 'warn' : 'good', kort: c.teVeel ? 'veel hartslag weg' : d.length ? 'hartslag deels weg' : '', tekst: d.length ? d.join(' ') : 'Compleet, zonder uitschieters.' });
  }
  const st = c.stops.filter((s) => !s.rand);
  uit.push({
    kop: 'Stops', code: 'good', kort: st.length ? keer(st.length, 'stop', 'stops') : '',
    tekst: st.length ? `${keer(st.length, 'stop', 'stops')}, samen ${fmtDur(st.reduce((s, y) => s + y.tot - y.van, 0))}: ${st.slice(0, 4).map((s) => `na ${fmtDur(s.van)} (${fmtDur(s.tot - s.van)})`).join(', ')}${st.length > 4 ? ' en meer' : ''}. Stops tellen niet mee.` : 'Geen stops gevonden.'
  });
  const vk = c.vak;
  if (vk) uit.push({
    kop: 'Stappen', code: 'good', kort: vk.factor ? '' : 'geen stappen',
    tekst: !vk.factor ? 'Deze loop heeft geen stappen. Er is niets ingevuld.' : vk.factor === 2 ? `De meting telt één voet (gemiddeld ${Math.round(vk.gemiddeld)}). De app rekent keer twee: ${Math.round(vk.gemiddeld * 2)} stappen per minuut.` : `De meting telt al beide voeten (gemiddeld ${Math.round(vk.gemiddeld)}).`
  });
  if (a.indoor || x.binnen) {
    const s = schaal(a, x), m = `Het horloge mat ${fmtKm(s.gemeten / 1000, 2)} km, bij je loop staat ${fmtKm(s.doel / 1000, 2)} km.`;
    uit.push({
      kop: 'Afstand op de loopband', code: s.raar ? 'warn' : 'good', kort: s.raar ? 'afstand wijkt veel af' : Math.abs(s.f - 1) > 0.005 ? 'afstand omgerekend' : '',
      tekst: Math.abs(s.f - 1) <= 0.005 ? m : s.raar ? `${m} Dat verschil is groot. Kijk of de afstand bij je loop klopt.` : `${m} De analyse rekent met ${fmtKm(s.doel / 1000, 2)} km.`
    });
  }
  return uit;
}
// ---------- hartslagdrift ----------
const grens = () => meethaal.meta().grens || GRENS;
const temps = () => meethaal.meta().temps || {};
const pct = (v) => (Math.abs(v) < 0.05 ? '0' : (v > 0 ? '+' : '−') + fmtKm(Math.abs(v), 1)) + '%';
const getal2 = (v) => v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const velOordeel = (a, x) => oordeel(a, x.controle, schaal(a, x).f, grens());
const klim = (a, x) => (a.indoor || x.binnen ? null : a.ascent ?? x.stijging ?? null);

function driftHtml(a, x) {
  const o = velOordeel(a, x);
  if (o.code === 'kort') return '';
  if (!o.kan) return `<section class="card"><h2>Hartslagdrift</h2><p>Deze loop telt niet mee.</p><p class="muted">${esc(o.reden)}</p></section>`;
  const m = x.controle.maten, f = schaal(a, x).f, [h1, h2] = m.helften, band = a.indoor || x.binnen, zelf = temps()[a.id], hoogte = klim(a, x);
  const zin = o.drift >= 1 ? 'Je hartslag was in de tweede helft hoger voor hetzelfde tempo.' : o.drift <= -1 ? 'Je hartslag was in de tweede helft lager voor hetzelfde tempo.' : 'Je hartslag bleef in beide helften ongeveer gelijk voor hetzelfde tempo.';
  const rij = (t, w) => `<tr><td>${t}</td><td class="num">${w(h1)}</td><td class="num">${w(h2)}</td></tr>`;
  return `<section class="card"><div class="card-head"><h2>Hartslagdrift</h2><strong class="driftgetal">${pct(o.drift)}</strong></div>
    <p>${zin} Eén loop zegt weinig, kijk vooral naar de <a class="link" href="#/loopanalyse">trend</a>.</p>
    <figure class="driftfig"><figcaption>Meters per hartslag</figcaption><div class="chart" id="drLoop"></div><p class="muted small">Horizontaal: minuten. De eerste 10 minuten (grijs) en stops tellen niet mee.</p></figure>
    <div class="tbl-wrap"><table><thead><tr><th></th><th class="num">1e helft</th><th class="num">2e helft</th></tr></thead><tbody>
      ${rij('Tempo per km', (h) => fmtPace(1000 / (h.v * f)))}${rij('Hartslag', (h) => fmtKm(h.hs, 0))}${band || h1.stijging == null ? '' : rij('Klimmeters', (h) => h.stijging + ' m')}</tbody></table></div>
    <h3>Mogelijke verklaring</h3>
    ${band ? '' : `<p class="muted">Klimmeters in totaal: ${hoogte == null ? 'onbekend' : Math.round(hoogte) + ' m'}. Meer klimmen in één helft verandert de uitkomst.</p>`}
    <label class="field"><span>Temperatuur in °C</span><input type="text" inputmode="decimal" id="drTemp" value="${zelf != null ? String(zelf).replace('.', ',') : m.temp != null ? m.temp : ''}" placeholder="Onbekend"></label>
    <p class="muted small">${zelf == null && m.temp != null ? 'Dit komt van je horloge. Dat meet om je pols vaak te warm. ' : ''}Bij warm weer loopt je hartslag vaak meer op.</p></section>`;
}
async function tekenLoop(a, x) {
  const el = document.getElementById('drLoop');
  if (!el) return;
  const m = x.controle.maten, f = schaal(a, x).f, p = await opslag.punten(x.id);
  if (!p || !el.isConnected) return;
  const v = verloop(p, x.pauzes, f);
  el.innerHTML = charts.driftLoop({
    width: el.clientWidth, grijs: INLOPEN / 60, wissel: m.wissel / 60, helften: m.helften.map((h) => h.v * f / (h.hs / 60)), fmtY: getal2, label: 'Meters per hartslag tijdens de loop',
    items: v.map((b) => ({ van: b.van / 60, tot: Math.min(b.tot, m.duur + 120) / 60, value: b.slag, tip: `Minuut ${b.van / 60}–${b.tot / 60}: ${getal2(b.slag)} m per slag, tempo ${fmtPace(b.tempo)}, hartslag ${Math.round(b.hs)}` }))
  });
}
function trendData(alle, opAct) {
  const mee = [], niet = [];
  for (const a of alle) {
    const x = opAct.get(a.id);
    if (!x || !x.controle) continue;
    const o = velOordeel(a, x);
    if (o.kan) mee.push({ a, x, drift: o.drift, tempo: o.tempo, band: !!(a.indoor || x.binnen) }); else if (o.code !== 'kort') niet.push({ a, reden: o.reden });
  }
  return { mee, niet };
}
const gemiddeld = (l) => l.reduce((s, v) => s + v, 0) / l.length;
function trendHtml({ mee, niet }) {
  const buiten = mee.filter((r) => !r.band), band = mee.filter((r) => r.band), weken = new Set(buiten.map((r) => mondayOf(r.a.date))).size;
  const rij = (r) => { const t = temps()[r.a.id] ?? r.x.controle.maten.temp, h = klim(r.a, r.x); return `<tr><td><a class="link" href="#/training/${encodeURIComponent(r.a.id)}">${esc(fmtDate(r.a.date, { weekday: false }))}</a>${r.band ? '<br><small>loopband</small>' : ''}</td><td class="num">${pct(r.drift)}</td><td class="num">${fmtPace(r.tempo)}</td><td class="num">${h == null ? '–' : Math.round(h) + ' m'}</td><td class="num">${t == null ? '–' : fmtKm(t, 0) + '°'}</td></tr>`; };
  const opties = [];
  for (let s = 330; s <= 420; s += 10) opties.push(s);
  if (!opties.includes(grens())) opties.push(grens());
  return `<section class="card"><h2>Hartslagdrift</h2>
    <p class="muted">Hoeveel meer hartslagen de tweede helft kost bij hetzelfde tempo. Alleen rustige lopen vanaf 60 minuten tellen mee. Lager is stabieler.</p>
    ${mee.length ? `<div class="chart-legend"><span><i class="sw sw-rond"></i>Buiten</span>${band.length ? '<span><i class="sw sw-open"></i>Loopband</span>' : ''}</div><div class="chart" id="drTrend"></div>
      <p class="muted small">Elk punt is een loop. De lijn volgt het gemiddelde per week.</p>
      <p>${weken < 4 ? 'Er zijn nog te weinig weken met rustige buitenlopen om een trend te zien.' : trendZin(buiten)}</p>
      <details class="table"><summary>Bekijk de getallen (${mee.length})</summary><div class="tbl-wrap"><table><thead><tr><th>Loop</th><th class="num">Drift</th><th class="num">Tempo</th><th class="num">Klim</th><th class="num">Temp.</th></tr></thead><tbody>${mee.map(rij).join('')}</tbody></table></div></details>`
    : '<p class="empty">Er zijn nog geen lopen die meetellen.</p>'}
    ${niet.length ? `<details class="table"><summary>Niet meegeteld (${niet.length})</summary><ul class="fitlijst">${niet.map((r) => `<li><a class="fitrij" href="#/training/${encodeURIComponent(r.a.id)}"><b>${esc(loopTekst(r.a))}</b><small class="muted">${esc(r.reden)}</small></a></li>`).join('')}</ul></details>` : ''}
    <label class="field"><span>Rustig is dit tempo of langzamer</span><select id="drGrens">${opties.sort((p, q) => p - q).map((s) => `<option value="${s}" ${s === grens() ? 'selected' : ''}>${fmtPace(s)} per km</option>`).join('')}</select></label></section>`;
}
/** Vergelijkt de laatste 4 weken met de tijd ervoor, zonder er een oorzaak aan te geven. */
function trendZin(buiten) {
  const laatst = buiten[0].a.date, vanaf = addDays(mondayOf(laatst), -21), nu = buiten.filter((r) => r.a.date >= vanaf), eerder = buiten.filter((r) => r.a.date < vanaf);
  if (nu.length < 3 || eerder.length < 3) return 'Er zijn nog te weinig rustige buitenlopen om twee perioden te vergelijken.';
  return `Gemiddeld ${pct(gemiddeld(nu.map((r) => r.drift)))} in de laatste 4 weken (${nu.length} lopen) en ${pct(gemiddeld(eerder.map((r) => r.drift)))} daarvoor (${eerder.length} lopen). Warmte, wind en vermoeidheid tellen ook mee.`;
}
function tekenTrend({ mee }) {
  const el = document.getElementById('drTrend');
  if (!el) return;
  const data = mee.map((r) => r.a.date).sort(), items = [];
  for (let w = mondayOf(data[0]); w <= data[data.length - 1]; w = addDays(w, 7)) {
    const l = mee.filter((r) => mondayOf(r.a.date) === w).reverse(), d = fromISO(w);
    items.push({ label: d.getDate() + ' ' + MAANDEN[d.getMonth()], buiten: l.filter((r) => !r.band).map((r) => r.drift), band: l.filter((r) => r.band).map((r) => r.drift),
      tip: l.length ? l.map((r) => `${fmtDate(r.a.date)}: ${pct(r.drift)}${r.band ? ' (loopband)' : ''}`).join(', ') : `Week van ${d.getDate()} ${MAANDEN[d.getMonth()]}: geen loop die meetelt` });
  }
  el.innerHTML = charts.driftWeken({ width: el.clientWidth, slot: 30, items, fmtY: (v) => fmtKm(v, 1) + '%', label: 'Hartslagdrift per week' });
  const s = el.querySelector('.chart-scroll'); if (s) s.scrollLeft = s.scrollWidth;
}

// ---------- cadans ----------
const groepen = () => { const g = meethaal.meta().groepen || {}; return GROEPEN.map((x) => ({ ...x, tempo: g[x.id] || x.tempo })); };
const isBand = (a, x) => !!(a.indoor || x.binnen);
const stukVan = (a, x, tempo) => (x.controle && x.controle.vak && x.controle.vak.factor ? stukken(x.controle.vak, tempo, schaal(a, x).f) : []);
const keuze = { groep: 'duur', band: false };
const maandNaam = (m) => MAANDEN[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4);
const plusMin = (v, d) => { const r = Number(v.toFixed(d)); return r === 0 ? 'gelijk' : (r > 0 ? '+' : '−') + Math.abs(r).toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d }); };
function cadansData(alle, opAct) {
  const g = groepen().find((y) => y.id === keuze.groep);
  return perMaand(alle.filter((a) => opAct.has(a.id) && isBand(a, opAct.get(a.id)) === keuze.band).map((a) => ({ date: a.date, stukken: stukVan(a, opAct.get(a.id), g.tempo) })));
}
function cadansHtml(m) {
  const knop = (naam, w, aan, t) => `<button class="chip" type="button" data-${naam}="${w}" aria-pressed="${aan}">${t}</button>`;
  const goed = m.filter((x) => x.genoeg);
  return `<section class="card" id="cadans"><h2>Cadans en staplengte</h2>
    <p class="muted">Vergelijkt alleen stukken van 2 minuten met bijna hetzelfde tempo (hooguit 5 seconden per km verschil).</p>
    <div class="chips" role="group" aria-label="Tempogroep">${groepen().map((g) => knop('groep', g.id, g.id === keuze.groep, `${g.naam} ${fmtPace(g.tempo)}`)).join('')}</div>
    <div class="chips" role="group" aria-label="Ondergrond">${knop('band', '0', !keuze.band, 'Buiten')}${knop('band', '1', keuze.band, 'Loopband')}</div>
    ${!m.length ? '<p class="empty">Er zijn geen stukken op dit tempo.</p>' : `
      ${goed.length > 1 ? '<h3>Stappen per minuut</h3><div class="chart" id="cdStap"></div><h3>Staplengte in meters</h3><div class="chart" id="cdLengte"></div>' : ''}
      <div class="tbl-wrap"><table><thead><tr><th>Maand</th><th class="num">Stappen/min</th><th class="num">Staplengte</th><th class="num">Stukken</th></tr></thead><tbody>
      ${m.map((x) => `<tr><td>${maandNaam(x.maand)}</td>${x.genoeg ? `<td class="num">${Math.round(x.stappen)}${x.tegen ? `<br><small>${plusMin(x.dStappen, 0)}</small>` : ''}</td><td class="num">${getal2(x.lengte)} m${x.tegen ? `<br><small>${plusMin(x.dLengte, 2)}</small>` : ''}</td>` : '<td class="num" colspan="2">te weinig</td>'}<td class="num">${x.n}<br><small>${keer(x.lopen, 'loop', 'lopen')}</small></td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">Klein eronder: het verschil met de maand ervoor. Vanaf ${MIN_STUKKEN} stukken geeft de app een getal. Er is geen ideale cadans: die verschilt per persoon en per tempo.</p>`}
    <details class="table"><summary>Tempogroepen aanpassen</summary><form id="cdForm" novalidate>
      ${groepen().map((g) => `<label class="field"><span>${g.naam}, tempo per km</span><input type="text" name="${g.id}" value="${fmtPace(g.tempo)}" placeholder="5:41"></label>`).join('')}
      <p class="form-error" id="cdErr" hidden></p><button class="btn btn-primary" type="submit">Opslaan</button></form></details></section>`;
}
function tekenCadans(m) {
  const goed = m.filter((x) => x.genoeg);
  const teken = (id, k, fmt, een) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = charts.line({ width: el.clientWidth, height: 160, label: een, fmtY: fmt, items: goed.map((x) => ({ label: MAANDEN[Number(x.maand.slice(5)) - 1], value: x[k], tip: `${maandNaam(x.maand)}: ${fmt(x[k])} ${een}, ${x.n} stukken` })) });
  };
  teken('cdStap', 'stappen', (v) => fmtKm(v, 1), 'stappen per minuut'); teken('cdLengte', 'lengte', (v) => fmtKm(v, 2), 'meter per stap');
}
function koppelCadans(view, opnieuw) {
  const vak = $('#cadans', view);
  if (!vak) return;
  vak.addEventListener('click', (e) => {
    const k = e.target.closest('[data-groep],[data-band]');
    if (!k) return;
    if (k.dataset.groep) keuze.groep = k.dataset.groep; else keuze.band = k.dataset.band === '1';
    opnieuw();
  });
  $('#cdForm', vak).addEventListener('submit', (e) => {
    e.preventDefault();
    const nieuw = {}, err = $('#cdErr', vak), mis = (t) => { err.textContent = t; err.hidden = false; };
    for (const g of GROEPEN) { const s = e.target.elements[g.id].value.trim(), v = /^\d{1,2}:[0-5]\d$/.test(s) ? parseDur(s) : null; if (!v || v < 180 || v > 720) return mis(`Vul bij ${g.naam} een tempo in zoals 5:41, tussen 3:00 en 12:00.`); nieuw[g.id] = v; }
    const l = Object.values(nieuw).sort((p, q) => p - q);
    if (l[1] - l[0] < 6 || l[2] - l[1] < 6) return mis('Laat tussen de groepen minstens 6 seconden verschil.');
    meethaal.zetMeta({ groepen: nieuw }); if (document.activeElement) document.activeElement.blur(); ui.toast('Opgeslagen'); return opnieuw();
  });
}
function cadansLoopHtml(a, x) {
  const vk = x.controle.vak;
  if (!vk || !vk.factor) return '';
  const r = groepen().map((g) => ({ g, m: gemiddelde(stukVan(a, x, g.tempo)) }));
  return `<section class="card"><h2>Cadans en staplengte</h2>${r.some((y) => y.m) ? `<div class="tbl-wrap"><table><thead><tr><th>Tempo</th><th class="num">Stappen/min</th><th class="num">Staplengte</th><th class="num">Minuten</th></tr></thead><tbody>
    ${r.filter((y) => y.m).map(({ g, m }) => `<tr><td>${g.naam} ${fmtPace(g.tempo)}</td><td class="num">${Math.round(m.stappen)}</td><td class="num">${getal2(m.lengte)} m</td><td class="num">${m.n * 2}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">Er zijn geen stukken van 2 minuten op het tempo van een van je groepen.</p>'}
    <p class="muted small">Gemiddeld over de hele loop: ${Math.round(vk.gemiddeld * vk.factor)} stappen per minuut. ${isFit(x) ? '' : 'Via Intervals.icu kan dit iets lager uitvallen dan uit een Garmin-bestand.'}</p></section>`;
}

// ---------- wat valt op ----------
function opvallend(a, x, alle, opAct) {
  const band = isBand(a, x), o = velOordeel(a, x), rest = alle.filter((b) => b.id !== a.id && opAct.has(b.id) && isBand(b, opAct.get(b.id)) === band);
  const anderen = o.kan ? rest.map((b) => velOordeel(b, opAct.get(b.id))).filter((r) => r.kan).map((r) => r.drift) : [];
  let cadans = null;
  if (!o.kan) {
    const r = groepen().map((g) => ({ g, s: stukVan(a, x, g.tempo) })).sort((p, q) => q.s.length - p.s.length)[0];
    if (r.s.length) cadans = { groep: r.g.id, stappen: gemiddelde(r.s).stappen, n: r.s.length, anderen: rest.map((b) => gemiddelde(stukVan(b, opAct.get(b.id), r.g.tempo))).filter((m) => m && m.n >= 2).map((m) => m.stappen) };
  }
  return vatSamen({ oordeel: o, controle: x.controle, anderen, cadans });
}

// ---------- export en back-up ----------
function exportCsv(alle, opAct) {
  const nl = (v, d = 1) => (v == null || !isFinite(v) ? '' : Number(v).toLocaleString('nl-NL', { maximumFractionDigits: d, useGrouping: false })), g = groepen();
  const rijen = [['Datum', 'Tijdstip', 'Ondergrond', 'Afstand (km)', 'Bron', 'Telt mee voor drift', 'Reden', 'Drift (%)', 'Tempo na 10 min (min/km)', 'Hartslag 1e helft', 'Hartslag 2e helft', 'Klimmeters', 'Temperatuur (°C)',
    'Hartslag ontbreekt (s)', 'Uitschieters (s)', 'Stops', 'Stops (s)', ...g.flatMap((y) => [`${y.naam} ${fmtPace(y.tempo)}: stappen/min`, `${y.naam}: staplengte (m)`, `${y.naam}: stukken van 2 min`]), 'Wat valt op', 'Zekerheid']];
  for (const a of [...alle].reverse()) {
    const x = opAct.get(a.id);
    if (!x || !x.controle) continue;
    const c = x.controle, o = velOordeel(a, x), h = c.maten.helften, st = c.stops.filter((s) => !s.rand), v = opvallend(a, x, alle, opAct);
    rijen.push([fmtNL(a.date), a.time || '', isBand(a, x) ? 'Loopband' : 'Buiten', nl(a.distanceKm, 2), isFit(x) ? 'Garmin-bestand' : 'Intervals.icu', o.kan ? 'ja' : 'nee', o.reden || '', o.kan ? nl(o.drift) : '', o.kan ? fmtPace(o.tempo) : '',
      o.kan ? nl(h[0].hs, 0) : '', o.kan ? nl(h[1].hs, 0) : '', nl(klim(a, x), 0), nl(temps()[a.id] ?? c.maten.temp), nl(c.ontbreekt, 0), nl(c.raar, 0), st.length, nl(st.reduce((s, y) => s + y.tot - y.van, 0), 0),
      ...g.flatMap((y) => { const m = gemiddelde(stukVan(a, x, y.tempo)); return m ? [nl(m.stappen, 0), nl(m.lengte, 2), m.n] : ['', '', 0]; }), v.zin, `${v.zeker}: ${v.reden}`]);
  }
  downloadFile(`Loopanalyse ${todayISO()}.csv`, toCSV(rijen), 'text/csv;charset=utf-8');
}
async function maakBackup() {
  const l = await opslag.alles(), met = [];
  for (const x of l) { const p = await opslag.punten(x.id); if (p) met.push({ ...x, bron: isFit(x) ? 'fit' : 'icu', punten: p }); }
  const { temps: t, grens: gr, groepen: g } = meethaal.meta();
  downloadFile(`Loopanalyse back-up ${todayISO()}.json.gz`, await backup.maak(met, { temps: t || {}, grens: gr || null, groepen: g || null }), 'application/gzip');
}
async function zetTerug(file) {
  const b = await backup.lees(await file.arrayBuffer()), bewaard = await opslag.alles();
  const p = backup.plan(b.lopen, bewaard, (id) => { const a = store.get(id); return !!a && teltMee(a); });
  await opslag.bewaarAlles(p.terug.map(({ actId, ...fit }) => ({ fit: { ...fit, controle: meet(fit.punten, fit.pauzes) }, actId, weg: bewaard.filter((x) => x.actId === actId && x.id !== fit.id).map((x) => x.id) })));
  // Wat je op dit toestel zelf hebt ingevuld gaat voor.
  const m = meethaal.meta(), i = b.instellingen, nieuw = { temps: { ...i.temps, ...(m.temps || {}) } };
  if (!m.grens && i.grens) nieuw.grens = i.grens;
  if (!m.groepen && i.groepen) nieuw.groepen = i.groepen;
  meethaal.zetMeta(nieuw); opslag.houVast();
  return `${keer(p.terug.length, 'loop', 'lopen')} teruggezet.${p.al ? ` ${p.al} stonden er al.` : ''}${p.zonder ? ` ${p.zonder} overgeslagen, omdat die loop niet in de app staat.` : ''}`;
}
let terugTekst = '';
const bewaarHtml = (n) => `<section class="card"><h2>Export en back-up</h2>
    <p>Deze gegevens staan alleen op dit toestel. Met een back-up zet je ze op een ander toestel, ook de temperaturen die je zelf invulde.</p>
    <div class="stack">${n ? '<button class="btn btn-secondary btn-big" type="button" id="lbCsv">Tabel opslaan (CSV)</button><button class="btn btn-secondary btn-big" type="button" id="lbMaak">Back-up maken</button>' : ''}
      <label class="btn btn-secondary btn-big filebtn">Back-up terugzetten<input type="file" id="lbTerug"></label></div>
    <p role="status" class="muted">${esc(terugTekst)}</p></section>`;
function koppelBewaren(view, alle, opAct, opnieuw) {
  const csv = $('#lbCsv', view), mk = $('#lbMaak', view);
  if (csv) csv.addEventListener('click', () => exportCsv(alle, opAct));
  if (mk) mk.addEventListener('click', async () => {
    mk.disabled = true; mk.textContent = 'Bezig…';
    try { await maakBackup(); ui.toast('Back-up gemaakt'); } catch (e) { ui.toast('Back-up maken is niet gelukt'); }
    mk.disabled = false; mk.textContent = 'Back-up maken';
  });
  $('#lbTerug', view).addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.blur();
    if (!f) return;
    try { terugTekst = await zetTerug(f); } catch (err) { terugTekst = /back-up/.test(err.message) ? err.message : 'Terugzetten is niet gelukt. Er is niets veranderd.'; }
    ui.toast(terugTekst); opnieuw();
  });
}

/** Kaarten op de trainingspagina. */
export async function bijTraining(el, a, nogHier) {
  if (!el || !teltMee(a)) return;
  let x, opAct;
  try { const l = await opslag.alles(); if (!l.some((y) => y.actId === a.id)) return; for (let i = 0; i < l.length; i++) l[i] = await metControle(l[i]); opAct = new Map(l.map((y) => [y.actId, y])); x = opAct.get(a.id); } catch (e) { return; }
  if (!x || !x.controle || !nogHier() || !el.isConnected) return;
  const op = opvallend(a, x, lopen(), opAct);
  el.innerHTML = `<section class="card"><h2>Wat valt op</h2><p>${esc(op.zin)}</p><p class="muted small">Zekerheid: ${op.zeker}. Reden: ${esc(op.reden)}.</p></section>
    ${driftHtml(a, x)}${cadansLoopHtml(a, x)}<section class="card"><h2>Controle van de meting</h2><p class="muted small">Meetpunten uit ${isFit(x) ? 'je Garmin-bestand' : 'Intervals.icu'}.</p>
    <ul class="fitlijst">${bevindingen(a, x).map((b) => `<li><div class="fitkop"><b>${b.kop}</b>${b.code === 'warn' ? '<span class="pill pill-warn">Let op</span>' : ''}</div><p class="muted">${esc(b.tekst)}</p></li>`).join('')}</ul>
    ${isFit(x) ? '<p><button class="btn btn-ghost" type="button" data-los>Garmin-bestand loskoppelen</button></p>' : ''}</section>`;
  tekenLoop(a, x).catch(() => {});
  const tp = $('#drTemp', el);
  if (tp) tp.addEventListener('change', () => {
    const leeg = !tp.value.trim(), v = parseNum(tp.value);
    if (!leeg && (v == null || v < -20 || v > 45)) { ui.toast('Vul een temperatuur in tussen −20 en 45'); return; }
    const t = { ...temps() };
    if (leeg) delete t[a.id]; else t[a.id] = v;
    meethaal.zetMeta({ temps: t }); ui.toast('Opgeslagen');
  });
  const k = $('[data-los]', el);
  if (k) k.addEventListener('click', async () => {
    if (!confirm('Dit bestand loskoppelen? Je loop zelf blijft staan.')) return;
    try { await opslag.wis(x.id); } catch (err) { ui.toast('Loskoppelen is niet gelukt'); return; }
    verslag = null; ui.toast('Losgekoppeld'); ui.rerender();
  });
}
/** Stil ophalen bij het openen van de app. */
export const ophalen = () => meethaal.haal({ toon: toonOphalen }).catch(() => 0);
function toonOphalen() {
  const el = document.getElementById('fitHaal');
  if (el) el.innerHTML = haalHtml();
  if (!meethaal.staat.bezig && el && location.hash.startsWith('#/loopanalyse') && !document.querySelector('[data-kies]')) ui.rerender();
}
function haalHtml() {
  const s = meethaal.staat;
  if (!meethaal.kan()) return '<p>Log eerst in bij <a class="link" href="#/meer">Meer</a>. Daarna haalt de app de meetpunten vanzelf op.</p>';
  return `<p>De app haalt de meetpunten van je lopen vanzelf op uit Intervals.icu. Exporteren hoeft dan niet.</p>
    ${s.fout ? `<p class="form-error">${esc(s.fout)}</p>` : ''}
    ${s.bezig ? `<p class="muted">Bezig met ophalen${s.van ? `: ${s.klaar} van ${s.van}` : ''}…</p>` : '<button class="btn btn-secondary btn-big" type="button" data-haal>Nu ophalen</button>'}`;
}

export async function render(view, nogHier) {
  const terug = '<a class="link back" href="#/voortgang">← Voortgang</a><h1>Loopanalyse</h1>';
  let bewaard;
  try {
    bewaard = await opslag.alles();
    if (nogHier() && bewaard.some((x) => !x.controle || x.controle.v !== VERSIE)) view.innerHTML = terug + '<section class="card"><p>Je lopen worden doorgerekend. Dit duurt even…</p></section>';
    for (let i = 0; i < bewaard.length; i++) bewaard[i] = await metControle(bewaard[i]); } catch (e) {
    if (nogHier()) view.innerHTML = terug + '<section class="card"><p>De opslag op dit toestel is niet te openen. Misschien staat je browser in een privévenster.</p></section>';
    return;
  }
  if (!nogHier()) return;
  const alle = lopen(), opAct = new Map(bewaard.map((x) => [x.actId, x])), met = alle.filter((a) => opAct.has(a.id)), zonder = alle.filter((a) => !opAct.has(a.id));
  const uitFit = met.filter((a) => isFit(opAct.get(a.id))).length;
  const trend = trendData(alle, opAct), cadans = cadansData(alle, opAct);
  view.innerHTML = `${terug}
    ${met.length ? trendHtml(trend) + cadansHtml(cadans) : ''}
    <section class="card"><h2>Automatisch ophalen</h2><div id="fitHaal" aria-live="polite">${haalHtml()}</div></section>
    <section class="card"><h2>Garmin-bestand inlezen</h2>
      <p>Dit hoeft alleen voor lopen die niet vanzelf binnenkomen. Kies één of meer bestanden uit Garmin Connect. Een zip mag ook. Een bestand gaat voor op Intervals.icu.</p>
      <label class="btn btn-secondary btn-big filebtn">Kies bestanden<input type="file" id="fitFiles" multiple ${bezig ? 'disabled' : ''}></label>
      <p class="muted small">De meetpunten blijven op dit toestel. Je route wordt niet overgenomen. Je lopen, schema en prognose veranderen niet.</p>
      <details class="table"><summary>Hoe kom ik aan deze bestanden?</summary><ol class="steps">
        <li>Open <b>connect.garmin.com</b> op de computer en open een loop.</li>
        <li>Klik rechtsboven op het tandwiel of de drie puntjes.</li>
        <li>Kies het originele bestand exporteren. Kies geen CSV, TCX of GPX.</li></ol></details></section>
    <div aria-live="polite">${verslagHtml()}</div>
    <section class="card"><h2>Je lopen</h2><p>Met meetpunten: <b>${met.length} van ${alle.length}</b>. Dit zijn je lopen vanaf augustus 2026 en vanaf 2 km.</p>
      ${met.length ? `<p class="muted small">${met.length - uitFit} via Intervals.icu, ${uitFit} via een Garmin-bestand.</p>` : ''}
      ${met.length ? `<details class="table"><summary>Bekijk de controle per loop</summary><ul class="fitlijst">${met.map((a) => {
    const b = bevindingen(a, opAct.get(a.id)), let_op = b.some((y) => y.code === 'warn');
    return `<li><a class="fitrij" href="#/training/${encodeURIComponent(a.id)}"><span class="fitkop"><b>${esc(loopTekst(a))}</b><span class="pill pill-${let_op ? 'warn' : 'good'}">${let_op ? 'Let op' : 'Goed'}</span></span><small class="muted">${esc(b.map((y) => y.kort).filter(Boolean).join(' · ') || 'niets bijzonders')}</small></a></li>`;
  }).join('')}</ul></details>` : ''}
      ${zonder.length ? `<details class="table"><summary>Zonder meetpunten (${zonder.length})</summary><ul class="fitlijst">${zonder.map((a) => `<li>${esc(loopTekst(a))}</li>`).join('')}</ul></details>` : ''}</section>
    ${bewaarHtml(met.length)}`;
  tekenTrend(trend); tekenCadans(cadans);
  const opnieuw = () => { const y = window.scrollY; view.dataset.y = y; ui.rerender(); };
  if (view.dataset.y) { window.scrollTo(0, Number(view.dataset.y)); delete view.dataset.y; }
  koppelCadans(view, opnieuw); koppelBewaren(view, alle, opAct, opnieuw);
  const gr = $('#drGrens', view);
  if (gr) gr.addEventListener('change', () => { meethaal.zetMeta({ grens: Number(gr.value) }); gr.blur(); opnieuw(); });
  const mislukt = (e) => ui.toast('Opslaan is niet gelukt' + (e && e.name === 'QuotaExceededError' ? ': de opslag is vol' : ''));
  $('#fitHaal', view).addEventListener('click', (e) => { if (e.target.closest('[data-haal]')) meethaal.haal({ nu: true, toon: toonOphalen }).then((n) => ui.toast(n ? `${keer(n, 'loop', 'lopen')} opgehaald` : meethaal.staat.fout ? 'Ophalen is niet gelukt' : 'Geen nieuwe meetpunten')); });
  $('#fitFiles', view).addEventListener('change', (e) => { const l = [...e.target.files]; e.target.blur(); if (l.length) lees(l); });
  view.querySelectorAll('[data-koppel]').forEach((k) => k.addEventListener('click', async () => {
    const r = verslag[k.dataset.koppel], a = store.get($(`[data-kies="${k.dataset.koppel}"]`, view).value);
    if (!a) { ui.toast('Kies eerst een loop'); return; }
    k.disabled = true;
    try { await leg(r.fit, a.id); } catch (err) { k.disabled = false; mislukt(err); return; }
    Object.assign(r, { status: 'gekoppeld', act: a });
    // Deze loop is nu bezet, dus ook niet meer te kiezen bij de andere bestanden.
    verslag.forEach((x) => { if (x.status === 'kies') x.opties = x.opties.filter((o) => o.id !== a.id); });
    opnieuw();
  }));
  view.querySelectorAll('[data-over]').forEach((k) => k.addEventListener('click', () => { verslag[k.dataset.over].status = 'over'; opnieuw(); }));
}

async function lees(bestanden) {
  if (bezig) return;
  const toon = () => { if (location.hash.startsWith('#/loopanalyse')) ui.rerender(); };
  bezig = 'Bestanden lezen…'; verslag = null; toon();
  const rijen = [];
  try {
    for (const file of bestanden) {
      let delen;
      try { delen = await uitpakken(file.name, await file.arrayBuffer()); } catch (e) { rijen.push({ naam: file.name, status: 'fout', reden: e.message }); continue; }
      for (const d of delen) {
        try { rijen.push({ naam: d.naam, fit: leesFit(d.bytes) }); } catch (e) { rijen.push({ naam: d.naam, status: 'fout', reden: e.message }); }
      }
    }
    const goed = rijen.filter((r) => r.fit);
    koppel(goed.map((r) => r.fit), store.all('act'), (await opslag.alles()).filter(isFit)).forEach((u, i) => Object.assign(goed[i], u));
    for (const r of goed) {
      if (r.status !== 'gekoppeld') continue;
      try { await leg(r.fit, r.act.id); } catch (e) { r.status = 'fout'; r.reden = e && e.name === 'QuotaExceededError' ? 'De opslag van dit toestel is vol.' : 'Opslaan is niet gelukt.'; }
    }
    if (goed.length) opslag.houVast();
    verslag = rijen;
  } catch (e) { ui.toast('Inlezen is niet gelukt'); }
  bezig = ''; toon();
}
