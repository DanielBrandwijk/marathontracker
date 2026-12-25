// Rekenen met routes, tijden en schattingen. Dit bestand staat ook in marathontracker/volg (zelfde inhoud).
const RAD = Math.PI / 180;

export function afstand(aLat, aLon, bLat, bLon) {
  const x = (bLon - aLon) * RAD * Math.cos(((aLat + bLat) / 2) * RAD), y = (bLat - aLat) * RAD;
  return Math.sqrt(x * x + y * y) * 6371000;
}

/** [[lat, lon], ...] -> [[lat, lon, meters vanaf het begin], ...] */
export function metAfstand(punten) {
  let d = 0;
  return punten.map((p, i) => {
    if (i) d += afstand(punten[i - 1][0], punten[i - 1][1], p[0], p[1]);
    return [p[0], p[1], Math.round(d * 10) / 10];
  });
}

/** Minder punten, hooguit `marge` meter afwijking. De afstanden (derde waarde) blijven die van de volle route. */
export function vereenvoudig(p, marge = 4) {
  if (p.length < 3) return p.slice();
  const houd = new Uint8Array(p.length); houd[0] = houd[p.length - 1] = 1;
  const stapel = [[0, p.length - 1]];
  while (stapel.length) {
    const [a, b] = stapel.pop();
    let best = -1, ver = marge;
    for (let i = a + 1; i < b; i++) {
      const v = naarLijnstuk(p[i][0], p[i][1], p[a], p[b]).weg;
      if (v > ver) { ver = v; best = i; }
    }
    if (best > 0) { houd[best] = 1; stapel.push([a, best], [best, b]); }
  }
  return p.filter((_, i) => houd[i]).map((q) => [rond(q[0]), rond(q[1]), ...(q.length > 2 ? [Math.round(q[2])] : [])]);
}
const rond = (v) => Math.round(v * 1e5) / 1e5;

/** Dichtstbijzijnde plek op het lijnstuk a-b: hoe ver ernaast (weg) en hoe ver erlangs (deel 0-1). */
export function naarLijnstuk(lat, lon, a, b) {
  const kx = Math.cos(lat * RAD) * 111320, ky = 111320;
  const ax = (a[1] - lon) * kx, ay = (a[0] - lat) * ky, bx = (b[1] - lon) * kx, by = (b[0] - lat) * ky;
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
  return { weg: Math.hypot(ax + t * dx, ay + t * dy), deel: t };
}

/** Plek op de route na d meter. */
export function plekOp(p, d) {
  if (d <= p[0][2]) return [p[0][0], p[0][1]];
  let lo = 0, hi = p.length - 1;
  if (d >= p[hi][2]) return [p[hi][0], p[hi][1]];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m][2] <= d) lo = m; else hi = m; }
  const f = (d - p[lo][2]) / Math.max(0.1, p[hi][2] - p[lo][2]);
  return [p[lo][0] + f * (p[hi][0] - p[lo][0]), p[lo][1] + f * (p[hi][1] - p[lo][1])];
}

/** Het stuk van de route tussen twee afstanden. */
export function stuk(p, van, tot) {
  if (tot <= van) return [];
  return [plekOp(p, van), ...p.filter((q) => q[2] > van && q[2] < tot).map((q) => [q[0], q[1]]), plekOp(p, tot)];
}

