// Supporterskaart: volgt de loper met een geheime link. Zonder inlog, en zonder iets te bewaren.
import * as g from './geo.js';
import * as K from './kaart.js';
import * as L from './live.js';

const { esc, km, klok, duur, tempoTekst } = g;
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
  const op = Date.parse(j.op), start = Date.parse(j.start_op), lengte = j.lengte || 0, tijd = (op - start) / 1000;
  document.title = `${j.loper} is gefinisht!`; $('#titel').textContent = `${j.loper} is gefinisht!`;
  const kop = $('header'), vak = $('#onder'); kop.classList.add('finish');
  vak.innerHTML = `${tijd > 0 ? `<span class="tijd">${duur(tijd)}</span><br>` : ''}${esc(j.naam)}<br>binnen om ${klok(op)}`;
  // Confetti boven en onder de tekst, zodat alles leesbaar blijft.
  const kleur = ['#E8590C', '#FFB27D', '#fff', '#7FC3A8'];
  for (let i = 0; i < 46; i++) {
    const x = document.createElement('i'), boven = i % 3; x.className = 'snipper'; x.setAttribute('aria-hidden', 'true');
    x.style.cssText = `left:${2 + Math.random() * 94}%;${boven ? 'top' : 'bottom'}:${10 + Math.random() * 66}px;background:${kleur[i % 4]};transform:rotate(${Math.random() * 180}deg);animation-delay:${Math.random() * 0.8}s`;
    kop.append(x);
  }
  if (!(tijd > 0) || !lengte) return;
  zet('#cijfers', `<div class="tegels"><div><span>Gemiddeld</span><b>${tempoTekst(tijd / lengte * 1000)}</b><small>per km</small></div><div><span>Afstand</span><b>${km(lengte)}</b><small>km</small></div></div>`);
  // De gps-teller wijkt iets af van het parcours: op maat maken, zodat de finish klopt.
  const v = (j.verloop || []).filter(([t, m]) => t < op && m > 0), tot = v.length ? v[v.length - 1][1] : 0;
  if (tot < lengte * 0.8 || v.length < 10) return;
  const f = Math.min(1, lengte / tot); let d = 0;
  const reeks = [...v.map(([t, m]) => ({ t, d: d = Math.max(d, m * f) })).filter((q) => q.d < lengte), { t: op, d: lengte }];
  zet('#lijsten', `<section><h2>Tussentijden</h2><table><tr><th>Punt</th><th class="r">Tijd</th><th class="r">Na de start</th></tr>${g.kmPunten(lengte).map((q) => { const t = q.naam === 'Finish' ? op : g.doorkomst(q.d, reeks, start, j.tempo_s).t; return `<tr class="${q.naam === 'Finish' ? 'fin' : ''}"><td>${esc(q.naam)}</td><td class="r">${klok(t)}</td><td class="r">${duur((t - start) / 1000)}</td></tr>`; }).join('')}</table></section>`);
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
  const st = L.bereken({ p, lengte: totaal, metingen, start, tempo: s.tempo_s, nu: n }), wacht = st.soort === 'wacht', laatst = st.laatst;
  standNu = wacht ? null : st;
  const contact = laatst ? g.geleden(n - laatst.t) : 'nog geen contact';
  zetStand(wacht ? `Start om ${klok(start)} · over ${wachttijd(start - n)}` : st.soort === 'live' ? `● Live · ${contact}` : st.soort === 'schatting' ? `◌ Schatting · laatste contact ${contact}` : `◌ Niet live · ${laatst ? 'laatste contact ' : ''}${contact}`, st.soort);

  const b = [];
  // Als deze pagina zelf geen internet heeft, weten we het ook niet zeker.
  if (netFout) b.push(`<p class="haast">Jij hebt zelf geen verbinding (laatste gegevens: ${g.geleden(Date.now() - gelukt)}).</p>`);
  if (st.soort === 'oud' && p) b.push('<p>Er is al lang geen contact. De plek en de tijden zijn onzeker.</p>');
  if (s.verborgen) b.push('<p>De loper is bij een verborgen plek. De positie wordt daar niet gedeeld.</p>');
  if (st.ernaast) b.push('<p>De loper is nu niet op het parcours. De afstand komt daarom van de gps.</p>');
  if (s.accu != null && s.accu <= 15) b.push(`<p>🪫 De telefoon van de loper heeft nog ${s.accu}% accu.</p>`);
  zet('#bericht', b.length ? `<section>${b.join('')}</section>` : '');

  const plekken = s.plekken.map((q, i) => {
    const t = g.doorkomst(q.d, st.reeks, start, s.tempo_s), reis = i ? Math.max(1, Math.round(q.reis / 60)) : 0;
    return { ...q, i, tijd: t.t, geweest: t.geweest, min: Math.round((t.t - n) / 60000), reis, weg: i ? t.t - (q.reis + 300) * 1000 : null };
  });
  zet('#balk', totaal ? balkHtml(st, totaal, plekken) : '');
  const eerst = plekken.find((q) => !q.geweest);
  zet('#volgende', eerst ? `<section><span class="klein">Volgende kijkplek</span><b class="groot">${eerst.i + 1}. ${esc(eerst.naam)} · rond ${klok(eerst.tijd)}</b><p>${eerst.min > 0 ? `Over ${wachttijd(eerst.min * 60000)}.` : 'Nu ongeveer!'} ${vertrek(eerst, n)}</p>${eerst.adres ? `<p>${esc(eerst.adres)}</p>` : ''}${routeKnop(eerst)}</section>` : '');
  zet('#cijfers', wacht ? '' : L.cijfersHtml(st));
  live?.teken(st, metingen);
  zet('#lijsten', (plekken.length > 1 ? `<section><h2>Kijkplekken</h2>${plekken.map((q) => `<div class="plek"><b>${q.i + 1}. ${esc(q.naam)}</b> · ${q.geweest ? `geweest om ${klok(q.tijd)} ✓` : `rond <strong>${klok(q.tijd)}</strong>`}${q.adres ? `<p>${esc(q.adres)}</p>` : ''}${q.i && !q.geweest && q !== eerst ? `<p class="zacht">Vanaf plek ${q.i}: ${q.reis} min ${q.vervoer === 'fiets' ? 'fietsen' : 'lopen'}. Vertrek uiterlijk om ${klok(q.weg)}.</p>` : ''}${q.geweest || q === eerst ? '' : routeKnop(q, 'stil')}</div>`).join('')}</section>` : '')
    + `<section>${L.tijdenHtml(st)}</section>`);
}
function wachttijd(ms) { const m = Math.max(1, Math.ceil(ms / 60000)); return m < 90 ? `${m} min` : `${Math.floor(m / 60)} u ${m % 60} min`; }
const vertrek = (q, n) => (q.weg == null ? '' : q.weg < n ? '<span class="haast">Ga nu, of sla deze plek over.</span>' : `Vertrek uiterlijk om <strong>${klok(q.weg)}</strong> (${q.reis} min ${q.vervoer === 'fiets' ? 'fietsen' : 'lopen'} vanaf plek ${q.i}).`);
const routeKnop = (q, soort = '') => `<a class="k ${soort}" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination=${+q.lat},${+q.lon}&amp;travelmode=${q.vervoer === 'fiets' ? 'bicycling' : 'walking'}">Route hierheen</a>`;
function balkHtml(st, totaal, plekken) {
  const pct = (d) => Math.max(0, Math.min(100, d / totaal * 100)).toFixed(1), ongeveer = st.soort === 'live' || st.soort === 'wacht' ? '' : '± ';
  return `<section><div class="balk" role="img" aria-label="${ongeveer}${km(st.d)} van ${km(totaal)} km"><span class="af" style="width:${pct(st.d)}%"></span>
    ${plekken.filter((q) => q.naam !== 'Finish').map((q) => `<span class="punt ${q.geweest ? 'geweest' : ''}" style="left:${pct(q.d)}%">${q.i + 1}</span>`).join('')}
    <span class="wie ${ongeveer ? 'onzeker' : ''}" style="left:${pct(st.d)}%">🏃</span></div><div class="onderbalk"><span>Start</span><span>${ongeveer}${km(st.d)} van ${km(totaal)} km</span><span>Finish</span></div></section>`;
}

if (!/^[0-9a-f]{48}$/.test(token)) klaar({ status: 'onbekend' });
else {
  haal(); setInterval(haal, 15000); setInterval(teken, 5000);
  // De looptijd loopt door tussen twee metingen.
  setInterval(() => { const el = $('#lt'); if (el && standNu && !eind) el.textContent = duur(Math.max(0, nu() - standNu.start) / 1000); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) haal(); });
}
addEventListener('hashchange', () => location.reload());
