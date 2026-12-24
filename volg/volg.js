// Supporterskaart: volgt de loper met een geheime link. Zonder inlog, en zonder iets te bewaren.
import * as g from './geo.js';
import * as K from './kaart.js';

const { esc, km, klok, tempoTekst } = g;
const $ = (s) => document.querySelector(s);
const API = 'https://ijjfyxqhvdodpxhrvntm.supabase.co/rest/v1/rpc/hl_volg';
const SLEUTEL = 'sb_publishable_MA9LoY4p1CAiubU6paW1QA_d4SZmEp_';

let token = location.hash.slice(1), s = null, metingen = [], laatsteId = 0, verschil = 0, gelukt = 0, netFout = false;
let map = null, loper = null, contact = null, volg = true, eind = false, klok1 = null;
const nu = () => Date.now() + verschil;

async function haal() {
  if (eind || document.hidden) return;
  const mijn = token;
  try {
    const r = await fetch(API, { method: 'POST', headers: { apikey: SLEUTEL, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: mijn, p_na: s ? laatsteId : 0 }), signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(); if (mijn !== token) return;
    netFout = false; gelukt = Date.now();
    if (j.status !== 'actief') { klaar(j); return; }
    verschil = Date.parse(j.nu) - Date.now();
    const eerste = !s; s = { ...(s || {}), ...j };
    for (const [id, t, lat, lon] of j.punten) { if (id > laatsteId) { laatsteId = id; metingen.push({ t, lat, lon }); } }
    metingen.sort((a, b) => a.t - b.t);   // punten uit de wachtrij kunnen later binnenkomen
    if (eerste) begin();
  } catch (e) { netFout = true; }
  teken();
}

function klaar(j) {
  eind = true; clearInterval(klok1); map?.remove(); map = null;
  $('#kaartvak').hidden = true; $('#lijsten').innerHTML = '';
  $('#titel').textContent = j.loper ? `${j.loper} volgen` : 'Supporterskaart'; $('#onder').textContent = j.naam || '';
  const el = $('#stand'); el.className = j.status === 'finish' ? 'live' : '';
  el.innerHTML = j.status === 'finish' ? `<b>🎉 ${esc(j.loper)} is gefinisht!</b><p>Om ${klok(Date.parse(j.op))}. Het delen is vanzelf gestopt.</p>`
    : j.status === 'gestopt' ? `<b>Het delen is gestopt</b><p>${esc(j.loper)} deelt de locatie niet meer sinds ${klok(Date.parse(j.op))}.</p>`
    : '<b>Deze link werkt niet (meer)</b><p>Vraag om een nieuwe link.</p>';
}

/** Parcours: stukken (zonder de verborgen delen) en alles achter elkaar om mee te rekenen. */
let p = null, lengte = 0;
async function begin() {
  document.title = `${s.loper} volgen`;
  $('#titel').textContent = `${s.loper} volgen`; $('#onder').textContent = s.naam;
  if (s.parcours?.delen?.length) { p = s.parcours.delen.flat(); lengte = s.parcours.lengte; }
  $('#kaartvak').hidden = false;
  try {
    const m = await K.maakKaart($('#kaart')); if (eind) { m.remove(); return; } map = m;
    if (p) {
      K.lijn(map, 'route', s.parcours.delen);
      if (p[0][2] < 30) K.speld(map, p[0][0], p[0][1], { tekst: 'S', soort: 'start', titel: 'Start' });
      const f = p[p.length - 1]; if (lengte - f[2] < 30) K.speld(map, f[0], f[1], { tekst: 'F', soort: 'finish', titel: 'Finish' });
      K.passend(map, p);
    } else K.lijn(map, 'spoor', [], { kleur: '#2D6CDF', breedte: 4, rand: false });
    s.plekken.forEach((q, i) => { if (q.naam !== 'Finish') K.speld(map, q.lat, q.lon, { tekst: String(i + 1), titel: q.naam }); });
    ['dragstart', 'zoomstart'].forEach((e) => map.on(e, (x) => { if (x.originalEvent) { volg = false; $('#volgknop').hidden = false; } }));
    teken();
  } catch (e) { $('#kaart').innerHTML = `<p style="padding:16px">${esc(e.message)} De tijden hieronder werken wel.</p>`; }
}
$('#volgknop').onclick = () => { volg = true; $('#volgknop').hidden = true; teken(); if (map && loper) map.easeTo({ center: loper.getLngLat(), zoom: Math.max(map.getZoom(), 14) }); };

function teken() {
  if (eind) return;
  const el = $('#stand');
  if (!s) { if (netFout) el.innerHTML = '<b>Geen verbinding</b><p>Ik probeer het steeds opnieuw.</p>'; return; }
  const n = nu(), start = Date.parse(s.start_op), laatst = metingen[metingen.length - 1];
  const contactOp = s.laatst_op ? Date.parse(s.laatst_op) : null;
  const reeks = p ? g.volgParcours(p, metingen, start, s.tempo_s) : [];
  const st = p ? g.stand(p, reeks, n, start, s.tempo_s, laatst ? Math.min(laatst.t, contactOp ?? laatst.t) : null)
    : { soort: !laatst ? (n < start ? 'wacht' : 'oud') : n - laatst.t <= g.LIVE_MS ? 'live' : 'oud', d: null };
  // Wel een verse meting, maar niet op het parcours (omgelopen of verkeerd gelopen): gewoon live tonen.
  const ernaast = p && laatst && n >= start && st.soort !== 'live' && n - laatst.t <= g.LIVE_MS;
  if (ernaast) st.soort = 'live';
  // Als deze pagina zelf geen internet heeft, weten we het ook niet zeker.
  const eigen = netFout ? `<p class="haast">Jij hebt zelf geen verbinding (laatste gegevens: ${g.geleden(Date.now() - gelukt)}).</p>` : '';
  const wanneer = laatst ? `Laatste contact: <strong>${klok(laatst.t, true)}</strong> (${g.geleden(n - laatst.t)})` : 'Nog geen contact gehad met de telefoon.';
  const waar = st.d != null && lengte ? `Bij <strong>${km(st.d)} km</strong> van ${km(lengte)} · tempo ${tempoTekst(st.tempo)} per km` : '';
  const verborgen = s.verborgen ? '<p>De loper is bij een verborgen plek. De positie wordt daar niet gedeeld.</p>' : '';
  const accu = s.accu != null && s.accu <= 15 ? `<p>🪫 De telefoon van de loper heeft nog ${s.accu}% accu.</p>` : '';
  const kop = { wacht: `Start om ${klok(start)}`, live: '● Live', schatting: '◌ Schatting, geen live positie', oud: p ? '◌ Al lang geen contact, onzekere schatting' : '◌ Geen live positie' }[st.soort];
  el.className = st.soort === 'wacht' ? '' : st.soort;
  el.innerHTML = `<b>${kop}</b>${st.soort === 'wacht' ? `<p>Nog ${Math.max(1, Math.ceil((start - n) / 60000))} min. De pagina ververst vanzelf.</p>` : `${waar ? `<p>${waar}</p>` : ''}<p>${wanneer}</p>`}${verborgen}${accu}${ernaast ? '<p>De loper is nu niet op het parcours. De afstand en tijden zijn geschat.</p>' : ''}${eigen}`;
  tekenKaart(st, laatst, reeks);
  tekenLijsten(st, reeks, start, n);
}

function tekenKaart(st, laatst, reeks) {
  if (!map) return;
  let plek = null;
  // Live en op het parcours: de echte meting. Anders de berekende plek op het parcours.
  if (st.soort === 'live' && laatst) plek = [laatst.lat, laatst.lon];
  else if (p && st.soort !== 'wacht') plek = g.plekOp(p, st.d);
  else if (!p && laatst) plek = [laatst.lat, laatst.lon];
  if (plek) {
    const naam = { live: 'Live positie', schatting: 'Geschatte positie', oud: 'Onzekere positie' }[st.soort] || '';
    if (!loper) { loper = K.speld(map, plek[0], plek[1], { tekst: '🏃', soort: 'loper' }); }
    const e = loper.getElement(); e.classList.toggle('schatting', st.soort === 'schatting'); e.classList.toggle('oud', st.soort === 'oud'); e.title = naam; e.setAttribute('aria-label', naam);
    loper.setLngLat([plek[1], plek[0]]);
    if (volg && (!p || st.soort !== 'wacht') && !map.getBounds().contains([plek[1], plek[0]])) map.easeTo({ center: [plek[1], plek[0]] });
    if (volg && !p && map.getZoom() < 12) map.jumpTo({ center: [plek[1], plek[0]], zoom: 14 });
  }
  // Bij een schatting ook laten zien waar het laatste contact echt was.
  const toon = laatst && p && (st.soort === 'schatting' || st.soort === 'oud');
  if (toon) { if (!contact) contact = K.speld(map, laatst.lat, laatst.lon, { soort: 'contact', titel: 'Laatste contact' }); contact.setLngLat([laatst.lon, laatst.lat]); }
  else if (contact) { contact.remove(); contact = null; }
  if (p) {
    const d = reeks.length ? reeks[reeks.length - 1].d : 0;
    K.lijn(map, 'gelopen', s.parcours.delen.map((x) => g.stuk(x, x[0][2], Math.min(d, x[x.length - 1][2]))).filter((x) => x.length > 1), { kleur: '#14733A', breedte: 5, rand: false });
  } else K.lijn(map, 'spoor', [metingen.map((m) => [m.lat, m.lon])], { kleur: '#2D6CDF', breedte: 4, rand: false });
}

let vorigeHtml = '';
function tekenLijsten(st, reeks, start, n) {
  if (!p) return;
  let h = '';
  const tijd = (d) => g.doorkomst(d, reeks, start, s.tempo_s);
  if (s.plekken.length) {
    h += '<section><h2>Kijkplekken</h2>' + s.plekken.map((q, i) => {
      const t = tijd(q.d), min = Math.round((t.t - n) / 60000), weg = i ? t.t - (q.reis + 300) * 1000 : null;
      return `<div class="plek"><b>${i + 1}. ${esc(q.naam)}</b> · ${t.geweest ? 'geweest om' : 'rond'} <strong>${klok(t.t)}</strong>${t.geweest ? '' : min > 0 ? ` (over ${min} min)` : ' (nu ongeveer)'}<p>${esc(q.adres)}</p>
        ${i && !t.geweest ? `<p class="${weg < n ? 'haast' : 'zacht'}">Vanaf plek ${i}: ${Math.max(1, Math.round(q.reis / 60))} min ${q.vervoer === 'fiets' ? 'fietsen' : 'lopen'}. ${weg < n ? 'Ga nu, of sla deze plek over' : 'Vertrek uiterlijk om ' + klok(weg)}.</p>` : ''}
        ${t.geweest ? '' : `<a class="k" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination=${+q.lat},${+q.lon}&amp;travelmode=${q.vervoer === 'fiets' ? 'bicycling' : 'walking'}">Route hierheen</a>`}</div>`;
    }).join('') + '</section>';
  }
  h += `<section><h2>Doorkomsttijden</h2><table><tr><th>Punt</th><th class="r">Tijd</th></tr>${g.kmPunten(lengte).map((q) => { const t = tijd(q.d); return `<tr class="${t.geweest ? 'geweest' : ''} ${q.naam === 'Finish' ? 'fin' : ''}"><td>${esc(q.naam)}${t.geweest ? ' ✓' : ''}</td><td class="r">${t.geweest ? '' : '± '}${klok(t.t)}</td></tr>`; }).join('')}</table>
    <p class="zacht">Met ± is een verwachting: eerst volgens het streeftempo, onderweg steeds meer volgens het echte tempo.</p></section>`;
  if (h !== vorigeHtml) { vorigeHtml = h; $('#lijsten').innerHTML = h; }
}

if (!/^[0-9a-f]{48}$/.test(token)) klaar({ status: 'onbekend' });
else {
  haal(); setInterval(haal, 15000); klok1 = setInterval(teken, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) haal(); });
}
addEventListener('hashchange', () => location.reload());
