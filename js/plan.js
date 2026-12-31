// Trainingsschema van 12 oktober 2026 tot de marathon van 20 maart 2027,
// daarna 3 weken naar Rotterdam (11 april 2027).
// Vast weekritme: ma sportschool (nooit hardlopen), di rust, wo kwaliteit, do sportschool, vr rustig, za/zo lange duurloop.
import * as store from './store.js';
import { addDays, mondayOf, daysBetween, fmtKm, fmtPace, fmtDur } from './util.js';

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

const S = () => store.get('settings') || {};

// ---------- grens voor rustig lopen (hartslag) ----------
/** Onder deze hartslag loop je rustig. Aan te passen bij Meer → Instellingen. */
export const easyHr = () => S().easyHr || 145;
/** In het schema staat altijd 145 bewaard; op het scherm staat jouw eigen grens. */
export const toon = (t) => (t || '').replace(/≤145 bpm/g, `≤${easyHr()} bpm`);
export const bewaarTekst = (t) => (t || '').split(`≤${easyHr()} bpm`).join('≤145 bpm');

// ---------- vaste loopdagen ----------
export const standaardDagen = () => ({ dov: S().dovDag === 'do' ? 'do' : 'vr', lang: S().langDag || '' });
/** Op welke dag loop je deze week rustig ('do' of 'vr') en lang ('za', 'zo' of '' = maakt niet uit)? */
export const dovDag = (w) => w.dovDag || standaardDagen().dov;
export const langDag = (w) => w.langDag ?? standaardDagen().lang;

// ---------- zelf dagen kiezen ----------
// Zelf gekozen dagen staan als tekst in de week, bijvoorbeeld "wo3 vr4": alleen wat afwijkt van het vaste ritme. 0 = maandag.
export const DAG = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'];
export const LOPEN = ['wo', 'vr', 'lang'];
/** De gewone dag van elke training: ma en do zijn de sportschooldagen. */
export const basisDagen = (w) => ({ ma: 0, wo: 2, do: 3, vr: dovDag(w) === 'do' ? 3 : 4, lang: langDag(w) === 'za' ? 5 : 6 });
export function dagen(w) {
  const d = basisDagen(w);
  for (const [, k, n] of (w.dagen || '').matchAll(/(ma|do|wo|vr|lang)([0-6])/g)) if (k !== 'lang' || !raceIn(w)) d[k] = Number(n);
  return d;
}
export const eigenDagen = (w) => !!w.dagen;
/** Zet gekozen dagen om naar de tekst die in de week wordt bewaard. null = het vaste ritme. */
export function dagenTekst(w, keus) {
  const b = basisDagen(w);
  return Object.keys(b).filter((k) => keus[k] != null && keus[k] !== b[k]).map((k) => k + keus[k]).join(' ') || null;
}
/** Verplaats een training. Staat er op die dag al een loop, dan ruilen ze van dag. Is de oude dag voorbij (voor "vanaf"), dan krijgt die loop de eerste vrije dag. */
export function verplaats(d, k, naar, vanaf = 0) {
  const n = { ...d, [k]: naar }, ander = LOPEN.includes(k) && LOPEN.find((x) => x !== k && d[x] === naar);
  if (ander) {
    n[ander] = d[k];
    if (d[k] < vanaf) { const vrij = [0, 1, 2, 3, 4, 5, 6].find((x) => x >= vanaf && !LOPEN.some((l) => l !== ander && n[l] === x)); if (vrij != null) n[ander] = vrij; }
  }
  return n;
}

// ---------- marathontempo volgt je doeltijd ----------
const MARA = 42.195;
const GOAL = 4 * 3600;
// Doeltijd die op een datum gold: een nieuwe doeltijd verandert de beoordeling van oude lopen niet.
export function doelOp(date) {
  const s = S(), oud = date && (s.doelen || []).find((x) => date < x.tot);
  return oud ? oud.sec : s.goalSec || GOAL;
}
// Hele seconden per km die net onder de doeltijd uitkomen (4:00:00 wordt 5:41/km).
const racePace = (goal) => Math.floor((goal - 1) / MARA);
/** Marathontempo in seconden per km voor de trainingen: 4:00:00 geeft 5:40. */
export const mtSec = (date) => racePace(doelOp(date)) - 1;
/** Rustig tempo [snel, langzaam]: vast, maar nooit sneller dan je marathontempo. */
export const rustigSec = () => { const lo = Math.max(375, Math.ceil((mtSec() + 10) / 5) * 5); return [lo, lo + 30]; };
const kmu = (sec) => fmtKm(3600 / sec, 1);
/** Zet het tempo dat bij de doeltijd hoort in een trainingstekst. */
export const metTempo = (t, goal = S().goalSec || GOAL) => (t || '')
  .replace(/(marathontempo \()\d:\d\d(\/km\))/i, `$1${fmtPace(racePace(goal) - 1)}$2`)
  .replace(/(Marathon za 20 maart \()\d:\d\d(\/km\))/, `$1${fmtPace(racePace(goal))}$2`);
