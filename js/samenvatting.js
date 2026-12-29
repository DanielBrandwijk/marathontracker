// Korte samenvatting van schema en trainingen voor het Docentdashboard op de eigen laptop.
// Bewust zonder hartslag, klachten, migraine en lichaamsmetingen. Alleen een pagina op deze computer krijgt hem.
import * as store from './store.js';
import * as plan from './plan.js';
import * as fitness from './fitness.js';
import { prognose, trainingsZin } from './prognose.js';
import { addDays, mondayOf, daysBetween } from './util.js';

/** Het adres van het dashboard waar deze app in staat, of null. */
export function lokaleOuder(w = window) {
  const o = w.top !== w && w.location.ancestorOrigins && w.location.ancestorOrigins[0];
  return o && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(o) ? o : null;
}

/** dagPlan(datum) geeft de training van die dag, zoals op Overzicht. */
export function maak(today, acts, dagPlan) {
  const s = store.get('settings') || {}, weeks = plan.weeks();
  const dag = (d) => { const p = dagPlan(d); return p ? { t: p.t, klaar: !!p.done } : null; };
  const uit = {
    v: 1, datum: today, vandaag: dag(today), morgen: dag(addDays(today, 1)),
    races: [plan.MARATHON, plan.ROTTERDAM].map((r) => ({ naam: r.name, datum: r.date, dagen: daysBetween(today, r.date) })).filter((r) => r.dagen >= 0),
    week: null, weken: [], prognose: null,
    laatste: acts.filter((a) => a.category === 'run' && a.date <= today).slice(0, 3).map((a) => ({ datum: a.date, soort: a.type, km: a.distanceKm || 0, sec: a.durationSec || 0 }))
  };
  const i = weeks.findIndex((w) => today >= w.start && today <= plan.weekEnd(w));
  if (i >= 0 && !fitness.active(today)) {
    const w = weeks[i], list = plan.actsInWeek(acts, w.start), st = plan.stats(list), ev = plan.evaluate(w, st, today);
    uit.week = {
      nr: i + 1, van: weeks.length, start: w.start, fase: w.fase || '', focus: w.focus || '', oordeel: ev.over ? 'Te veel' : ev.label,
      km: st.km, doelKm: plan.target(w), lang: st.longest, doelLang: +w.lang || 0, gym: st.gymDays, doelGym: +w.gym || 0,
      dagen: plan.dayPlan(w, s, list).map((r) => ({ d: r.d, t: r.t, klaar: !!r.done }))
    };
  }
  for (let k = 7; k >= 0; k--) {
    const start = addDays(mondayOf(today), -7 * k), w = weeks.find((x) => x.start === start);
    if (w) uit.weken.push({ start, km: plan.stats(plan.actsInWeek(acts, start)).km, doel: plan.target(w) });
  }
  const p = prognose(acts, today), x = p.recent || p.best;
  if (x) uit.prognose = { sec: Math.round(x.t), doel: s.goalSec || 4 * 3600, uitleg: x.voluit ? '' : trainingsZin(today) };
  return uit;
}
