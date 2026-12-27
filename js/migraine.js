// Migraine: aanvallen bijhouden, medicijndagen tellen en kijken of er een patroon is met slaap en lopen.
import * as store from './store.js';
import * as coach from './coach.js';
import { isEasyRun } from './check.js';
import { todayISO, addDays, daysBetween, fmtDate, fmtNL, fmtKm, parseNum, esc, uid, downloadFile, MAANDEN } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
export function init(ctx) { ui = ctx; }

const ERNST = { 1: 'Licht', 2: 'Matig', 3: 'Zwaar' };
const DUUR = { bezig: 'Nog bezig', 4: 'Korter dan 4 uur', 12: '4 tot 12 uur', 24: '12 tot 24 uur', 48: '1 tot 2 dagen', 72: '2 tot 3 dagen', 99: 'Langer dan 3 dagen' };
const TEKENS = { aura: 'Aura (zien of tintelen)', misselijk: 'Misselijk', licht: 'Last van licht of geluid' };
const MED = { geen: 'Geen', pijnstiller: 'Pijnstiller', triptaan: 'Triptaan', beide: 'Pijnstiller en triptaan' };
const HIELP = { ja: 'Ja', beetje: 'Beetje', nee: 'Nee' };
const OORZAAK = { stress: 'Stress', slecht: 'Slecht geslapen', uitslapen: 'Uitgeslapen', eten: 'Te weinig gegeten', drinken: 'Te weinig gedronken', alcohol: 'Alcohol', koffie: 'Koffie (meer of minder)', scherm: 'Fel licht of scherm', weer: 'Weer', training: 'Zware training' };
// Vanaf zoveel dagen per maand kunnen medicijnen zelf hoofdpijn geven.
const GRENS = { triptaan: 10, pijnstiller: 15 };

export const aanvallen = () => store.all('migraine').sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
const namen = (keys, lijst) => (keys || []).map((k) => lijst[k]).filter(Boolean).join(', ');

/** Aantal dagen met een soort medicijn in een periode. */
export function medDagen(soort, van, tot) {
  const d = new Set();
  for (const a of aanvallen()) if (a.med === soort || a.med === 'beide') for (let i = 0; i < (a.medDagen || 1); i++) { const x = addDays(a.date, i); if (x >= van && x <= tot) d.add(x); }
  return d.size;
}
const slaapVan = (date) => { const d = coach.days().find((x) => x.date === date); return d && d.sleep != null ? d.sleep : null; };

/** Zware of lange loop op de dag zelf (vóór de aanval) of de dag ervoor? */
function naZwaar(lopen, date, time) {
  return lopen.some((r) => r.date === addDays(date, -1) || (r.date === date && !(time && r.time && r.time.slice(0, 5) > time)));
}
export function patroon(today = todayISO()) {
  const l = aanvallen().filter((a) => a.date <= today);
  if (l.length < 5) return { n: l.length };
  const lopen = store.all('act').filter((a) => a.category === 'run' && (a.distanceKm >= 15 || !isEasyRun(a)));
  const eerste = l[l.length - 1].date, dagen = daysBetween(eerste, today) + 1;
  let gewoon = 0;
  for (let i = 0; i < dagen; i++) if (naZwaar(lopen, addDays(eerste, i))) gewoon++;
  const sl = l.map((a) => a.slaap ?? slaapVan(a.date)).filter((v) => v != null);
  const dat = new Set(l.map((a) => a.date));
  const rest = coach.days().filter((d) => d.sleep != null && !dat.has(d.date)).map((d) => d.sleep);
  const gem = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const tel = {};
  l.forEach((a) => (a.oorzaak || []).forEach((k) => { tel[k] = (tel[k] || 0) + 1; }));
  return { n: l.length, zwaar: l.filter((a) => naZwaar(lopen, a.date, a.time)).length, gewoon: gewoon / dagen,
    slaap: sl.length >= 3 && rest.length >= 7 ? [gem(sl), gem(rest)] : null, oorzaak: Object.entries(tel).sort((a, b) => b[1] - a[1]).slice(0, 3) };
}

