// Marathonprognose met de formule van Riegel: t_marathon = t × (42,195 / d)^1,06,
// (bij een test telt alleen het snelle stuk, zonder in- en uitlopen)
// over alle lopen van 10 km of langer (loopband telt mee).
import { volgendeTest } from './plan.js';
import { todayISO, addDays, fmtDate } from './util.js';

const MARA = 42.195;
export const riegel = (sec, km) => sec * Math.pow(MARA / km, 1.06);

/** Het stuk dat telt: { km, sec }. */
export const deel = (a) => (a.test && a.test.km >= 9.9 ? a.test : { km: a.distanceKm, sec: a.durationSec });

/** Voluit gelopen, dus een test of wedstrijd? Een trainingsloop geeft een te langzame prognose. */
const voluit = (a) => !!(a.test || a.testKm || a.type === 'Wedstrijd');
/** Uitleg bij een prognose die uit een trainingsloop komt. */
export function trainingsZin(today = todayISO()) {
  const t = volgendeTest(today);
  return `Dit komt uit een trainingsloop, dus de echte tijd is waarschijnlijk sneller.${t ? ` Na je ${t.naam} op ${fmtDate(t.date, { weekday: false })} weet je meer.` : ''}`;
}

export function prognose(acts, today = todayISO()) {
  const list = acts
    .filter((a) => a.category === 'run' && a.distanceKm >= 10 && a.durationSec && a.date >= '2026-08-01' && a.date <= today)
    .map((a) => { const d = deel(a); return { a, km: d.km, sec: d.sec, t: riegel(d.sec, d.km), voluit: voluit(a) }; })
    .sort((x, y) => x.a.date.localeCompare(y.a.date));
  if (!list.length) return { list, best: null, recent: null };
  const best = list.reduce((m, x) => (x.t < m.t ? x : m));
  const from = addDays(today, -42);
  const rec = list.filter((x) => x.a.date >= from);
  const recent = rec.length ? rec.reduce((m, x) => (x.t < m.t ? x : m)) : null;
  return { list, best, recent };
}
