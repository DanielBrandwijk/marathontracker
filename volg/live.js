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

export function wachttijd(ms) { const m = Math.max(1, Math.ceil(ms / 60000)); return m < 90 ? `${m} min` : `${Math.floor(m / 60)} u ${m % 60} min`; }
/** Korte regel over het contact, voor in de kop. */
export function standTekst(r) {
  const contact = r.laatst ? g.geleden(r.nu - r.laatst.t) : 'nog geen contact';
  return r.soort === 'wacht' ? `Start om ${klok(r.start)} · over ${wachttijd(r.start - r.nu)}` : r.soort === 'live' ? `● Live · ${contact}`
    : r.soort === 'schatting' ? `◌ Schatting · laatste contact ${contact}` : `◌ Niet live · ${r.laatst ? 'laatste contact ' : ''}${contact}`;
}
/** Wat er nu bijzonder is. geenNet: tekst als de kijker zelf geen verbinding heeft. */
export function berichtHtml(r, { verborgen, accu }, geenNet) {
  const b = [];
  if (geenNet) b.push(`<p class="haast">${geenNet}</p>`);
  if (r.soort === 'oud' && r.p) b.push('<p>Er is al lang geen contact. De plek en de tijden zijn onzeker.</p>');
  if (verborgen) b.push('<p>De loper is bij een verborgen plek. De positie wordt daar niet gedeeld.</p>');
  if (r.ernaast) b.push('<p>De loper is nu niet op het parcours. De afstand komt daarom van de gps.</p>');
  if (accu != null && accu <= 15) b.push(`<p>🪫 De telefoon van de loper heeft nog ${accu}% accu.</p>`);
  return b.length ? `<section>${b.join('')}</section>` : '';
}

/** Kijkplekken met de verwachte tijd en wanneer je moet vertrekken. */
export const rekenPlekken = (r, plekken) => (plekken || []).map((q, i) => {
  const t = g.doorkomst(q.d, r.reeks, r.start, r.streef);
  return { ...q, i, tijd: t.t, geweest: t.geweest, min: Math.round((t.t - r.nu) / 60000), reis: i ? Math.max(1, Math.round(q.reis / 60)) : 0, weg: i ? t.t - (q.reis + 300) * 1000 : null };
});
export const hoe = (q) => ({ fiets: 'fietsen', auto: 'met de auto, parkeren meegerekend' }[q.vervoer] || 'lopen');
export const routeUrl = (q) => `https://www.google.com/maps/dir/?api=1&amp;destination=${+q.lat},${+q.lon}&amp;travelmode=${{ fiets: 'bicycling', auto: 'driving' }[q.vervoer] || 'walking'}`;
/** Balk van start tot finish, met de loper en de kijkplekken. */
export function balkHtml(r, plekken) {
  if (!r.lengte) return '';
  const pct = (d) => Math.max(0, Math.min(100, d / r.lengte * 100)).toFixed(1), x = r.soort === 'live' || r.soort === 'wacht' ? '' : '± ', tekst = `${x}${km(r.d)} van ${km(r.lengte)} km`;
  return `<section><div class="balk" role="img" aria-label="${tekst}"><span class="af" style="width:${pct(r.d)}%"></span>
    ${plekken.filter((q) => q.naam !== 'Finish').map((q) => `<span class="punt ${q.geweest ? 'geweest' : ''}" style="left:${pct(q.d)}%">${q.i + 1}</span>`).join('')}
    <span class="wie ${x ? 'onzeker' : ''}" style="left:${pct(r.d)}%">🏃</span></div><div class="onderbalk"><span>Start</span><span>${tekst}</span><span>Finish</span></div></section>`;
}
/** knop(plek, soort) maakt de routeknop: op de webpagina een link, in de app een knop. */
export function volgendeHtml(r, plekken, knop) {
  const q = plekken.find((x) => !x.geweest); if (!q) return '';
  const weg = q.weg == null ? '' : q.weg < r.nu ? '<span class="haast">Ga nu, of sla deze plek over.</span>' : `Vertrek uiterlijk om <strong>${klok(q.weg)}</strong> (${q.reis} min ${hoe(q)} vanaf plek ${q.i}).`;
  return `<section class="volgende"><span class="klein">Volgende kijkplek</span><b class="groot">${q.i + 1}. ${esc(q.naam)} · rond ${klok(q.tijd)}</b><p>${q.min > 0 ? `Over ${wachttijd(q.min * 60000)}.` : 'Nu ongeveer!'} ${weg}</p>${q.adres ? `<p>${esc(q.adres)}</p>` : ''}${knop(q, '')}</section>`;
}
export function plekkenHtml(plekken, knop) {
  if (plekken.length < 2) return '';
  const eerst = plekken.find((q) => !q.geweest);
  return `<section><h2>Kijkplekken</h2>${plekken.map((q) => `<div class="plek"><b>${q.i + 1}. ${esc(q.naam)}</b> · ${q.geweest ? `geweest om ${klok(q.tijd)} ✓` : `rond <strong>${klok(q.tijd)}</strong>`}${q.adres ? `<p>${esc(q.adres)}</p>` : ''}${q.i && !q.geweest && q !== eerst ? `<p class="zacht">Vanaf plek ${q.i}: ${q.reis} min ${hoe(q)}. Vertrek uiterlijk om ${klok(q.weg)}.</p>` : ''}${q.geweest || q === eerst ? '' : knop(q, 'stil')}</div>`).join('')}</section>`;
}