function medHtml(today) {
  const van = addDays(today, -29), regels = [];
  let slecht = false;
  for (const k of ['triptaan', 'pijnstiller']) {
    const n = medDagen(k, van, today), g = GRENS[k];
    if (!n) continue;
    const code = n >= g ? 'bad' : n >= g - 3 ? 'warn' : 'good';
    if (code === 'bad') slecht = true;
    regels.push(`<p><span class="pill pill-${code}">${n} ${n === 1 ? 'dag' : 'dagen'}</span> ${MED[k].toLowerCase()} in de laatste 30 dagen. Blijf onder de ${g}.</p>`);
  }
  if (!regels.length) return '';
  return `<section class="card"><h2>Medicijnen</h2>${regels.join('')}
    <p class="${slecht ? 'note-bad' : 'muted'}">${slecht ? 'Je zit op of boven de grens. Medicijnen kunnen dan zelf hoofdpijn geven. Overleg met je huisarts; stop niet zomaar.' : 'Te vaak medicijnen gebruiken kan zelf hoofdpijn geven. Gebruik je ook pijnstillers voor iets anders? Die telt de app niet mee, maar je lichaam wel.'}</p></section>`;
}
function patroonHtml(today) {
  const p = patroon(today);
  if (!p.n) return '';
  if (p.n < 5) return `<section class="card"><h2>Patroon</h2><p class="muted">Vanaf 5 aanvallen vergelijkt de app ze met je slaap en je trainingen. Je hebt er nu ${p.n}.</p></section>`;
  const uur = (s) => fmtKm(s / 3600, 1) + ' uur';
  return `<section class="card"><h2>Patroon</h2><ul class="nudges">
    <li><b>${p.zwaar} van de ${p.n}</b> aanvallen kwamen binnen ongeveer een dag na een lange of zware loop (${Math.round(p.zwaar / p.n * 100)}%). Dat geldt voor ${Math.round(p.gewoon * 100)}% van alle dagen.</li>
    ${p.slaap ? `<li>Je sliep <b>${uur(p.slaap[0])}</b> in de nacht voor een aanval en ${uur(p.slaap[1])} in andere nachten.</li>` : ''}
    ${p.oorzaak.length ? `<li>Meest genoemd: ${p.oorzaak.map(([k, n]) => `${esc(OORZAAK[k].toLowerCase())} (${n}×)`).join(', ')}.</li>` : ''}</ul>
    <p class="muted small">Dit laat alleen zien wat samen voorkomt, niet wat de oorzaak is. Met meer aanvallen wordt het betrouwbaarder.</p></section>`;
}
function maanden(today) {
  const l = aanvallen(), uit = [];
  let [y, m] = today.split('-').map(Number);
  for (let i = 0; i < 6; i++) {
    const k = `${y}-${String(m).padStart(2, '0')}`, van = k + '-01', tot = k + '-31' < today ? k + '-31' : today;
    uit.push({ k, naam: `${MAANDEN[m - 1]} ${y}`, n: l.filter((a) => a.date.startsWith(k)).length, med: new Set([...dagenMed(van, tot)]).size });
    if (--m === 0) { m = 12; y--; }
  }
  const eerste = l.length ? l[l.length - 1].date.slice(0, 7) : '9';
  return uit.filter((x) => x.k >= eerste);
}
function* dagenMed(van, tot) {
  for (const a of aanvallen()) if (a.med && a.med !== 'geen') for (let i = 0; i < (a.medDagen || 1); i++) { const x = addDays(a.date, i); if (x >= van && x <= tot) yield x; }
}
const maandTabel = (ms) => `<table><thead><tr><th>Maand</th><th class="num">Aanvallen</th><th class="num">Dagen medicijn</th></tr></thead><tbody>${ms.map((x) => `<tr><td>${x.naam}</td><td class="num">${x.n}</td><td class="num">${x.med}</td></tr>`).join('')}</tbody></table>`;
const medTekst = (a) => (!a.med || a.med === 'geen' ? '' : `${MED[a.med]}${a.medNaam ? ` (${a.medNaam})` : ''}${a.medDagen > 1 ? `, ${a.medDagen} dagen` : ''}${a.hielp ? `, hielp: ${HIELP[a.hielp].toLowerCase()}` : ''}`);

