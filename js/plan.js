// Trainingsschema: 23 weken van 12 oktober 2026 tot de marathon van 20 maart 2027,
// daarna 3 weken naar Rotterdam (11 april 2027).
// Vast weekritme: ma sportschool (nooit hardlopen), di rust, wo kwaliteit, do sportschool, vr rustig, za/zo lange duurloop.
import * as store from './store.js';
import { addDays, fmtKm } from './util.js';

export const MARATHON = { date: '2027-03-20', name: 'Marathon', short: 'za 20 maart' };
export const ROTTERDAM = { date: '2027-04-11', name: 'Marathon Rotterdam', short: 'zo 11 april' };
export const PLAN_START = '2026-10-12';
export const SCHEMA_V = 2;
export const STATUS = { normaal: 'Normaal', ziek: 'Ziek', gemist: 'Gemist', vakantie: 'Vakantie' };
export const FASEN = { Basis: '#7FA35E', Opbouw: '#2F7489', Specifiek: '#23395B', Taper: '#9FAEB2', Race: '#F2C230', Rotterdam: '#F2C230' };

// [maandag van de week, fase, woensdag, wo-km, vrijdag, vr-km, lange duurloop, lang-km, sportschool, notitie]
const DEFAULTS = [
  ["2026-10-12", "Basis", "6×4' drempel (5:20–5:30/km), 2' dribbel", 9, "Rustig ≤145 bpm", 6, "Halve marathon, rustig ≤145 bpm", 21.1, 2, "Vaste halve marathon; deze week extra rustig na je halve van 11 okt"],
  ["2026-10-19", "Basis", "6×4' drempel, 2' dribbel", 9, "Rustig ≤145 bpm", 7, "Halve marathon, rustig ≤145 bpm", 21.1, 2, ""],
  ["2026-10-26", "Basis", "5×5' drempel, 2'30 dribbel", 10, "Rustig ≤145 bpm", 7, "Halve marathon, rustig ≤145 bpm", 21.1, 2, ""],
  ["2026-11-02", "Basis", "4×4' drempel, 2' dribbel", 7, "Rustig ≤145 bpm", 6, "Rustig ≤145 bpm", 16, 2, "Herstelweek"],
  ["2026-11-09", "Basis", "5×5' drempel, 2'30 dribbel", 10, "Rustig + 4 versnellingen van 20 s", 8, "Halve marathon, rustig ≤145 bpm", 21.1, 2, ""],
  ["2026-11-16", "Basis", "3×8' drempel, 2' dribbel", 11, "Rustig + 4 versnellingen", 8, "Halve marathon, rustig ≤145 bpm", 21.1, 2, ""],
  ["2026-11-23", "Basis", "3×8' drempel, 2' dribbel", 11, "Rustig + 6 versnellingen", 8, "Halve marathon, rustig ≤145 bpm", 21.1, 2, ""],
  ["2026-11-30", "Basis", "Test: 10 km voluit (2 km in- en uitlopen)", 14, "Rustig ≤145 bpm", 6, "Rustig ≤145 bpm", 16, 2, "Testweek: 10 km rond 52 min = op koers voor sub-4"],
  ["2026-12-07", "Opbouw", "2×12' drempel, 3' dribbel", 11, "Rustig + 6 versnellingen", 8, "Rustig ≤145 bpm", 23, 2, "Vanaf nu bouwt de lange duurloop weer op"],
  ["2026-12-14", "Opbouw", "6×1 km op 5:00/km, 2' dribbel", 10, "Rustig ≤145 bpm", 9, "Rustig ≤145 bpm", 25, 2, ""],
  ["2026-12-21", "Opbouw", "4×5' drempel, 2' dribbel", 9, "Rustig ≤145 bpm", 6, "Rustig ≤145 bpm", 18, 2, "Herstelweek (kerst)"],
  ["2026-12-28", "Opbouw", "25' aaneengesloten tempo (5:20/km)", 10, "Rustig + 6 versnellingen", 9, "Rustig ≤145 bpm", 27, 2, ""],
  ["2027-01-04", "Opbouw", "2×15' drempel, 3' dribbel", 12, "Rustig ≤145 bpm", 10, "Rustig ≤145 bpm", 28, 2, ""],
  ["2027-01-11", "Opbouw", "5×4' drempel, 2' dribbel", 9, "Rustig ≤145 bpm", 6, "Test: halve marathon voluit (+ in- en uitlopen)", 25, 2, "Testweek: halve onder 1:55 = sub-4 realistisch; 1:55–2:02 = mik op 4:10–4:15"],
  ["2027-01-18", "Specifiek", "3×3 km marathontempo (5:40/km), 1' dribbel", 13, "Rustig ≤145 bpm", 10, "Rustig ≤145 bpm", 29, 2, "Vanaf nu drinken en gels oefenen op de lange duurloop"],
  ["2027-01-25", "Specifiek", "8×1 km op 4:55–5:00/km, 2' dribbel", 11, "Rustig + 6 versnellingen", 10, "Rustig, laatste 8 km op marathontempo", 30, 2, ""],
  ["2027-02-01", "Specifiek", "4×5' drempel, 2' dribbel", 9, "Rustig ≤145 bpm", 8, "Rustig ≤145 bpm", 22, 2, "Herstelweek"],
  ["2027-02-08", "Specifiek", "12 km waarvan 8 km marathontempo", 12, "Rustig ≤145 bpm", 10, "Rustig ≤145 bpm", 32, 2, ""],
  ["2027-02-15", "Specifiek", "3×10' drempel, 2' dribbel", 12, "Rustig + 6 versnellingen", 10, "Rustig met 2×8 km marathontempo", 28, 2, ""],
  ["2027-02-22", "Specifiek", "14 km waarvan 10 km marathontempo", 14, "Rustig ≤145 bpm", 10, "Rustig, generale repetitie voeding en kleding", 33, 2, "Piekweek"],
  ["2027-03-01", "Taper", "2×15' drempel, 3' dribbel", 11, "Rustig ≤145 bpm", 8, "Rustig met 10 km marathontempo", 26, 2, "Kracht: alleen licht"],
  ["2027-03-08", "Taper", "4×2 km marathontempo, 2' dribbel", 10, "Rustig ≤145 bpm", 7, "Rustig, laatste 5 km marathontempo", 19, 2, "Kracht: alleen licht"],
  ["2027-03-15", "Race", "8 km met 3×1 km marathontempo", 8, "20' los + 3 versnellingen", 3, "Marathon za 20 maart (5:41/km)", 42.2, 1, "Geen kracht; extra slapen en koolhydraten laden"],
  ["2027-03-22", "Rotterdam", "Rust of 30' wandelen", 0, "Rustig ≤145 bpm", 5, "Rustig ≤145 bpm", 8, 1, "Herstel na de marathon – alleen rustig"],
  ["2027-03-29", "Rotterdam", "8 km met 4×1 km marathontempo", 8, "Rustig ≤145 bpm", 6, "Rustig ≤145 bpm", 16, 2, "Rustig opbouwen richting Rotterdam"],
  ["2027-04-05", "Rotterdam", "6 km met 3×1 km marathontempo", 6, "20' los + 3 versnellingen", 3, "Marathon Rotterdam zo 11 april", 42.2, 1, "Geen kracht; extra slapen en koolhydraten laden"]
];

