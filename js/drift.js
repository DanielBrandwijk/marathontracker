// Hartslagdrift: hoeveel verandert de verhouding tussen snelheid en hartslag van de eerste naar de tweede helft?
// De eerste 10 minuten, stops en onbruikbare hartslag tellen niet mee.
import { controle, kort } from './meting.js';
import { vakjes } from './cadans.js';

export const INLOPEN = 600;      // seconden
export const MIN_DUUR = 3600;
export const GRENS = 350;        // 5:50 per km: sneller dan dit is niet rustig (aan te passen)
export const MAX_SPREIDING = 0.07; // spreiding van het tempo per minuut
export const MAX_BEREIK = 0.10;    // verschil tussen snelle en langzame stukken van 5 minuten
const MIN_DEEL = 0.8;            // zoveel van elke helft moet bruikbare hartslag hebben

/** Verandering in procenten: verhouding eerste helft ÷ tweede helft − 1. Hoger = de tweede helft kostte meer hartslag. */
export const driftVan = (a, b) => ((a.v / a.hs) / (b.v / b.hs) - 1) * 100;

// Loopstukjes na het inlopen, buiten de stops: { t, dt, d (meters), hs of NaN, hoogte }.
function stukjes(p, c, vanaf = INLOPEN) {
  const n = p.t.length, uit = [];
  for (let i = 0; i < n - 1; i++) {
    const dt = p.t[i + 1] - p.t[i];
    if (p.t[i] < vanaf || c.inStop[i] || !(dt > 0) || dt > 10) continue;
    let d = p.afstand[i + 1] - p.afstand[i];
    if (!(d >= 0)) d = p.snelheid[i] * dt;
    if (!(d >= 0)) continue;
    uit.push({ t: p.t[i], dt, d, hs: c.hsOk[i] ? p.hs[i] : NaN, hoogte: p.hoogte[i] });
  }
  return uit;
}
function samenvatting(l) {
  let dt = 0, d = 0, h = 0, alle = 0;
  for (const s of l) { alle += s.dt; if (Number.isNaN(s.hs)) continue; dt += s.dt; d += s.d; h += s.hs * s.dt; }
  return { v: dt ? d / dt : 0, hs: dt ? h / dt : 0, deel: alle ? dt / alle : 0, stijging: stijging(l) };
}
/** Klimmeters; kleine schommelingen van de meter (onder 3 m) tellen niet. */
function stijging(l) {
  let laag = null, som = 0, wel = false;
  for (const { hoogte: h } of l) {
    if (Number.isNaN(h)) continue;
    wel = true;
    if (laag == null || h < laag) laag = h;
    else if (h - laag >= 3) { som += h - laag; laag = h; }
  }
  return wel ? Math.round(som) : null;
}
function blokken(l, lengte) {
  const uit = [];
  let dt = 0, d = 0;
  for (const s of l) { dt += s.dt; d += s.d; if (dt >= lengte) { uit.push(d / dt); dt = 0; d = 0; } }
  return uit;
}

/** Alle getallen die voor het oordeel nodig zijn, zonder grenzen toe te passen. null = te weinig meetpunten. */
export function maten(p, c) {
  const duur = p.t[p.t.length - 1] - c.stops.filter((s) => !s.rand).reduce((s, x) => s + x.tot - x.van, 0);
  const l = stukjes(p, c), T = l.reduce((s, x) => s + x.dt, 0);
  if (T < 1200) return { duur, genoeg: false };
  let k = 0, som = 0;
  while (som < T / 2) som += l[k++].dt;
  const a = samenvatting(l.slice(0, k)), b = samenvatting(l.slice(k));
  const min = blokken(l, 60), gem = min.reduce((s, v) => s + v, 0) / min.length;
  const spreiding = Math.sqrt(min.reduce((s, v) => s + (v - gem) ** 2, 0) / min.length) / gem;
  const vijf = min.slice(4).map((_, i) => min.slice(i, i + 5).reduce((s, v) => s + v, 0) / 5).sort((x, y) => x - y);
  const q = (r) => vijf[Math.round(r * (vijf.length - 1))];
  const temps = p.temp.filter((x) => !Number.isNaN(x));
  return {
    duur, genoeg: true, wissel: l[k].t, helften: [a, b], v: l.reduce((s, x) => s + x.d, 0) / T, spreiding, bereik: (q(0.9) - q(0.1)) / q(0.5),
    drift: a.hs && b.hs && a.v && b.v ? driftVan(a, b) : null, temp: temps.length ? Math.round(temps.reduce((s, x) => s + x, 0) / temps.length) : null
  };
}

/** Controle en maten samen, om bij de loop te bewaren. */
export function meet(p, pauzes) { const c = controle(p, pauzes); return { ...kort(c), maten: maten(p, c), vak: vakjes(p, c) }; }

/**
 * Mag de drift van deze loop meetellen? f = omrekening voor de loopband, grens = tempo in seconden per km.
 * Geeft { kan: true, drift, tempo } of { kan: false, code, reden }.
 */
export function oordeel(act, c, f = 1, grens = GRENS) {
  const m = c && c.maten, nee = (code, reden) => ({ kan: false, code, reden });
  if (!m || m.duur < MIN_DUUR - 5 || !m.genoeg) return nee('kort', 'De loop duurt korter dan 60 minuten.');
  if (c.geenHs) return nee('hs', 'Er is geen hartslag gemeten.');
  if (c.teVeel || m.drift == null || m.helften.some((h) => h.deel < MIN_DEEL)) return nee('hs', 'Er ontbreekt te veel hartslag.');
  if (act.type === 'Wedstrijd') return nee('wedstrijd', 'Dit was een wedstrijd, geen rustige loop.');
  if (m.spreiding > MAX_SPREIDING || m.bereik > MAX_BEREIK) {
    return nee('wissel', 'Je tempo wisselde te sterk, zoals bij een interval of een blok op marathontempo. Je hartslag loopt achter op zulke wisselingen, dus de twee helften zijn dan niet eerlijk te vergelijken.');
  }
  const tempo = 1000 / (m.v * f);
  if (Math.round(tempo) < grens) return nee('snel', 'Je gemiddelde tempo was sneller dan je grens voor een rustige loop.');
  return { kan: true, drift: m.drift, tempo };
}

/** Voor de grafiek: per 2 minuten de afgelegde meters per hartslag, ook tijdens het inlopen. */
export function verloop(p, pauzes, f = 1, lengte = 120) {
  const c = controle(p, pauzes), vak = new Map();
  for (const s of stukjes(p, c, 0)) {
    if (Number.isNaN(s.hs)) continue;
    const k = Math.floor(s.t / lengte), v = vak.get(k) || { dt: 0, d: 0, h: 0 };
    v.dt += s.dt; v.d += s.d * f; v.h += s.hs * s.dt; vak.set(k, v);
  }
  return [...vak].filter(([, v]) => v.dt >= lengte / 4 && v.d > 0).sort((a, b) => a[0] - b[0])
    .map(([k, v]) => ({ van: k * lengte, tot: (k + 1) * lengte, slag: v.d / (v.h / 60), hs: v.h / v.dt, tempo: v.dt / (v.d / 1000) }));
}