export function render(view) {
  const today = todayISO(), l = aanvallen();
  view.innerHTML = `<a class="link back" href="#/lichaam">← Lichaam</a><h1>Migraine</h1>
    <p><button class="btn btn-primary btn-big" type="button" data-act="mig-new">Aanval noteren</button></p>
    ${l.length ? `<section class="card"><h2>Per maand</h2><div class="tbl-wrap">${maandTabel(maanden(today))}</div></section>` : '<section class="card"><p class="empty">Nog geen aanvallen genoteerd. Noteer ook oudere aanvallen als je de datum nog weet.</p></section>'}
    ${medHtml(today)}${patroonHtml(today)}
    ${l.length ? `<section class="card"><h2>Aanvallen</h2><ul class="krlijst">${l.map((a) => `<li><button type="button" class="migrij" data-act="mig-edit" data-id="${esc(a.id)}"><span><b>${esc(fmtDate(a.date, { year: true }))}${a.time ? ' ' + esc(a.time) : ''}</b><small>${esc([DUUR[a.duur], namen(a.tekens, TEKENS), medTekst(a)].filter(Boolean).join(' · '))}</small></span><span class="pill pill-${{ 1: 'good', 3: 'bad' }[a.ernst] || 'warn'}">${ERNST[a.ernst] || '–'}</span></button></li>`).join('')}</ul></section>
    <section class="card"><h2>Voor je huisarts</h2><p>Download een overzicht van al je aanvallen om te printen of mee te nemen. Heb je vaak aanvallen, dan kan je huisarts meedenken over middelen om ze te voorkomen.</p><button class="btn btn-secondary" type="button" data-act="mig-export">Overzicht downloaden</button></section>` : ''}
    <section class="card"><h2>Wanneer direct bellen?</h2><p>Bel <b>112</b> bij plotselinge, extreem hevige hoofdpijn, een scheve mond, een lamme arm of been, verwardheid of moeite met praten.</p><p>Bel je huisarts bij hoofdpijn met koorts en een stijve nek, na een val op je hoofd, of als een aanval langer dan drie dagen duurt.</p></section>`;
}
/** Kaart op het tabblad Lichaam. */
export function linkHtml() {
  const van = addDays(todayISO(), -29), n = aanvallen().filter((a) => a.date >= van).length;
  return `<a class="card cardlink" href="#/migraine"><h2>Migraine</h2><p class="muted">${aanvallen().length ? `${n} ${n === 1 ? 'aanval' : 'aanvallen'} in de laatste 30 dagen` : 'Houd je aanvallen en medicijnen bij'} →</p></a>`;
}