function fromRow([start, fase, woT, wo, vrT, dov, langT, lang, gym, focus]) {
  return { id: 'week-' + start, kind: 'week', v: SCHEMA_V, start, fase, ma: 0, woT, wo, vrT, dov, langT, lang, gym, focus, status: 'normaal' };
}
export const defaultWeeks = () => DEFAULTS.map(fromRow);
export function defaultFor(start) { const r = DEFAULTS.find((x) => x[0] === start); return r ? fromRow(r) : null; }

// Zet een ouder schema (met maandagloop) om naar het huidige. Status (ziek/gemist) blijft bewaard.
export function migrate() {
  const defs = defaultWeeks();
  const ids = new Set(defs.map((w) => w.id));
  const put = [];
  for (const d of defs) {
    const cur = store.getRaw(d.id);
    if (!cur || cur.deleted || cur.v !== SCHEMA_V) put.push(cur && !cur.deleted && cur.status ? { ...d, status: cur.status } : d);
  }
  for (const w of store.all('week')) if (!ids.has(w.id)) put.push({ ...w, deleted: true });
  if (put.length) store.putMany(put);
  return put.length;
}
export const weeks = () => store.all('week').sort((a, b) => (a.start < b.start ? -1 : 1));
export const target = (w) => Math.round(((+w.ma || 0) + (+w.wo || 0) + (+w.dov || 0) + (+w.lang || 0)) * 10) / 10;
export const weekEnd = (w) => addDays(w.start, 6);

