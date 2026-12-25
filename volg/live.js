// Live volgen tijdens het lopen: rekenen en tekenen, voor de loper zelf (Onderweg) en voor wie meekijkt.
import * as g from './geo.js';
import * as K from './kaart.js';

const { esc, km, klok, tempoTekst, duur } = g;

/** Afstand volgens de gps van de telefoon (m); zonder die teller hemelsbreed tussen de metingen. */
function gelopen(metingen, start) {
  const uit = []; let d = 0, v = null;
  for (const m of metingen) {
    if (m.t < start) continue;
    d = m.m != null ? Math.max(d, m.m) : v ? d + g.afstand(v.lat, v.lon, m.lat, m.lon) : 0;
    uit.push({ t: m.t, d }); v = m;
  }
  return uit;
}

/**
 * Stand van nu. p: parcours [[lat, lon, meters]] of null; lengte: totale afstand of 0 als die niet bekend is;
 * metingen: [{t, lat, lon, m}], oudste eerst.
 */
export function bereken({ p, lengte, metingen, start, tempo, nu }) {
  const laatst = metingen[metingen.length - 1] || null;
  let reeks = p ? g.volgParcours(p, metingen, start, tempo) : [], ernaast = false;
  const vers = laatst && nu >= start && laatst.t >= start && nu - laatst.t <= g.LIVE_MS, op = reeks[reeks.length - 1];
  // Geen parcours, of er nu naast: dan telt de afstand van de gps.
  if (!p || (vers && (!op || laatst.t - op.t > 45000))) { reeks = gelopen(metingen, start); ernaast = !!p; }
  const eind = reeks[reeks.length - 1];
  const st = p || eind ? g.stand([[0, 0, lengte || 1e9]], reeks, nu, start, tempo, laatst ? laatst.t : null)
    : { soort: nu < start ? 'wacht' : 'oud', d: 0, tempo };
  // Zonder parcours is er niets om op verder te schatten: laat de laatst bekende afstand staan.
  if (!p && st.soort !== 'live') { st.d = eind ? eind.d : 0; if (st.soort === 'schatting') st.soort = 'oud'; }
  let snel = null;
  if (eind && st.soort === 'live') {
    // Over de laatste 2,5 minuut, met de gps-afstand: die verspringt minder dan de plek op het parcours.
    const gps = gelopen(metingen, start), tot = gps[gps.length - 1], van = tot && gps.find((r) => r.t >= tot.t - 150000);
    if (van && tot.d - van.d > 120) snel = (tot.t - van.t) / (tot.d - van.d);
  }
  return { ...st, reeks, ernaast, laatst, start, nu, lengte, p, streef: tempo,
    looptijd: Math.max(0, nu - start) / 1000, nuTempo: snel,
    gem: eind && eind.d > 200 ? (eind.t - start) / eind.d : null,
    finish: lengte ? g.doorkomst(lengte, reeks, start, tempo) : null };
}

/** Grote cijfers. De looptijd staat in #lt en loopt door tussen twee metingen. */
export function cijfersHtml(r) {
  const vak = (naam, waarde, extra = '', id = '') => `<div><span>${naam}</span><b${id ? ` id="${id}"` : ''}>${waarde}</b><small>${extra}</small></div>`;
  let h = '<div class="tegels">'
    + vak('Afstand', `${r.soort === 'live' ? '' : '± '}${km(r.d, 2)}`, r.lengte ? `van ${km(r.lengte)} km` : 'km')
    + vak('Looptijd', duur(r.looptijd), 'sinds de start', 'lt')
    + vak('Tempo nu', r.nuTempo ? tempoTekst(r.nuTempo) : '–', 'per km')
    + vak('Gemiddeld', r.gem ? tempoTekst(r.gem) : '–', 'per km') + '</div>';
  if (r.finish) {
    const tijd = (r.finish.t - r.start) / 1000, v = Math.round(tijd - r.lengte / 1000 * r.streef);
    const schil = Math.abs(v) < 5 ? 'precies volgens plan' : `${duur(Math.abs(v))} ${v < 0 ? 'sneller' : 'langzamer'} dan gepland`;
    h += `<div class="eindtijd"><span>${r.finish.geweest ? 'Eindtijd' : 'Verwachte eindtijd'}</span><b>${duur(tijd)}</b><small>${r.finish.geweest ? 'om' : 'finish rond'} ${klok(r.finish.t)}${r.gem ? ' · ' + schil : ''}</small></div>`;
  }
  return h;
}

/** Tussentijden: wat geweest is, en wat er volgens het tempo nog komt. */
export function tijdenHtml(r) {
  let punten;
  if (r.lengte) punten = g.kmPunten(r.lengte);
  else {
    const stap = r.d > 12000 ? 5000 : r.d > 5000 ? 2000 : 1000; punten = [];
    for (let d = stap; d <= r.d + stap; d += stap) punten.push({ naam: `${d / 1000} km`, d });
  }
  return `<h2>Tussentijden</h2><table><tr><th>Punt</th><th class="r">Tijd</th><th class="r">Na de start</th></tr>${punten.map((q) => {
    const t = g.doorkomst(q.d, r.reeks, r.start, r.streef), x = t.geweest ? '' : '± ';
    return `<tr class="${t.geweest ? 'geweest' : ''} ${q.naam === 'Finish' ? 'fin' : ''}"><td>${esc(q.naam)}${t.geweest ? ' ✓' : ''}</td><td class="r">${x}${klok(t.t)}</td><td class="r">${x}${duur((t.t - r.start) / 1000)}</td></tr>`;
  }).join('')}</table><p class="zacht">Met ± is een verwachting: eerst volgens het streeftempo, onderweg steeds meer volgens het echte tempo.</p>`;
}