export function openForm(id) {
  const src = id ? store.get(id) : null;
  const nu = new Date(), tijd = String(nu.getHours()).padStart(2, '0') + ':' + String(nu.getMinutes()).padStart(2, '0');
  const a = src || { date: todayISO(), time: tijd, duur: 'bezig', ernst: 2, tekens: [], med: 'geen', medDagen: 1, oorzaak: [], note: '' };
  const seg = (name, lijst, v) => `<div class="seg" style="--n:3">${Object.entries(lijst).map(([k, t]) => `<label><input type="radio" name="${name}" value="${k}" ${String(v) === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  const chips = (name, lijst, v) => `<div class="chips">${Object.entries(lijst).map(([k, t]) => `<label class="chip"><input type="checkbox" name="${name}" value="${k}" ${(v || []).includes(k) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  const keuze = (name, lijst, v) => `<select name="${name}">${Object.entries(lijst).map(([k, t]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const laatst = aanvallen().find((x) => x.medNaam);
  ui.openSheet(`<h2>${src ? 'Aanval bijwerken' : 'Aanval noteren'}</h2><form id="migForm" novalidate>
      <div class="grid2"><label class="field"><span>Datum</span><input type="date" name="date" value="${esc(a.date)}"></label>
      <label class="field"><span>Begintijd</span><input type="time" name="time" value="${esc(a.time || '')}"></label></div>
      <fieldset class="field"><legend>Hoe erg?</legend>${seg('ernst', ERNST, a.ernst)}</fieldset>
      <label class="field"><span>Hoe lang duurde het?</span>${keuze('duur', DUUR, a.duur)}</label>
      <fieldset class="field"><legend>Verschijnselen</legend>${chips('tekens', TEKENS, a.tekens)}</fieldset>
      <label class="field"><span>Medicijn</span>${keuze('med', MED, a.med)}</label>
      <div id="migMed"><div class="grid2"><label class="field"><span>Naam</span><input type="text" name="medNaam" value="${esc(a.medNaam || (src ? '' : (laatst || {}).medNaam) || '')}"></label>
      <label class="field"><span>Op hoeveel dagen?</span><input name="medDagen" inputmode="numeric" autocomplete="off" value="${esc(a.medDagen || 1)}"></label></div>
      <fieldset class="field"><legend>Hielp het?</legend>${seg('hielp', HIELP, a.hielp)}</fieldset></div>
      <fieldset class="field"><legend>Mogelijke oorzaak</legend>${chips('oorzaak', OORZAAK, a.oorzaak)}</fieldset>
      <label class="field"><span>Notitie</span><textarea name="note" rows="2">${esc(a.note || '')}</textarea></label>
      <p class="form-error" id="migErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${src ? '<button class="btn btn-danger" type="button" id="migDel">Verwijderen</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div></form>`, (sh) => {
    const f = $('#migForm', sh), E = f.elements;
    const toon = () => { $('#migMed', sh).hidden = E.med.value === 'geen'; };
    toon(); E.med.addEventListener('change', toon);
    const gekozen = (n) => [...f.querySelectorAll(`input[name=${n}]:checked`)].map((x) => x.value);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = (m) => { const p = $('#migErr', sh); p.textContent = m; p.hidden = false; p.scrollIntoView({ block: 'center' }); };
      const date = E.date.value, geen = E.med.value === 'geen', dagen = geen ? 0 : Math.round(parseNum(E.medDagen.value) || 0);
      if (!date || date > todayISO()) return err('Kies een datum van vandaag of eerder.');
      if (!geen && !(dagen >= 1 && dagen <= 14)) return err('Vul in op hoeveel dagen je het medicijn nam, van 1 tot 14.');
      const slaap = slaapVan(date) ?? (src && src.date === date ? src.slaap : null) ?? null;
      store.put({ ...(src || {}), id: src ? src.id : 'migraine-' + uid(), kind: 'migraine', date, time: E.time.value || '', duur: E.duur.value, ernst: Number(E.ernst.value) || 2,
        tekens: gekozen('tekens'), med: E.med.value, medNaam: geen ? '' : E.medNaam.value.trim(), medDagen: dagen, hielp: geen ? null : E.hielp.value || null, oorzaak: gekozen('oorzaak'), note: E.note.value.trim(), slaap });
      ui.closeSheet(); ui.toast('Opgeslagen'); ui.rerender();
    });
    const del = $('#migDel', sh);
    if (del) del.addEventListener('click', () => { if (confirm('Deze aanval verwijderen?')) { store.remove(src.id); ui.closeSheet(); ui.toast('Verwijderd'); ui.rerender(); } });
  });
}

export function overzichtHtml(owner) {
  const l = aanvallen(), today = todayISO();
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Migraineoverzicht – ${esc(owner)}</title><style>
@page { size: A4; margin: 14mm; } body { max-width: 186mm; margin: 0 auto; padding: 6mm; color: #14232B; font: 10.5pt/1.4 "Segoe UI", Arial, sans-serif; }
h1 { font-size: 20pt; margin: 0; } h2 { font-size: 13pt; margin: 16px 0 4px; } table { border-collapse: collapse; width: 100%; font-size: 9.5pt; } th, td { text-align: left; padding: 4px; border-bottom: 1px solid #ccc; vertical-align: top; } .num { text-align: right; } tr { break-inside: avoid; }
</style></head><body><h1>Migraineoverzicht</h1><p>${esc(owner)} · ${fmtNL(today)} · ${l.length} aanvallen genoteerd</p>
<h2>Per maand</h2>${maandTabel(maanden(today))}
<p>Laatste 30 dagen: triptaan op ${medDagen('triptaan', addDays(today, -29), today)} dagen, pijnstiller op ${medDagen('pijnstiller', addDays(today, -29), today)} dagen.</p>
<h2>Aanvallen</h2><table><thead><tr><th>Datum</th><th>Ernst</th><th>Duur</th><th>Verschijnselen</th><th>Medicijn</th><th>Mogelijke oorzaak en notitie</th></tr></thead><tbody>
${l.map((a) => `<tr><td>${fmtNL(a.date)} ${esc(a.time || '')}</td><td>${ERNST[a.ernst] || ''}</td><td>${DUUR[a.duur] || ''}</td><td>${esc(namen(a.tekens, TEKENS))}</td><td>${esc(medTekst(a) || 'Geen')}</td><td>${esc([namen(a.oorzaak, OORZAAK), a.note].filter(Boolean).join('. '))}</td></tr>`).join('')}</tbody></table></body></html>`;
}
export function download(owner) { downloadFile(`Migraineoverzicht ${owner} ${todayISO()}.html`, overzichtHtml(owner), 'text/html'); }