// ---------- GPX ----------
export function leesGpx(tekst) {
  const doc = new DOMParser().parseFromString(tekst, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Dit bestand is geen geldige GPX.');
  const alle = (naam) => [...doc.getElementsByTagNameNS('*', naam)];
  // Meerdere sporen in één bestand (bijvoorbeeld 10, 21 en 42 km): elk spoor apart teruggeven.
  let bronnen = alle('trk').map((t) => ({ el: t, soort: 'trkpt' }));
  if (!bronnen.some((b) => b.el.getElementsByTagNameNS('*', 'trkpt').length > 1)) bronnen = alle('rte').map((t) => ({ el: t, soort: 'rtept' }));
  const uit = bronnen.map(({ el, soort }) => {
    const punten = [...el.getElementsByTagNameNS('*', soort)]
      .map((q) => [parseFloat(q.getAttribute('lat')), parseFloat(q.getAttribute('lon'))])
      .filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180);
    const naamEl = [...el.childNodes].find((n) => n.localName === 'name');
    return { naam: naamEl ? naamEl.textContent.trim().slice(0, 100) : '', punten: metAfstand(punten) };
  }).filter((r) => r.punten.length > 1 && r.punten[r.punten.length - 1][2] > 100);
  if (!uit.length) throw new Error('In dit bestand staat geen route.');
  return uit;
}
const xml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
export function maakGpx(naam, p) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Daniel Brandwijk" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xml(naam)}</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>
<trk><name>${xml(naam)}</name><type>running</type><trkseg>
${p.map((q) => `<trkpt lat="${q[0]}" lon="${q[1]}"></trkpt>`).join('\n')}
</trkseg></trk>
</gpx>
`;
}

// ---------- live positie en schatting ----------
const NAAST = 60;             // verder dan dit van het parcours telt een meting niet mee
export const LIVE_MS = 90000; // zo lang na het laatste contact heet de plek nog "live"
export const OUD_MS = 20 * 60000;

/**
 * Zet metingen [{t, lat, lon}] (oudste eerst) om naar meters op het parcours.
 * Houdt rekening met lussen: een punt dat twee keer voorbijkomt, hoort bij de verwachte afstand.
 */
export function volgParcours(p, metingen, start, tempo) {
  const uit = [];
  const eind = p[p.length - 1][2];
  let vorig = null;
  for (const m of metingen) {
    if (m.t < start - 60000) continue;     // inlopen voor de start telt niet mee
    let verwacht, van, tot;
    if (vorig) {
      const dt = Math.max(0, (m.t - vorig.t) / 1000);
      verwacht = vorig.d + dt / tempo * 1000;
      van = vorig.d - 80; tot = vorig.d + dt * 6.5 + 150;
    } else {
      const dt = Math.max(0, (m.t - start) / 1000);
      verwacht = dt / tempo * 1000; van = 0; tot = dt * 6.5 + 300;
    }
    let best = null;
    for (let i = 0; i < p.length - 1; i++) {
      if (p[i + 1][2] < van || p[i][2] > tot) continue;
      const r = naarLijnstuk(m.lat, m.lon, p[i], p[i + 1]);
      if (r.weg > NAAST) continue;
      const d = p[i][2] + r.deel * (p[i + 1][2] - p[i][2]);
      if (d < van || d > tot) continue;
      const straf = r.weg + Math.abs(d - verwacht) * 0.1;
      if (!best || straf < best.straf) best = { d, straf };
    }
    if (!best) continue;
    vorig = { t: m.t, d: Math.min(eind, Math.max(best.d, vorig ? vorig.d : 0)) };
    uit.push(vorig);
  }
  return uit;
}

/** Seconden per km om mee verder te rekenen: streeftempo, steeds meer vervangen door het echte tempo. */
export function rekenTempo(reeks, tempo) {
  const eerste = reeks.find((r) => r.d > 30), laatste = reeks[reeks.length - 1];
  if (!eerste || !laatste || laatste.d - eerste.d < 400) return tempo;
  const per = (a, b) => (b.t - a.t) / 1000 / ((b.d - a.d) / 1000);
  const geheel = per(eerste, laatste);
  const recentVan = reeks.find((r) => r.t >= laatste.t - 15 * 60000);
  const recent = laatste.d - recentVan.d > 800 ? per(recentVan, laatste) : geheel;
  const echt = 0.5 * geheel + 0.5 * recent;
  const w = Math.min(1, laatste.d / 5000);
  return Math.max(150, Math.min(tempo * 2, (1 - w) * tempo + w * echt));
}

/** Waar is de loper nu? soort: 'wacht' (nog niet gestart), 'live', 'schatting' of 'oud'. */
export function stand(p, reeks, nu, start, tempo, laatsteContact) {
  const eind = p[p.length - 1][2];
  const v = rekenTempo(reeks, tempo);
  const laatste = reeks[reeks.length - 1];
  if (!laatste) {
    if (nu < start) return { soort: 'wacht', d: 0, tempo: v };
    return { soort: 'schatting', d: Math.min(eind, (nu - start) / 1000 / tempo * 1000), tempo: v };
  }
  const oud = nu - laatste.t;
  // Wel contact maar geen punt op het parcours (naast de route, of verborgen): ook dan een schatting.
  const live = oud <= LIVE_MS && nu - (laatsteContact || laatste.t) <= LIVE_MS;
  if (live) return { soort: 'live', d: laatste.d, tempo: v };
  return { soort: oud > OUD_MS ? 'oud' : 'schatting', d: Math.min(eind, laatste.d + oud / 1000 / v * 1000), tempo: v };
}

/** Tijdstip (ms) waarop de loper op d meter is of was. */
export function doorkomst(d, reeks, start, tempo) {
  const v = rekenTempo(reeks, tempo);
  const laatste = reeks[reeks.length - 1];
  if (!laatste) return { t: start + d / 1000 * tempo * 1000, geweest: false };
  if (d > laatste.d) return { t: laatste.t + (d - laatste.d) / 1000 * v * 1000, geweest: false };
  let vorige = { t: start, d: 0 };
  for (const r of reeks) {
    if (r.d >= d) {
      const f = r.d > vorige.d ? (d - vorige.d) / (r.d - vorige.d) : 1;
      return { t: vorige.t + Math.max(0, f) * (r.t - vorige.t), geweest: true };
    }
    vorige = r;
  }
  return { t: laatste.t, geweest: true };
}

/** Elke 5 km, halverwege (alleen bij een marathon) en de finish. */
export function kmPunten(meters) {
  const uit = [];
  const stap = meters > 12000 ? 5000 : meters > 5000 ? 2000 : 1000;
  for (let d = stap; d < meters - stap * 0.15; d += stap) uit.push({ naam: `${d / 1000} km`, d });
  if (meters > 41000 && meters < 44000) uit.push({ naam: 'Halverwege', d: meters / 2 });
  uit.sort((a, b) => a.d - b.d);
  uit.push({ naam: 'Finish', d: meters });
  return uit;
}

// ---------- privacy ----------
/** Haalt de stukken binnen de verborgen cirkels uit een route. Geeft losse stukken terug. */
export function zonderVerborgen(p, zones) {
  if (!zones || !zones.length) return [p];
  const dicht = p.length > 1 ? verdicht(p, 40) : p;
  const stukken = []; let nu = [];
  for (const q of dicht) {
    if (zones.some((z) => afstand(q[0], q[1], z.lat, z.lon) < z.r)) { if (nu.length > 1) stukken.push(nu); nu = []; }
    else nu.push(q);
  }
  if (nu.length > 1) stukken.push(nu);
  return stukken;
}
function verdicht(p, max) {
  const uit = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], n = Math.ceil(afstand(a[0], a[1], b[0], b[1]) / max);
    for (let k = 1; k <= n; k++) { const f = k / n; uit.push(a.map((v, j) => v + f * (b[j] - v))); }
    if (!n) uit.push(b);
  }
  return uit;
}

// ---------- tekst ----------
const twee = (n) => String(n).padStart(2, '0');
export const klok = (t, sec) => { const x = new Date(t); return `${twee(x.getHours())}:${twee(x.getMinutes())}${sec ? ':' + twee(x.getSeconds()) : ''}`; };
export const km = (m, n = 1) => (m / 1000).toFixed(n).replace('.', ',');
export const tempoTekst = (s) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${twee(r % 60)}`; };
export const duur = (s) => { const r = Math.round(s); const u = Math.floor(r / 3600), m = Math.floor(r / 60) % 60; return u ? `${u}:${twee(m)}:${twee(r % 60)}` : `${m}:${twee(r % 60)}`; };
export function geleden(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} sec geleden`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min geleden` : `${Math.floor(m / 60)} u ${m % 60} min geleden`;
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