function raceTekst() {
  const a = (store.get('race-' + MARATHON.date) || {}).a || racePace(S().goalSec || GOAL) * MARA;
  return `Doeltempo ${fmtPace(Math.round(a / MARA))}/km (eindtijd ${fmtDur(a).replace(/:\d\d$/, '')}) · zie je wedstrijdplan`;
}

function fromRow([start, fase, woT, wo, vrT, dov, langT, lang, gym, focus]) {
  return { id: 'week-' + start, kind: 'week', v: SCHEMA_V, start, fase, ma: 0, woT: metTempo(woT), wo, vrT, dov, langT: metTempo(langT), lang, gym, focus, status: 'normaal' };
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

/**
 * Liep je deze week veel meer dan gepland? Meer dan 15% te veel kilometers, of een lange loop die minstens 3 km en 20% te lang was.
 * Geeft null, of { ratio, km (te veel kilometers), lang (km dat de lange loop te lang was, of 0) }.
 */
export function teVeel(w, st) {
  if ((w.status && w.status !== 'normaal') || raceIn(w)) return null;
  const t = target(w), ratio = t ? st.km / t : 1;
  const lang = w.lang && st.longest >= w.lang + 3 && st.longest > w.lang * 1.2 ? Math.round((st.longest - w.lang) * 10) / 10 : 0;
  return lang || ratio > 1.15 ? { ratio, km: Math.round((st.km - t) * 10) / 10, lang } : null;
}

// Beoordeling van een week: groen = op koers, oranje = bijna of te veel, rood = achter.
export function evaluate(w, st, today) {
  if (w.status && w.status !== 'normaal') return { code: 'pause', icon: '–', label: STATUS[w.status] || w.status };
  if (today < w.start) return { code: 'future', icon: '', label: 'Gepland' };
  const t = target(w);
  const kmR = t ? st.km / t : 1;
  const lrR = w.lang ? st.longest / w.lang : 1;
  const over = teVeel(w, st);
  if (today <= weekEnd(w)) return { code: 'now', icon: '•', label: 'Deze week', kmR, lrR, over };
  if (over) return { code: 'warn', icon: '↑', label: 'Te veel', kmR, lrR, over };
  if (kmR >= 0.9 && lrR >= 0.9) return { code: 'good', icon: '✓', label: 'Op koers', kmR, lrR };
  if (kmR >= 0.7) return { code: 'warn', icon: '!', label: 'Bijna', kmR, lrR };
  return { code: 'bad', icon: '✕', label: 'Achter', kmR, lrR };
}

/** Hoe zwaar mag kracht deze week? Het schema en de pagina Kracht gebruiken dezelfde regel. */
export function krachtSoort(w) {
  const f = w.focus || '';
  if (raceIn(w) || /geen kracht/i.test(f)) return 'geen';
  if (/herstel na de marathon/i.test(f) || w.start === addDays(mondayOf(MARATHON.date), 7)) return 'herstel';
  return /alleen licht/i.test(f) || w.fase === 'Rotterdam' ? 'licht' : 'gewoon';
}

/** Hoort bij deze loop een training met tempo, of is het een wedstrijd? Dan telt hij niet als rustige loop. */
export function zwaarGepland(a) {
  if ([MARATHON, ROTTERDAM].some((r) => r.date === a.date) && a.distanceKm >= 40) return true;
  const w = store.get('week-' + mondayOf(a.date));
  if (!w || daysBetween(w.start, a.date) < 5 || !(a.distanceKm >= w.lang * 0.6)) return false;
  return /voluit|marathontempo|drempel/i.test(w.langT || '');
}

// Tempozones (uit je eigen data; marathontempo volgt je doeltijd). Loopbandsnelheid staat erbij in km/u.
export const ZONES = {
  get rustig() { const [a, b] = rustigSec(); return `Rustig: onder ${easyHr()} bpm (${fmtPace(a)}–${fmtPace(b)}/km · loopband ${kmu(b)}–${kmu(a)} km/u)`; },
  get mt() { const s = mtSec(); return `Marathontempo: ${fmtPace(s)}/km (loopband ${kmu(s)} km/u)`; },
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
export const runSlots = (w) => {
  const d = dagen(w);
  return [
    { slot: 'wo', off: d.wo, text: toon(w.woT), km: w.wo },
    { slot: 'vr', off: d.vr, text: toon(w.vrT), km: w.dov },
    { slot: 'lang', off: d.lang, text: toon(w.langT), km: w.lang }
  ];
};
const VOLUIT = /voluit/i;
/** De test in deze week: { slot, off, text, km, testKm }, of null. */
export function testIn(w) {
  const s = runSlots(w).find((x) => VOLUIT.test(x.text));
  if (!s) return null;
  const m = s.text.match(/(\d+) km voluit/);
  return { ...s, testKm: m ? Number(m[1]) : 21.1 };
}
/** De eerstvolgende test uit het schema: { date, naam }, of null. */
export function volgendeTest(today) {
  for (const w of weeks()) {
    if (w.status && w.status !== 'normaal') continue;
    const t = testIn(w), date = t && addDays(w.start, t.off);
    if (t && date >= today) return { date, naam: t.testKm > 21 ? 'halve marathon-test' : `test van ${t.testKm} km` };
  }
  return null;
}

export const isTempo = (t) => /drempel|interval|tempo|voluit|km op/i.test(t || '');
/** Staat er op deze dag een training met tempo in het schema? null = die dag staat er geen loop. */
export function tempoOp(date) {
  const w = store.get('week-' + mondayOf(date));
  const s = w && runSlots(w).find((x) => x.off === daysBetween(w.start, date) && x.km);
  return s ? isTempo(s.text) : null;
}

/** Hoort deze datum bij een week waarin je zelf dagen hebt gekozen? */
export const zelfGekozen = (date) => eigenDagen(store.get('week-' + mondayOf(date)) || {});

export function dayPlan(w0, s, weekActs = []) {
  const w = { ...w0, woT: toon(w0.woT), vrT: toon(w0.vrT), langT: toon(w0.langT), dovDag: dovDag(w0), langDag: langDag(w0) };
  const race = raceIn(w);
  const done = (days, cat) => weekActs.some((a) => a.category === cat && days.includes(new Date(a.date + 'T12:00').getDay()));
  const soort = krachtSoort(w);
  const light = soort === 'licht';
  const noGym = soort === 'geen' || soort === 'herstel';
  const rows = [
    { d: 'Ma', done: done([1], 'gym'), t: noGym ? 'Rust of 20\' crosstrainer heel rustig – niet hardlopen' : light ? 'Sportschool licht: 20\' crosstrainer (±130 bpm) + bovenlichaam – niet hardlopen' : 'Sportschool: 20\' crosstrainer (±130 bpm) + bovenlichaam – niet hardlopen', hr: '' },
    { d: 'Di', done: false, t: 'Rust (wandelen of fietsen mag)', hr: '' },
    { d: 'Wo', slot: 'wo', done: done([3], 'run'), t: w.wo ? `${w.woT || 'Kwaliteitstraining'} · ±${fmtKm(w.wo)} km` : (w.woT || 'Rust'), hr: w.wo ? hrFor(w.woT || 'drempel') : '' },
    { d: 'Do', done: done([4], 'gym'), t: noGym ? 'Geen kracht' : light ? 'Sportschool licht – full body' : 'Sportschool full body, accent op benen', hr: '' },
    { d: 'Vr', slot: 'vr', done: done([4, 5], 'run'), t: w.dov ? `${w.vrT || 'Rustig'} · ${fmtKm(w.dov)} km` : 'Rust', hr: w.dov ? hrFor(w.vrT || 'rustig') : '' }
  ];
  if (eigenDagen(w0)) return eigenRijen(w0, rows, race, noGym, weekActs);
  // Sportschool op dinsdag in plaats van maandag: maandag en dinsdag omdraaien.
  if (!rows[0].done && done([2], 'gym')) {
    const ma = rows[0], di = rows[1];
    rows[0] = { ...di, d: 'Ma', t: di.t + ' (gewisseld met dinsdag)' };
    rows[1] = { ...ma, d: 'Di', done: true };
  }
  // Rustige loop bewust op donderdag gezet: kracht en lopen op één dag, vrijdag vrij.
  if (w.dovDag === 'do' && w.dov) {
    const gym = rows[3], run = rows[4];
    rows[3] = { d: 'Do', slot: 'vr', run: true, done: run.done && (noGym || gym.done), t: noGym ? run.t : `${run.t} + ${gym.t.charAt(0).toLowerCase() + gym.t.slice(1)}`, hr: run.hr };
    rows[4] = { d: 'Vr', done: false, t: 'Rust', hr: '' };
  } else if (!noGym && !rows[3].done && done([5], 'gym')) {
    const dn = rows[3], vr = rows[4];
    rows[3] = { ...vr, d: 'Do', t: vr.t + ' (gewisseld met vrijdag)' };
    rows[4] = { ...dn, d: 'Vr', done: true };
  }
  if (race) {
    rows.push({ d: race.date === MARATHON.date ? 'Za' : 'Zo', race: true, done: weekActs.some((a) => a.date === race.date && a.distanceKm >= 40),
      t: `${race.name} – 42,2 km`, hr: race === MARATHON ? raceTekst() : 'Rustig starten · zie je wedstrijdplan' });
  } else if (!w.lang) {
    rows.push({ d: w.langDag === 'za' ? 'Za' : w.langDag === 'zo' ? 'Zo' : 'Za/zo', slot: 'lang', done: false, t: 'Rust', hr: '' });
  } else {
    rows.push({ d: w.langDag === 'za' ? 'Za' : w.langDag === 'zo' ? 'Zo' : 'Za/zo', slot: 'lang', lang: true, km: w.lang, done: done([0, 6], 'run'), t: `${w.langT || 'Lange duurloop'} · ${fmtKm(w.lang)} km`, hr: hrFor(w.langT || 'rustig') });
  }
  return rows;
}

// Dagen van een week waarin je zelf dagen hebt gekozen: elke training staat precies op de gekozen dag.
function eigenRijen(w, basis, race, noGym, weekActs) {
  const d = dagen(w), alle = runSlots(w).filter((s) => !(race && s.slot === 'lang')), slots = alle.filter((s) => s.km);
  const hr = { wo: 'drempel', vr: 'rustig', lang: 'rustig' };
  const op = (off, cat) => weekActs.some((a) => a.date === addDays(w.start, off) && a.category === cat && (cat !== 'run' || a.distanceKm >= 3));
  const vrijeKeus = !race && langDag(w) === '' && !/lang/.test(w.dagen) && ![d.ma, d.do, d.wo, d.vr].includes(5);
  const rows = [];
  DAG.forEach((naam, off) => {
    if (race && addDays(w.start, off) === race.date) {
      rows.push({ d: naam, race: true, done: weekActs.some((a) => a.date === race.date && a.distanceKm >= 40), t: `${race.name} – 42,2 km`, hr: race === MARATHON ? raceTekst() : 'Rustig starten · zie je wedstrijdplan' });
      return;
    }
    const run = slots.find((s) => s.off === off), gyms = noGym ? [] : [[d.ma, basis[0].t], [d.do, basis[3].t]].filter((g) => g[0] === off).map((g) => g[1].split(' – niet hardlopen')[0]);
    if (vrijeKeus && off === 5) return;
    const samen = vrijeKeus && off === 6, tekst = gyms.map((g, i) => (run || i ? g.charAt(0).toLowerCase() + g.slice(1) : g));
    const loop = run && `${run.text || (run.slot === 'lang' ? 'Lange duurloop' : 'Rustig')} · ${fmtKm(run.km)} km`;
    rows.push({ d: samen ? 'Za/zo' : naam, slot: (run || alle.find((s) => s.off === off) || {}).slot, run: !!run, gym: !!gyms.length, ...(run && run.slot === 'lang' ? { lang: true, km: run.km } : {}),
      done: (!!run || !!gyms.length) && (!run || op(off, 'run') || (samen && op(5, 'run'))) && (!gyms.length || op(off, 'gym')),
      t: [loop, ...tekst].filter(Boolean).join(' + ') || 'Rust', hr: run ? hrFor(run.text || hr[run.slot]) : '' });
  });
  return rows;
}