export function raceIn(w) {
  for (const r of [MARATHON, ROTTERDAM]) if (r.date >= w.start && r.date <= weekEnd(w)) return r;
  return null;
}

export function actsInWeek(acts, start) {
  const end = addDays(start, 6);
  return acts.filter((a) => a.date >= start && a.date <= end);
}

export function stats(list) {
  let km = 0, longest = 0, runs = 0, gymMin = 0;
  const gymDays = new Set();
  for (const a of list) {
    if (a.category === 'run') {
      km += a.distanceKm || 0; runs++;
      longest = Math.max(longest, a.distanceKm || 0);
      if (a.indoor) gymDays.add(a.date);
    } else if (a.category === 'gym') {
      gymDays.add(a.date);
      gymMin += (a.durationSec || 0) / 60;
    }
  }
  return { km: Math.round(km * 10) / 10, longest: Math.round(longest * 10) / 10, runs, gymDays: gymDays.size, gymMin: Math.round(gymMin) };
}

// Beoordeling van een week: groen = op koers, oranje = bijna, rood = achter.
export function evaluate(w, st, today) {
  if (w.status && w.status !== 'normaal') return { code: 'pause', icon: '–', label: STATUS[w.status] || w.status };
  if (today < w.start) return { code: 'future', icon: '', label: 'Gepland' };
  const t = target(w);
  const kmR = t ? st.km / t : 1;
  const lrR = w.lang ? st.longest / w.lang : 1;
  if (today <= weekEnd(w)) return { code: 'now', icon: '•', label: 'Deze week', kmR, lrR };
  if (kmR >= 0.9 && lrR >= 0.9) return { code: 'good', icon: '✓', label: 'Op koers', kmR, lrR };
  if (kmR >= 0.7) return { code: 'warn', icon: '!', label: 'Bijna', kmR, lrR };
  return { code: 'bad', icon: '✕', label: 'Achter', kmR, lrR };
}

