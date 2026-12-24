// Routekaart: alle gelopen routes over elkaar, en de route bij één training. GPS-sporen komen uit Intervals.icu.
import * as store from './store.js';
import * as sync from './sync.js';
import { koppelOud } from './koppeling.js';
import { fmtDate, fmtKm, esc } from './util.js';

const icuId = (a) => (a.extId && a.extId.startsWith('icu-') ? a.extId.slice(4) : null);
const sporen = new Map();            // id → [[lat, lon], ...] (leeg = geen GPS)
let bewaard = null, geladen = false; // rondjes en parcoursen uit de locatie-app
let gekoppeld = false;              // oude lopen al gezocht in Intervals.icu (één keer per bezoek)
let periode = 'jaar', afstand = 'alles', eigen = false;
const PERIODE = [['4w', '4 weken'], ['schema', 'Dit schema'], ['jaar', 'Dit jaar'], ['alles', 'Alles']];
const AFSTAND = [['alles', 'Elke afstand', 0, 999], ['kort', 'Tot 8 km', 0, 8], ['midden', '8–16 km', 8, 16], ['lang', 'Vanaf 16 km', 16, 999]];

/** 'Encoded polyline' met 5 decimalen. */
export function uitpakken(s) {
  const p = []; let i = 0, a = 0, b = 0;
  const een = () => { let r = 0, v = 0, c; do { c = s.charCodeAt(i++) - 63; r |= (c & 0x1f) << v; v += 5; } while (c >= 0x20); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { a += een(); b += een(); p.push([a / 1e5, b / 1e5]); }
  return p;
}
const neem = (rijen) => rijen.forEach((r) => sporen.set(r.id, uitpakken(r.lijn || '')));

async function haalBewaard() {
  if (geladen) return;
  for (let van = 0; ; van += 1000) {
    const r = await sync.rest(`hl_sporen?select=id,lijn&order=id&limit=1000&offset=${van}`);
    neem(r); if (r.length < 1000) break;
  }
  bewaard = await sync.rest('hl_routes?select=id,naam,soort,meters,punten&order=gemaakt_op.desc').catch(() => []);
  geladen = true;
}
/** Haalt ontbrekende sporen op, in groepjes. nog() geeft false als de pagina weg is. Geeft het aantal mislukte terug. */
async function haalNieuw(ids, nog, stap) {
  const rij = ids.filter((x) => !sporen.has(x)); let mis = 0;
  for (let i = 0; i < rij.length && nog(); i += 6) {
    stap(i, rij.length);
    const r = await sync.fn('sporen', { ids: rij.slice(i, i + 6) });
    neem(r.sporen || []); mis += (r.mis || []).length;
  }
  return mis;
}

let kaartlib = null;
function laadKaart() {
  if (!kaartlib) {
    kaartlib = (async () => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'volg/lib/maplibre-gl.css'; document.head.append(css);
      await new Promise((ok, fout) => { const s = document.createElement('script'); s.src = 'volg/lib/maplibre-gl.js'; s.onload = ok; s.onerror = () => fout(new Error('De kaart kan niet laden zonder internet.')); document.head.append(s); });
      return import('../volg/kaart.js');
    })().catch((e) => { kaartlib = null; throw e; });
  }
  return kaartlib;
}

// ---------- alle routes ----------
const lopen = () => store.all('act').filter((a) => a.category === 'run' && !a.indoor);
function gekozen(start) {
  const d = new Date(); let van = '';
  if (periode === '4w') { d.setDate(d.getDate() - 28); van = d.toLocaleDateString('sv'); }
  else if (periode === 'jaar') van = d.getFullYear() + '-01-01';
  else if (periode === 'schema') van = start;
  const [, , lo, hi] = AFSTAND.find((x) => x[0] === afstand);
  return lopen().filter((a) => a.date >= van && (a.distanceKm || 0) >= lo && (a.distanceKm || 0) < hi).sort((a, b) => (a.date < b.date ? 1 : -1));
}
/** Kader om de meeste lopen: één loop op vakantie mag de kaart niet uitzoomen tot heel Europa. */
export function kader(lijnen) {
  const m = lijnen.map((p) => p[0]); if (!m.length) return [];
  const mid = (i) => m.map((q) => q[i]).sort((a, b) => a - b)[m.length >> 1], a = mid(0), b = mid(1);
  const dicht = lijnen.filter((p) => Math.abs(p[0][0] - a) < 0.35 && Math.abs(p[0][1] - b) < 0.55);
  return (dicht.length ? dicht : lijnen).flat();
}

