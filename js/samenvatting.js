// Korte samenvatting van schema en trainingen voor het Docentdashboard op de eigen laptop.
// Bewust zonder hartslag, klachten, migraine en lichaamsmetingen. Alleen een pagina op deze computer krijgt hem.
import * as store from './store.js';
import * as plan from './plan.js';
import * as fitness from './fitness.js';
import * as groot from './groot.js';
import * as schoenen from './schoenen.js';
import * as bereikt from './bereikt.js';
import { isEasyRun } from './check.js';
import { prognose, trainingsZin } from './prognose.js';
import { addDays, mondayOf, daysBetween } from './util.js';

/** Het adres van het dashboard waar deze app in staat, of null. */
export function lokaleOuder(w = window) {
  const o = w.top !== w && w.location.ancestorOrigins && w.location.ancestorOrigins[0];
  return o && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(o) ? o : null;
}

const rond = (x, n = 10) => Math.round((x || 0) * n) / n;
/** Alles voor het grote overzicht (tabblad Marathon en tweede scherm). Mijlpalen over gewicht gaan nooit mee. */
function uitgebreid(today, acts, weeks) {
  const d = groot.gegevens(today, acts), toen = new Map(d.weken.map((w) => [w.start, w])), p = prognose(acts, today), t = plan.volgendeTest(today);
  const mijl = bereikt.split(bereikt.milestones().filter((m) => ['km', 'n', 'lr', 'hm'].includes(m.group)));
  const laatste = weeks.length ? weeks[weeks.length - 1].start : '', per = new Map(weeks.map((w) => [w.start, w])), schema = [];
  for (let s = d.van > today ? mondayOf(today) : mondayOf(d.van); s <= (laatste > today ? laatste : today); s = addDays(s, 7)) {
    const w = per.get(s), g = toen.get(s);
    schema.push({ start: s, doel: w ? plan.target(w) : 0, km: g ? g.st.km : 0, lang: g ? g.st.longest : 0, doelLang: w ? +w.lang || 0 : 0, fase: w ? w.fase || '' : '', race: w && plan.raceIn(w) ? plan.raceIn(w).name : '' });
  }
  const dagen = new Map();
  for (const a of acts) if (a.date >= d.van && a.date <= today && ['run', 'gym'].includes(a.category)) {
    const x = dagen.get(a.date) || { datum: a.date, km: 0, gym: false };
    if (a.category === 'gym') x.gym = true; else x.km = rond(x.km + (a.distanceKm || 0));
    dagen.set(a.date, x);
  }
  return {
    sinds: d.van, km: rond(d.lopen.reduce((s, x) => s + x.km, 0)), sec: Math.round(d.lopen.reduce((s, x) => s + x.a.durationSec, 0)), lopen: d.lopen.length,
    langste: rond(Math.max(0, ...d.lopen.map((x) => x.km))), schema, dagen: [...dagen.values()],
    rustig: d.lopen.filter((x) => isEasyRun(x.a)).map((x) => ({ datum: x.a.date, tempo: Math.round(x.tempo), km: rond(x.km) })).sort((a, b) => a.datum.localeCompare(b.datum)),
    prognoses: p.list.map((x) => ({ datum: x.a.date, sec: Math.round(x.t), km: rond(x.km), voluit: x.voluit })),
    conditie: groot.conditie(d.van, today).map((x) => ({ datum: x.date, fit: rond(x.ctl), moe: rond(x.atl) })),
    komend: weeks.filter((w) => w.start > today).slice(0, 3).map((w) => ({ start: w.start, km: plan.target(w), lang: +w.lang || 0, langT: plan.toon(w.langT), woT: plan.toon(w.woT), focus: w.focus || '' })),
    test: t ? { datum: t.date, naam: t.naam } : null,
    behaald: mijl.done.slice(0, 3).map((m) => ({ naam: m.title, datum: m.date })),
    volgende: mijl.next.slice(0, 4).map((m) => ({ naam: m.title, nog: bereikt.leftText(m), deel: rond(bereikt.progressOf(m), 100) })),
    schoenen: schoenen.shoes().filter((s) => !s.retired).map((s) => ({ naam: s.name, km: Math.round(schoenen.kmOf(s)), max: schoenen.MAX_KM })),
    laatste: d.lopen.map((x) => x.a).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))).slice(0, 8).map((a) => ({ datum: a.date, soort: a.type, km: rond(a.distanceKm), sec: a.durationSec }))
  };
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
  uit.groot = uitgebreid(today, acts, weeks);
  return uit;
}