// Tempozones (vast, uit je eigen data). Loopbandsnelheid staat erbij in km/u.
export const ZONES = {
  rustig: 'Rustig: onder 145 bpm (6:15–6:45/km · loopband 8,9–9,6 km/u)',
  mt: 'Marathontempo: 5:40/km (loopband 10,6 km/u)',
  drempel: 'Drempel: 5:15–5:30/km, 160–166 bpm (loopband 10,9–11,4 km/u)',
  interval: 'Interval: 4:55–5:05/km, boven 165 bpm (loopband 11,8–12,2 km/u)'
};
function hrFor(t) {
  const s = (t || '').toLowerCase();
  if (/test|voluit/.test(s)) return 'Voluit – warm in- en uitlopen';
  if (/drempel|tempo \(5:20/.test(s)) return ZONES.drempel;
  if (/\b1 km op|4:55|5:00\/km/.test(s)) return ZONES.interval;
  if (/marathontempo|5:40/.test(s)) return ZONES.mt + ' · rest rustig';
  if (/rustig|los/.test(s)) return ZONES.rustig;
  return '';
}

// Op welke dag (0 = maandag) staan de drie lopen van deze week?
export const runSlots = (w) => [
  { slot: 'wo', off: 2, text: w.woT, km: w.wo },
  { slot: 'vr', off: w.dovDag === 'do' ? 3 : 4, text: w.vrT, km: w.dov },
  { slot: 'lang', off: w.langDag === 'za' ? 5 : 6, text: w.langT, km: w.lang }
];

export function dayPlan(w, s, weekActs = []) {
  const race = raceIn(w);
  const done = (days, cat) => weekActs.some((a) => a.category === cat && days.includes(new Date(a.date + 'T12:00').getDay()));
  const light = /licht/i.test(w.focus || '');
  const noGym = /geen kracht/i.test(w.focus || '');
  const rows = [
    { d: 'Ma', done: done([1], 'gym'), t: noGym ? 'Rust of 20\' crosstrainer heel rustig – niet hardlopen' : 'Sportschool: 20\' crosstrainer (±130 bpm) + bovenlichaam – niet hardlopen', hr: '' },
    { d: 'Di', done: false, t: 'Rust (wandelen of fietsen mag)', hr: '' },
    { d: 'Wo', done: done([3], 'run'), t: w.wo ? `${w.woT || 'Kwaliteitstraining'} · ±${fmtKm(w.wo)} km` : (w.woT || 'Rust'), hr: w.wo ? hrFor(w.woT || 'drempel') : '' },
    { d: 'Do', done: done([4], 'gym'), t: noGym ? 'Geen kracht' : light ? 'Sportschool licht – full body' : 'Sportschool full body, accent op benen', hr: '' },
    { d: 'Vr', done: done([4, 5], 'run'), t: w.dov ? `${w.vrT || 'Rustig'} · ${fmtKm(w.dov)} km` : 'Rust', hr: w.dov ? hrFor(w.vrT || 'rustig') : '' }
  ];
  // Sportschool op dinsdag in plaats van maandag: maandag en dinsdag omdraaien.
  if (!rows[0].done && done([2], 'gym')) {
    const ma = rows[0], di = rows[1];
    rows[0] = { ...di, d: 'Ma', t: di.t + ' (gewisseld met dinsdag)' };
    rows[1] = { ...ma, d: 'Di', done: true };
  }
  // Rustige loop bewust op donderdag gezet: kracht en lopen op één dag, vrijdag vrij.
  if (w.dovDag === 'do' && w.dov) {
    const gym = rows[3], run = rows[4];
    rows[3] = { d: 'Do', run: true, done: run.done && (noGym || gym.done), t: noGym ? run.t : `${run.t} + ${gym.t.charAt(0).toLowerCase() + gym.t.slice(1)}`, hr: run.hr };
    rows[4] = { d: 'Vr', done: false, t: 'Rust', hr: '' };
  } else if (!noGym && !rows[3].done && done([5], 'gym')) {
    const dn = rows[3], vr = rows[4];
    rows[3] = { ...vr, d: 'Do', t: vr.t + ' (gewisseld met vrijdag)' };
    rows[4] = { ...dn, d: 'Vr', done: true };
  }
  if (race) {
    rows.push({ d: race.date === MARATHON.date ? 'Za' : 'Zo', race: true, done: weekActs.some((a) => a.date === race.date && a.distanceKm >= 40),
      t: `${race.name} – 42,2 km`, hr: race === MARATHON ? 'Doeltempo 5:41/km (eindtijd 3:59) · zie je wedstrijdplan' : 'Rustig starten · zie je wedstrijdplan' });
  } else {
    rows.push({ d: w.langDag === 'za' ? 'Za' : w.langDag === 'zo' ? 'Zo' : 'Za/zo', lang: true, km: w.lang, done: done([0, 6], 'run'), t: `${w.langT || 'Lange duurloop'} · ${fmtKm(w.lang)} km`, hr: hrFor(w.langT || 'rustig') });
  }
  return rows;
}