let open = null;                     // er is steeds maar één kaart tegelijk nodig
const wissel = (m) => { try { open?.remove(); } catch (e) { /* al weg */ } open = m; };

export async function render(view, start, opPagina) {
  const chip = (soort, v, l, aan) => `<button class="chip" type="button" data-${soort}="${v}" aria-pressed="${aan}">${l}</button>`;
  view.innerHTML = `<a class="link back" href="#/trainingen">← Trainingen</a><h1>Mijn routes</h1>
    <div class="chips" role="group" aria-label="Periode">${PERIODE.map(([v, l]) => chip('p', v, l, periode === v)).join('')}</div>
    <div class="chips" role="group" aria-label="Afstand">${AFSTAND.map(([v, l]) => chip('a', v, l, afstand === v)).join('')}</div>
    <div class="chips" id="rtEigen" hidden>${chip('e', '1', 'Bewaarde rondjes en parcours', eigen)}</div>
    <p class="muted" id="rtInfo" role="status">Routes laden…</p>
    <div class="rtkaart" id="rtKaart"></div>
    <p class="muted small">Hoe voller de kleur, hoe vaker je daar liep. Tik op een route om te zien welke training het was.</p>
    <section class="card" id="rtTik" hidden></section>
    <section class="card" id="rtMist" hidden></section>`;
  const $ = (s) => view.querySelector(s), info = $('#rtInfo'), vak = $('#rtKaart');
  const nog = () => vak.isConnected && opPagina();
  if (!sync.loggedIn()) { info.innerHTML = 'Log eerst in bij <a class="link" href="#/meer">Meer</a> om je routes te zien.'; $('#rtKaart').hidden = true; return; }
  let map = null, K = null, eerste = true, bezig = '', zelf = false; // zelf: de kaart is met de hand verschoven
  const teken = (passen) => {
    const lijst = gekozen(start), met = lijst.filter((a) => (sporen.get(icuId(a)) || []).length > 1);
    const km = met.reduce((t, a) => t + (a.distanceKm || 0), 0);
    info.textContent = bezig || (met.length ? `${met.length} ${met.length === 1 ? 'route' : 'routes'}, samen ${fmtKm(km, 0)} km.` : 'Geen routes met GPS in deze keuze.');
    // Pas na het zoeken weten we zeker welke lopen geen route hebben.
    const mist = $('#rtMist'), n = gekoppeld ? lijst.filter((a) => !icuId(a)).length : 0;
    mist.hidden = !n || !!bezig;
    if (n) mist.innerHTML = `<h2>${n} ${n === 1 ? 'loop' : 'lopen'} zonder route</h2>
      <p>Deze ${n === 1 ? 'training komt' : 'trainingen komen'} uit een Garmin-CSV of zijn met de hand ingevoerd, dus zonder GPS. In Intervals.icu is er geen passende loop bij gevonden. Zo haal je oude routes alsnog op:</p>
      <ol class="steps"><li>Vraag bij <a class="link" href="https://www.garmin.com/account/datamanagement/exportdata/" target="_blank" rel="noopener">Garmin</a> een export van je gegevens aan. Je krijgt later een mail met een downloadlink.</li>
      <li>Kopieer die link en plak hem bij <a class="link" href="https://intervals.icu/settings" target="_blank" rel="noopener">Intervals.icu</a> in de instellingen, bij <b>Import All Garmin Data</b>.</li>
      <li>Open daarna deze pagina opnieuw. De routes komen er dan vanzelf bij.</li></ol>`;
    if (!map) return;
    const lijnen = met.map((a) => sporen.get(icuId(a)));
    map.getSource('lopen').setData({ type: 'FeatureCollection', features: met.map((a, i) => ({ type: 'Feature', properties: { id: a.id }, geometry: { type: 'LineString', coordinates: lijnen[i].map((q) => [q[1], q[0]]) } })) });
    K.lijn(map, 'eigen', eigen ? (bewaard || []).map((r) => r.punten) : [], { breedte: 3 });
    if (passen && !zelf && lijnen.length) K.passend(map, kader(lijnen), 24);
  };
  view.querySelectorAll('.chip').forEach((b) => { b.onclick = () => {
    if (b.dataset.p) periode = b.dataset.p; else if (b.dataset.a) afstand = b.dataset.a; else eigen = !eigen;
    view.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.p ? c.dataset.p === periode : c.dataset.a ? c.dataset.a === afstand : eigen)));
    zelf = false; $('#rtTik').hidden = true; if (map) map.setFilter('gekozen', ['==', ['get', 'id'], '']);
    teken(!b.dataset.e);
  }; });
  const kaart = laadKaart().then(async (k) => {
    const m = await k.maakKaart($('#rtKaart')); if (!nog()) { m.remove(); return; }
    wissel(m); K = k; map = m;
    const layout = { 'line-join': 'round', 'line-cap': 'round' };
    map.addSource('lopen', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'lopen', type: 'line', source: 'lopen', layout, paint: { 'line-color': '#B3261E', 'line-opacity': 0.32, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2, 14, 5] } });
    map.addLayer({ id: 'gekozen', type: 'line', source: 'lopen', layout, filter: ['==', ['get', 'id'], ''], paint: { 'line-color': '#0B1F3A', 'line-width': 5 } });
    map.on('movestart', (e) => { if (e.originalEvent) zelf = true; });
    map.on('click', (e) => {
      const { x, y } = e.point, raak = [...new Set(map.queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ['lopen'] }).map((f) => f.properties.id))];
      const a = raak.map((id) => store.get(id)).filter(Boolean).sort((p, q) => (p.date < q.date ? 1 : -1)), el = $('#rtTik'); if (!el) return;
      map.setFilter('gekozen', ['==', ['get', 'id'], a.length ? a[0].id : '']);
      el.hidden = !a.length;
      el.innerHTML = a.length ? `<h2>${a.length === 1 ? 'Deze training' : `${a.length} trainingen op deze plek`}</h2>${a.slice(0, 6).map((r) => `<p><a class="link" href="#/training/${encodeURIComponent(r.id)}">${esc(fmtDate(r.date, { year: true }))} · ${fmtKm(r.distanceKm, 1)} km</a></p>`).join('')}` : '';
    });
    teken(eerste); eerste = false;
  }).catch((e) => { const el = $('#rtKaart'); if (el) el.innerHTML = `<p class="muted" style="padding:16px">${esc(e.message)}</p>`; });
  try {
    await haalBewaard(); if (!nog()) return;
    if (bewaard.length) $('#rtEigen').hidden = false;
    teken(true);
    // Nieuwste eerst, zodat je meteen iets ziet.
    let koppelfout = '';
    if (!gekoppeld) {
      bezig = 'Oude trainingen zoeken in Intervals.icu…'; teken(false);
      try { await koppelOud(); gekoppeld = true; } catch (e) { koppelfout = ' Oude trainingen zoeken lukte niet: ' + e.message; }
      bezig = ''; if (!nog()) return;
    }
    const ids = lopen().filter(icuId).sort((a, b) => (a.date < b.date ? 1 : -1)).map(icuId);
    const mis = await haalNieuw(ids, nog, (i, n) => { bezig = `Routes ophalen: ${i} van ${n}…`; teken(true); });
    bezig = ''; if (!nog()) return;
    teken(true); await kaart; if (!nog()) return;
    info.textContent += koppelfout;
    if (mis) info.textContent += ` ${mis} ${mis === 1 ? 'route kon' : 'routes konden'} niet worden opgehaald; dat gaat de volgende keer opnieuw.`;
  } catch (e) { bezig = ''; if (nog()) { teken(false); info.textContent = (sporen.size ? info.textContent + ' ' : '') + 'Ophalen lukte niet: ' + e.message; } }
}

// ---------- route bij één training ----------
export async function bijTraining(el, a, opPagina) {
  const nog = () => el.isConnected && opPagina();
  const id = icuId(a); if (!el || !id || a.indoor || a.category !== 'run' || !sync.loggedIn()) return;
  try {
    await haalNieuw([id], nog, () => {});
    const p = sporen.get(id); if (!nog() || !p || p.length < 2) return;
    el.innerHTML = '<section class="card"><div class="card-head"><h2>Route</h2><a class="link" href="#/routes">Alle routes</a></div><div class="rtkaart klein"></div></section>';
    const K = await laadKaart(), m = await K.maakKaart(el.querySelector('.rtkaart')); if (!nog()) { m.remove(); return; }
    wissel(m); K.lijn(m, 'route', [p]);
    K.speld(m, p[0][0], p[0][1], { tekst: 'S', soort: 'start', titel: 'Start' });
    const f = p[p.length - 1]; K.speld(m, f[0], f[1], { tekst: 'F', soort: 'finish', titel: 'Finish' });
    K.passend(m, p, 28);
  } catch (e) { if (nog()) el.innerHTML = `<section class="card"><p class="muted">De route laden lukte niet: ${esc(e.message)}</p></section>`; }
}
