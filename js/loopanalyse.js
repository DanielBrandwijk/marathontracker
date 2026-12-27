// Pagina Loopanalyse: FIT-bestanden inlezen en koppelen aan lopen die al in de app staan.
import * as store from './store.js';
import * as opslag from './loopopslag.js';
import { uitpakken, leesFit } from './fit.js';
import { koppel, teltMee } from './koppelfit.js';
import { fmtDate, fmtKm, esc } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
let verslag = null; // [{ naam, fit?, status, act?, opties?, reden? }] van de laatste keer inlezen
let bezig = '';
export function init(ctx) { ui = ctx; }

const lopen = () => store.all('act').filter(teltMee).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
const loopTekst = (a) => `${fmtDate(a.date)}${a.time ? ' ' + a.time : ''} · ${fmtKm(a.distanceKm, 2)} km${a.indoor ? ' · loopband' : ''}`;
const fitTekst = (f) => `${fmtDate(f.date)} ${f.time} · ${fmtKm(f.afstandM / 1000, 2)} km${f.binnen ? ' · loopband' : ''}`;

export const linkHtml = () => '<a class="card cardlink" href="#/loopanalyse"><h2>Loopanalyse</h2><p class="muted">Garmin-bestanden inlezen en koppelen aan je lopen →</p></a>';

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

export async function render(view, nogHier) {
  const terug = '<a class="link back" href="#/voortgang">← Voortgang</a><h1>Loopanalyse</h1>';
  let bewaard;
  try { bewaard = await opslag.alles(); } catch (e) {
    if (nogHier()) view.innerHTML = terug + '<section class="card"><p>De opslag op dit toestel is niet te openen. Misschien staat je browser in een privévenster.</p></section>';
    return;
  }
  if (!nogHier()) return;
  const alle = lopen(), opAct = new Map(bewaard.map((x) => [x.actId, x])), met = alle.filter((a) => opAct.has(a.id));
  view.innerHTML = `${terug}
    <section class="card"><h2>Bestanden inlezen</h2>
      <p>Kies één of meer bestanden uit Garmin Connect. Een zip mag ook, uitpakken hoeft niet.</p>
      <label class="btn btn-primary btn-big filebtn">Kies bestanden<input type="file" id="fitFiles" multiple ${bezig ? 'disabled' : ''}></label>
      <p class="muted small">De meetpunten blijven op dit toestel. Je route wordt niet overgenomen. Je lopen, schema en prognose veranderen niet.</p>
      <details class="table"><summary>Hoe kom ik aan deze bestanden?</summary><ol class="steps">
        <li>Open <b>connect.garmin.com</b> op de computer en open een loop.</li>
        <li>Klik rechtsboven op het tandwiel of de drie puntjes.</li>
        <li>Kies het originele bestand exporteren. Kies geen CSV, TCX of GPX.</li></ol></details></section>
    <div aria-live="polite">${verslagHtml()}</div>
    <section class="card"><h2>Je lopen</h2><p>Met bestand: <b>${met.length} van ${alle.length}</b>. Dit zijn je lopen vanaf augustus 2026 en vanaf 2 km.</p>
      ${met.length ? `<details class="table"><summary>Bekijk de gekoppelde lopen</summary><ul class="fitlijst">${met.map((a) => `<li><div class="fitkop"><b>${esc(loopTekst(a))}</b><button class="btn btn-ghost" type="button" data-los="${esc(opAct.get(a.id).id)}" aria-label="Bestand loskoppelen van ${esc(loopTekst(a))}">Loskoppelen</button></div></li>`).join('')}</ul></details>` : ''}</section>`;
  const opnieuw = () => ui.rerender();
  const mislukt = (e) => ui.toast('Opslaan is niet gelukt' + (e && e.name === 'QuotaExceededError' ? ': de opslag is vol' : ''));
  $('#fitFiles', view).addEventListener('change', (e) => { const l = [...e.target.files]; e.target.blur(); if (l.length) lees(l); });
  view.querySelectorAll('[data-koppel]').forEach((k) => k.addEventListener('click', async () => {
    const r = verslag[k.dataset.koppel], a = store.get($(`[data-kies="${k.dataset.koppel}"]`, view).value);
    if (!a) { ui.toast('Kies eerst een loop'); return; }
    k.disabled = true;
    try { await opslag.bewaar(r.fit, a.id); } catch (err) { k.disabled = false; mislukt(err); return; }
    Object.assign(r, { status: 'gekoppeld', act: a });
    // Deze loop is nu bezet, dus ook niet meer te kiezen bij de andere bestanden.
    verslag.forEach((x) => { if (x.status === 'kies') x.opties = x.opties.filter((o) => o.id !== a.id); });
    opnieuw();
  }));
  view.querySelectorAll('[data-over]').forEach((k) => k.addEventListener('click', () => { verslag[k.dataset.over].status = 'over'; opnieuw(); }));
  view.querySelectorAll('[data-los]').forEach((k) => k.addEventListener('click', async () => {
    if (!confirm('Dit bestand loskoppelen? Je loop zelf blijft staan.')) return;
    try { await opslag.wis(k.dataset.los); } catch (err) { ui.toast('Loskoppelen is niet gelukt'); return; }
    verslag = null; ui.toast('Losgekoppeld'); opnieuw();
  }));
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
    koppel(goed.map((r) => r.fit), store.all('act'), await opslag.alles()).forEach((u, i) => Object.assign(goed[i], u));
    for (const r of goed) {
      if (r.status !== 'gekoppeld') continue;
      try { await opslag.bewaar(r.fit, r.act.id); } catch (e) { r.status = 'fout'; r.reden = e && e.name === 'QuotaExceededError' ? 'De opslag van dit toestel is vol.' : 'Opslaan is niet gelukt.'; }
    }
    if (goed.length) opslag.houVast();
    verslag = rijen;
  } catch (e) { ui.toast('Inlezen is niet gelukt'); }
  bezig = ''; toon();
}