// ---------- na de finish ----------
/** j: { op, start_op, tempo_s, lengte, verloop: [[tijd, meters], ...] }. Geeft eindtijd (s), cijfers en tussentijden. */
export function uitslag(j) {
  const op = Date.parse(j.op), start = Date.parse(j.start_op), lengte = j.lengte || 0, tijd = (op - start) / 1000, uit = { op, tijd, cijfers: '', tijden: '' };
  if (!(tijd > 0) || !lengte) return uit;
  uit.cijfers = `<div class="tegels"><div><span>Gemiddeld</span><b>${tempoTekst(tijd / lengte * 1000)}</b><small>per km</small></div><div><span>Afstand</span><b>${km(lengte)}</b><small>km</small></div></div>`;
  // De gps-teller wijkt iets af van het parcours: op maat maken, zodat de finish klopt.
  const v = (j.verloop || []).filter(([t, m]) => t < op && m > 0), tot = v.length ? v[v.length - 1][1] : 0;
  if (tot < lengte * 0.8 || v.length < 10) return uit;
  const f = Math.min(1, lengte / tot); let d = 0;
  const reeks = [...v.map(([t, m]) => ({ t, d: d = Math.max(d, m * f) })).filter((q) => q.d < lengte), { t: op, d: lengte }];
  uit.tijden = `<section><h2>Tussentijden</h2><table><tr><th>Punt</th><th class="r">Tijd</th><th class="r">Na de start</th></tr>${g.kmPunten(lengte).map((q) => { const t = q.naam === 'Finish' ? op : g.doorkomst(q.d, reeks, start, j.tempo_s).t; return `<tr class="${q.naam === 'Finish' ? 'fin' : ''}"><td>${esc(q.naam)}</td><td class="r">${klok(t)}</td><td class="r">${duur((t - start) / 1000)}</td></tr>`; }).join('')}</table></section>`;
  return uit;
}
/** Confetti boven en onder de tekst, zodat alles leesbaar blijft. */
export function confetti(el) {
  const kleur = ['#E8590C', '#FFB27D', '#fff', '#7FC3A8'];
  for (let i = 0; i < 46; i++) {
    const x = document.createElement('i'); x.className = 'snipper'; x.setAttribute('aria-hidden', 'true');
    x.style.cssText = `left:${2 + Math.random() * 94}%;${i % 3 ? 'top' : 'bottom'}:${10 + Math.random() * 66}px;background:${kleur[i % 4]};transform:rotate(${Math.random() * 180}deg);animation-delay:${Math.random() * 0.8}s`;
    el.append(x);
  }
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
