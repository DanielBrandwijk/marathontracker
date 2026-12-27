// Cadans en staplengte, alleen vergeleken bij (bijna) hetzelfde tempo. Er is geen "ideale" waarde.
const VAK = 10;            // seconden per vakje
const STUK = 12;           // vakjes per stuk: 2 minuten
export const BAND = 2.5;   // seconden per km boven of onder het groepstempo: twee stukken schelen hooguit 5 s/km
const GELIJKMATIG = 0.1;   // elke halve minuut hooguit 10% anders dan het hele stuk
const KORT = 0.15;         // en elke 10 seconden hooguit 15%
export const MIN_STUKKEN = 3;
export const GROEPEN = [{ id: 'rustig', naam: 'Rustig', tempo: 390 }, { id: 'duur', naam: 'Duurloop', tempo: 360 }, { id: 'marathon', naam: 'Marathontempo', tempo: 341 }];

/** Meters per stap bij een tempo (seconden per km) en stappen per minuut (beide voeten). */
export const staplengte = (tempo, stappen) => (1000 / tempo) * 60 / stappen;

/** Garmin telt bij hardlopen meestal één voet (rond 80 per minuut). Rond 160 zijn het al beide voeten. */
export function voeten(cad) {
  let s = 0, n = 0;
  for (const c of cad) if (c > 30) { s += c; n++; }
  if (n < 30) return { factor: 0, gemiddeld: 0 };
  return { factor: s / n < 115 ? 2 : 1, gemiddeld: s / n };
}

/** Vakjes van 10 seconden met snelheid (m/s) en stappen per minuut (beide voeten). NaN = stop of onbekend. */
export function vakjes(p, c) {
  const n = p.t.length, k = Math.floor(p.t[n - 1] / VAK) + 1, { factor, gemiddeld } = voeten(p.cad);
  const v = new Float32Array(k).fill(NaN), st = new Float32Array(k).fill(NaN);
  if (!factor) return { factor, gemiddeld, v, st };
  const som = Array.from({ length: k }, () => [0, 0, 0]);
  for (let i = 0; i < n - 1; i++) {
    const dt = p.t[i + 1] - p.t[i];
    if (c.inStop[i] || !(dt > 0) || dt > VAK || !(p.cad[i] > 30)) continue;
    let d = p.afstand[i + 1] - p.afstand[i];
    if (!(d >= 0)) d = p.snelheid[i] * dt;
    if (!(d >= 0)) continue;
    const s = som[Math.floor(p.t[i] / VAK)];
    s[0] += dt; s[1] += d; s[2] += p.cad[i] * factor * dt;
  }
  som.forEach(([dt, d, s], i) => { if (dt >= VAK * 0.8) { v[i] = d / dt; st[i] = s / dt; } });
  return { factor, gemiddeld, v, st };
}

/** Losse stukken van 2 minuten op het groepstempo. f = omrekening voor de loopband. Stukken overlappen niet. */
export function stukken(vak, tempo, f = 1) {
  const uit = [], n = vak.v.length;
  for (let i = 0; i + STUK <= n;) {
    let v = 0, s = 0, gat = -1;
    for (let j = i; j < i + STUK; j++) { if (Number.isNaN(vak.v[j])) gat = j; v += vak.v[j]; s += vak.st[j]; }
    if (gat >= 0) { i = gat + 1; continue; }
    v /= STUK; s /= STUK;
    let goed = v > 0 && Math.abs(1000 / (v * f) - tempo) <= BAND;
    for (let j = i; goed && j < i + STUK; j += 3) if (Math.abs((vak.v[j] + vak.v[j + 1] + vak.v[j + 2]) / 3 / v - 1) > GELIJKMATIG) goed = false;
    for (let j = i; goed && j < i + STUK; j++) if (Math.abs(vak.v[j] / v - 1) > KORT) goed = false;
    if (goed) { uit.push({ van: i * VAK, tempo: 1000 / (v * f), stappen: s, lengte: staplengte(1000 / (v * f), s) }); i += STUK; } else i++;
  }
  return uit;
}
export function gemiddelde(l) {
  if (!l.length) return null;
  const g = (k) => l.reduce((s, x) => s + x[k], 0) / l.length;
  return { stappen: g('stappen'), lengte: g('lengte'), tempo: g('tempo'), n: l.length };
}

/**
 * lopen: [{ date, stukken }]. Geeft per maand het gemiddelde en de verandering tegenover de vorige maand met genoeg stukken.
 */
export function perMaand(lopen) {
  const m = new Map();
  for (const l of lopen) {
    if (!l.stukken.length) continue;
    const k = l.date.slice(0, 7), x = m.get(k) || { maand: k, stukken: [], lopen: 0 };
    x.stukken.push(...l.stukken); x.lopen++; m.set(k, x);
  }
  let vorige = null;
  return [...m.values()].sort((a, b) => a.maand.localeCompare(b.maand)).map(({ maand, stukken: s, lopen: n }) => {
    if (s.length < MIN_STUKKEN) return { maand, n: s.length, lopen: n, genoeg: false };
    const g = gemiddelde(s), r = { maand, n: s.length, lopen: n, genoeg: true, stappen: g.stappen, lengte: g.lengte };
    if (vorige) { r.dStappen = r.stappen - vorige.stappen; r.dLengte = r.lengte - vorige.lengte; r.tegen = vorige.maand; }
    vorige = r;
    return r;
  });
}
