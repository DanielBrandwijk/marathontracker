// Supporterskaart: volgt de loper met een geheime link. Zonder inlog, en zonder iets te bewaren.
import * as g from './geo.js';
import * as K from './kaart.js';
import * as L from './live.js';

const { esc, klok, duur } = g;
const $ = (s) => document.querySelector(s);
const API = 'https://ijjfyxqhvdodpxhrvntm.supabase.co/rest/v1/rpc/hl_volg';
const SLEUTEL = 'sb_publishable_MA9LoY4p1CAiubU6paW1QA_d4SZmEp_';

let token = location.hash.slice(1), s = null, metingen = [], laatsteId = 0, verschil = 0, gelukt = 0, netFout = false;
let map = null, live = null, eind = false, standNu = null;
const nu = () => Date.now() + verschil;

/** Alleen vervangen wat veranderd is, anders verspringt de pagina tijdens het scrollen. */
const vorige = {};
function zet(sel, html) { if (vorige[sel] !== html) { vorige[sel] = html; $(sel).innerHTML = html; } }
function zetStand(tekst, soort = '') { const el = $('#stand'); el.hidden = !tekst; el.className = soort; if (el.textContent !== tekst) el.textContent = tekst; }

async function haal() {
  if (eind || document.hidden) return;
  const mijn = token;
  try {
    const r = await fetch(API, { method: 'POST', headers: { apikey: SLEUTEL, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: mijn, p_na: s ? laatsteId : 0 }), signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(); if (mijn !== token || eind) return;
    netFout = false; gelukt = Date.now();
    if (j.status !== 'actief') { klaar(j); return; }
    verschil = Date.parse(j.nu) - Date.now();
    const eerste = !s; s = { ...(s || {}), ...j };
    for (const [id, t, lat, lon, m] of j.punten) { if (id > laatsteId) { laatsteId = id; metingen.push({ t, lat, lon, m }); } }
    metingen.sort((a, b) => a.t - b.t);   // punten uit de wachtrij kunnen later binnenkomen
    if (eerste) begin();
  } catch (e) { netFout = true; }
  teken();
}

// ---------- voorbij: gefinisht, gestopt of een oude link ----------
function klaar(j) {
  eind = true; map?.remove(); map = live = null;
  $('#kaartvak').hidden = true; ['#bericht', '#balk', '#volgende', '#cijfers', '#lijsten'].forEach((x) => zet(x, ''));
  zetStand(''); $('#onder').textContent = j.naam || '';
  $('#voet').textContent = 'Deze link is geheim: stuur hem niet door.';
  if (j.status === 'finish') { finish(j); return; }
  $('#titel').textContent = j.loper || 'Supporterskaart';
  zet('#bericht', j.status === 'gestopt' ? `<section><h2>Het delen is gestopt</h2><p>${esc(j.loper)} deelt de locatie niet meer sinds ${klok(Date.parse(j.op))}.</p></section>`
    : '<section><h2>Deze link werkt niet (meer)</h2><p>Vraag om een nieuwe link.</p></section>');
}
function finish(j) {
  const u = L.uitslag(j), kop = $('header');
  document.title = $('#titel').textContent = `${j.loper} is gefinisht!`; kop.classList.add('finish');
  $('#onder').innerHTML = `${u.tijd > 0 ? `<span class="tijd">${duur(u.tijd)}</span><br>` : ''}${esc(j.naam)}<br>binnen om ${klok(u.op)}`;
  L.confetti(kop); zet('#cijfers', u.cijfers); zet('#lijsten', u.tijden);
}

// ---------- onderweg ----------
/** Parcours: stukken (zonder de verborgen delen) en alles achter elkaar om mee te rekenen. */
let p = null, lengte = 0;
async function begin() {
  document.title = `${s.loper} volgen`;
  $('#titel').textContent = s.loper; $('#onder').textContent = s.naam;
  if (s.parcours?.delen?.length) { p = s.parcours.delen.flat(); lengte = s.parcours.lengte; }
  $('#kaartvak').hidden = false;
  try {
    const m = await K.maakKaart($('#kaart')); if (eind) { m.remove(); return; } map = m;
    live = new L.LiveKaart(m, { p, delen: p && s.parcours.delen, lengte, plekken: s.plekken }, $('#volgknop'));
    teken();
  } catch (e) { if (!eind) $('#kaart').innerHTML = `<p class="kaartfout">${esc(e.message)} De tijden werken wel.</p>`; }
}

function teken() {
  if (eind) return;
  if (!s) { if (netFout) zetStand('Geen verbinding. Ik probeer het steeds opnieuw.', 'oud'); return; }
  const n = nu(), start = Date.parse(s.start_op), totaal = lengte || s.doel_m || 0;
  const st = L.bereken({ p, lengte: totaal, metingen, start, tempo: s.tempo_s, nu: n }), wacht = st.soort === 'wacht';
  standNu = wacht ? null : st;
  zetStand(L.standTekst(st), st.soort);
  // Als deze pagina zelf geen internet heeft, weten we het ook niet zeker.
  zet('#bericht', L.berichtHtml(st, s, netFout ? `Jij hebt zelf geen verbinding (laatste gegevens: ${g.geleden(Date.now() - gelukt)}).` : ''));
  const plekken = L.rekenPlekken(st, s.plekken);
  zet('#balk', L.balkHtml(st, plekken));
  zet('#volgende', L.volgendeHtml(st, plekken, routeKnop));
  zet('#cijfers', wacht ? '' : L.cijfersHtml(st));
  live?.teken(st, metingen);
  zet('#lijsten', `${L.plekkenHtml(plekken, routeKnop)}<section>${L.tijdenHtml(st)}</section>`);
}
const routeKnop = (q, soort) => `<a class="k ${soort}" target="_blank" rel="noopener noreferrer" href="${L.routeUrl(q)}">Route hierheen</a>`;

if (!/^[0-9a-f]{48}$/.test(token)) klaar({ status: 'onbekend' });
else {
  haal(); setInterval(haal, 15000); setInterval(teken, 5000);
  // De looptijd loopt door tussen twee metingen.
  setInterval(() => { const el = $('#lt'); if (el && standNu && !eind) el.textContent = duur(Math.max(0, nu() - standNu.start) / 1000); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) haal(); });
}
addEventListener('hashchange', () => location.reload());