export function plekkenHtml(r, plekken) {
  return '<h2>Kijkplekken</h2>' + plekken.map((q, i) => {
    const t = g.doorkomst(q.d, r.reeks, r.start, r.streef), min = Math.round((t.t - r.nu) / 60000), weg = i ? t.t - (q.reis + 300) * 1000 : null, fiets = q.vervoer === 'fiets';
    return `<div class="plek"><b>${i + 1}. ${esc(q.naam)}</b> · ${t.geweest ? 'geweest om' : 'rond'} <strong>${klok(t.t)}</strong>${t.geweest ? '' : min > 0 ? ` (over ${min} min)` : ' (nu ongeveer)'}<br>${esc(q.adres || '')}
      ${i && !t.geweest ? `<p class="${weg < r.nu ? 'fout' : 'zacht'}">Vanaf plek ${i}: ${Math.max(1, Math.round(q.reis / 60))} min ${fiets ? 'fietsen' : 'lopen'}. ${weg < r.nu ? 'Ga nu, of sla deze plek over.' : `Vertrek uiterlijk om ${klok(weg)}.`}</p>` : ''}
      ${t.geweest ? '' : `<button class="k" data-nav="https://www.google.com/maps/dir/?api=1&amp;destination=${+q.lat},${+q.lon}&amp;travelmode=${fiets ? 'bicycling' : 'walking'}">Route hierheen</button>`}</div>`;
  }).join('');
}

/** Kaart met route, gelopen stuk en de loper. bron: { delen, p, plekken }. */
export class LiveKaart {
  constructor(map, bron, knop) {
    this.map = map; this.bron = bron; this.knop = knop; this.volg = true; this.loper = null; this.contact = null; this.gezien = false;
    const kleur = getComputedStyle(document.documentElement).getPropertyValue('--route').trim(), { p, delen } = bron;
    if (p) {
      K.lijn(map, 'route', delen, { kleur }); map.setPaintProperty('route-rand', 'line-color', '#fff');
      const f = p[p.length - 1], rond = g.afstand(p[0][0], p[0][1], f[0], f[1]) < 60;
      if (p[0][2] < 30) K.speld(map, p[0][0], p[0][1], { tekst: 'S', soort: 'start', titel: 'Start' });
      if (!rond && bron.lengte - f[2] < 30) K.speld(map, f[0], f[1], { tekst: 'F', soort: 'finish', titel: 'Finish' });
      K.passend(map, p);
    }
    K.lijn(map, 'gelopen', [], { kleur: '#E8590C', breedte: 4, rand: !p });
    (bron.plekken || []).forEach((q, i) => { if (q.naam !== 'Finish') K.speld(map, q.lat, q.lon, { tekst: String(i + 1), titel: q.naam }); });
    ['dragstart', 'zoomstart'].forEach((e) => map.on(e, (x) => { if (x.originalEvent) { this.volg = false; knop.hidden = false; } }));
    knop.onclick = () => { this.volg = true; knop.hidden = true; if (this.loper) map.easeTo({ center: this.loper.getLngLat(), zoom: Math.max(map.getZoom(), 14) }); };
  }
  teken(r, metingen) {
    const { map, bron: { p, delen } } = this, m = r.laatst;
    const plek = m && (r.soort === 'live' || !p || r.soort === 'wacht') ? [m.lat, m.lon] : p && r.soort !== 'wacht' ? g.plekOp(p, r.d) : null;
    if (plek) {
      if (!this.loper) this.loper = K.speld(map, plek[0], plek[1], { tekst: '🏃', soort: 'loper' });
      const e = this.loper.getElement(); e.classList.toggle('onzeker', r.soort === 'schatting' || r.soort === 'oud');
      e.title = r.soort === 'live' ? 'Live positie' : 'Geschatte of laatste positie';
      this.loper.setLngLat([plek[1], plek[0]]);
      if (this.volg && !p && !this.gezien) map.jumpTo({ center: [plek[1], plek[0]], zoom: 14 });
      else if (this.volg && !map.getBounds().contains([plek[1], plek[0]])) map.easeTo({ center: [plek[1], plek[0]] });
      this.gezien = true;
    }
    // Bij een schatting ook laten zien waar het laatste contact echt was.
    if (m && p && (r.soort === 'schatting' || r.soort === 'oud')) {
      if (!this.contact) this.contact = K.speld(map, m.lat, m.lon, { soort: 'contact', titel: 'Laatste contact' });
      this.contact.setLngLat([m.lon, m.lat]);
    } else if (this.contact) { this.contact.remove(); this.contact = null; }
    const d = r.reeks.length ? r.reeks[r.reeks.length - 1].d : 0;
    K.lijn(map, 'gelopen', p && !r.ernaast ? delen.map((x) => g.stuk(x, x[0][2], Math.min(d, x[x.length - 1][2]))).filter((x) => x.length > 1)
      : [metingen.filter((q) => q.t >= r.start).map((q) => [q.lat, q.lon])]);
  }
}
