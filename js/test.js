// Testlopen: zoekt het snelle stuk in de opname, zodat in- en uitlopen de prognose niet vertragen.
import * as store from './store.js';
import * as sync from './sync.js';
import * as plan from './plan.js';
import { load, calibrate } from './detail.js';
import { planFor, findBlocks } from './vergelijk.js';

const maxDeel = (a, all) => { const p = planFor(a, all); return p ? p.segs.find((x) => x.z === 'MAX') : null; };

/** Tijd op de halve marathon, of null. Een rustige lange loop met inlopen telt niet. */
export function halveTijd(a) {
  if (a.test && a.test.km >= 21) return a.test.sec;
  return a.distanceKm >= 21 && a.distanceKm <= 22.2 && a.durationSec ? a.durationSec : null;
}
/** Liep je deze halve marathon voluit (test of wedstrijd)? */
export const isTest = (a, all) => !!(a.test || a.type === 'Wedstrijd' || (maxDeel(a, all) && plan.zwaarGepland(a)));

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
