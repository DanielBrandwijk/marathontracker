// Testlopen: zoekt het snelle stuk in de opname, zodat in- en uitlopen de prognose niet vertragen.
import * as store from './store.js';
import * as sync from './sync.js';
import * as plan from './plan.js';
import { load, calibrate } from './detail.js';
import { esc } from './util.js';
import { planFor, findBlocks } from './vergelijk.js';
import { runType } from './garmin.js';

const maxDeel = (a, all) => { const p = planFor(a, all); return p ? p.segs.find((x) => x.z === 'MAX') : null; };

/** Tijd op de halve marathon, of null. Een rustige lange loop met inlopen telt niet. */
export function halveTijd(a) {
  if (a.test && a.test.km >= 21) return a.test.sec;
  if (a.testKm === 10) return null;
  return a.distanceKm >= 21 && a.distanceKm <= 22.2 && a.durationSec ? a.durationSec : null;
}
/** Liep je deze halve marathon voluit (test of wedstrijd)? */
export const isTest = (a, all) => !!(a.test || a.testKm || a.type === 'Wedstrijd' || (a.testKm !== 0 && maxDeel(a, all) && plan.zwaarGepland(a)));

/** Haalt van testlopen de meetpunten op en bewaart het snelste stuk bij de training. Geeft het aantal nieuwe. */
export async function zoekTests() {
  if (!sync.loggedIn()) return 0;
  const all = store.all('act');
  let n = 0;
  for (const a of all) {
    if (a.category !== 'run' || a.test !== undefined || !(a.distanceKm >= 10) || !String(a.extId || '').startsWith('icu-')) continue;
    const m = maxDeel(a, all);
    if (!m) continue;
    let d;
    try { d = await load(a.extId.slice(4)); } catch (e) { continue; } // volgende keer opnieuw
    const { s } = calibrate(a, d);
    if (!s.time || !s.time.length) continue;
    const b = (findBlocks(s, { count: 1, km: m.km }) || [])[0];
    store.put({ ...store.get(a.id), test: b ? { km: Math.round(b.km * 100) / 100, sec: Math.round(b.sec) } : null });
    n++;
  }
  return n;
}

// ---------- zelf aangeven: was dit een test? ----------
const HALVE = 21.1;
/** Welke test was dit? 0 = geen test. */
export function welkeTest(a, all) {
  if (a.testKm != null) return a.testKm;
  const m = a.test === null ? null : maxDeel(a, all);
  return a.test ? (a.test.km >= 21 ? HALVE : 10) : m ? m.km : 0;
}
/** De vraag op de pagina van een loop. Alleen bij lopen die er lang genoeg voor zijn. */
export function vraagHtml(a) {
  if (a.category !== 'run' || !(a.distanceKm >= 10)) return '';
  const nu = welkeTest(a), keus = [[0, 'Nee'], [10, '10 km'], ...(a.distanceKm >= HALVE ? [[HALVE, 'Halve marathon']] : [])];
  return `<form><fieldset class="field"><legend>Was dit een test?</legend><div class="seg" style="--n:${keus.length}">${keus.map(([v, l]) => `<label><input type="radio" name="wastest" value="${v}" data-id="${esc(a.id)}"${v === nu ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
    ${nu ? '<p class="hint">De app gebruikt je snelste stuk van die lengte voor je prognose.</p>' : ''}</fieldset></form>`;
}
/** Bewaar je keuze. Het snelste stuk wordt daarna opnieuw gezocht. */
export function zetTest(id, km) {
  const a = store.get(id);
  if (!a) return;
  const n = { ...a, testKm: km };
  if (km) { delete n.test; if (/rustig|lange|herstel/i.test(a.type || '')) n.type = 'Tempoloop'; }
  else { n.test = null; if (a.testKm && a.type === 'Tempoloop') n.type = runType(a.date, a.distanceKm || 0); }
  store.put(n);
}
