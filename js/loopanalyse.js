// Pagina Loopanalyse: FIT-bestanden inlezen en koppelen aan lopen die al in de app staan.
import * as store from './store.js';
import * as opslag from './loopopslag.js';
import { uitpakken, leesFit } from './fit.js';
import { koppel, teltMee } from './koppelfit.js';
import { controle, kort, schaal, VERSIE } from './meting.js';
import * as meethaal from './meethaal.js';
import { fmtDate, fmtKm, fmtDur, esc } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
let verslag = null; // [{ naam, fit?, status, act?, opties?, reden? }] van de laatste keer inlezen
let bezig = '';
export function init(ctx) { ui = ctx; }

const lopen = () => store.all('act').filter(teltMee).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
const loopTekst = (a) => `${fmtDate(a.date)}${a.time ? ' ' + a.time : ''} · ${fmtKm(a.distanceKm, 2)} km${a.indoor ? ' · loopband' : ''}`;
const fitTekst = (f) => `${fmtDate(f.date)} ${f.time} · ${fmtKm(f.afstandM / 1000, 2)} km${f.binnen ? ' · loopband' : ''}`;

export const linkHtml = () => '<a class="card cardlink" href="#/loopanalyse"><h2>Loopanalyse</h2><p class="muted">Meetpunten van je lopen ophalen en controleren →</p></a>';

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
  await opslag.bewaar({ ...fit, bron: 'fit', controle: kort(controle(fit.punten, fit.pauzes)) }, actId, weg);
}
/** Eerder ingelezen lopen krijgen de controle alsnog. */
async function metControle(x) {
  if (x.controle && x.controle.v === VERSIE) return x;
  const p = await opslag.punten(x.id);
  if (!p) return x;
  const nieuw = { ...x, controle: kort(controle(p, x.pauzes)) };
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
  if (a.indoor || x.binnen) {
    const s = schaal(a, x), m = `Het horloge mat ${fmtKm(s.gemeten / 1000, 2)} km, bij je loop staat ${fmtKm(s.doel / 1000, 2)} km.`;
    uit.push({
      kop: 'Afstand op de loopband', code: s.raar ? 'warn' : 'good', kort: s.raar ? 'afstand wijkt veel af' : Math.abs(s.f - 1) > 0.005 ? 'afstand omgerekend' : '',
      tekst: Math.abs(s.f - 1) <= 0.005 ? m : s.raar ? `${m} Dat verschil is groot. Kijk of de afstand bij je loop klopt.` : `${m} De analyse rekent met ${fmtKm(s.doel / 1000, 2)} km.`
    });
  }
  return uit;
}
/** Kaart op de trainingspagina. */
export async function bijTraining(el, a, nogHier) {
  if (!el || !teltMee(a)) return;
  let x;
  try { x = (await opslag.alles()).find((y) => y.actId === a.id); if (x) x = await metControle(x); } catch (e) { return; }
  if (!x || !x.controle || !nogHier() || !el.isConnected) return;
  el.innerHTML = `<section class="card"><h2>Controle van de meting</h2><p class="muted small">Meetpunten uit ${isFit(x) ? 'je Garmin-bestand' : 'Intervals.icu'}.</p>
    <ul class="fitlijst">${bevindingen(a, x).map((b) => `<li><div class="fitkop"><b>${b.kop}</b>${b.code === 'warn' ? '<span class="pill pill-warn">Let op</span>' : ''}</div><p class="muted">${esc(b.tekst)}</p></li>`).join('')}</ul>
    ${isFit(x) ? '<p><button class="btn btn-ghost" type="button" data-los>Garmin-bestand loskoppelen</button></p>' : ''}</section>`;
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
  try { bewaard = await opslag.alles(); for (let i = 0; i < bewaard.length; i++) bewaard[i] = await metControle(bewaard[i]); } catch (e) {
    if (nogHier()) view.innerHTML = terug + '<section class="card"><p>De opslag op dit toestel is niet te openen. Misschien staat je browser in een privévenster.</p></section>';
    return;
  }
  if (!nogHier()) return;
  const alle = lopen(), opAct = new Map(bewaard.map((x) => [x.actId, x])), met = alle.filter((a) => opAct.has(a.id)), zonder = alle.filter((a) => !opAct.has(a.id));
  const uitFit = met.filter((a) => isFit(opAct.get(a.id))).length;
  view.innerHTML = `${terug}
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
      ${zonder.length ? `<details class="table"><summary>Zonder meetpunten (${zonder.length})</summary><ul class="fitlijst">${zonder.map((a) => `<li>${esc(loopTekst(a))}</li>`).join('')}</ul></details>` : ''}</section>`;
  const opnieuw = () => ui.rerender();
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
