// Voorbeelden van trainingen, zodat je in het schema kunt kiezen in plaats van typen.
// De teksten zijn zo geschreven dat de app er zelf de stappen voor je horloge van maakt (workouts.js).
import * as plan from './plan.js';
import { build, P } from './workouts.js';
import { fmtKm } from './util.js';

const R = 'Rustig ≤145 bpm';
export const VELD = { wo: ['woT', 'wo'], vr: ['vrT', 'dov'], lang: ['langT', 'lang'] };
// km 0 = houd de kilometers die er al staan.
const KORT = [
  ['Rustig', [[R, 0], ['Rustig + 4 versnellingen', 0], ['Rustig + 6 versnellingen', 0]]],
  ['Drempel', [["4×5' drempel, 2' dribbel", 9], ["5×5' drempel, 2'30 dribbel", 10], ["3×8' drempel, 2' dribbel", 11], ["2×12' drempel, 3' dribbel", 11], ["3×10' drempel, 2' dribbel", 12], ["2×15' drempel, 3' dribbel", 12], ["25' aaneengesloten tempo (5:20/km)", 10]]],
  ['Interval', [["6×1 km op 5:00/km, 2' dribbel", 10], ["8×1 km op 4:55–5:00/km, 2' dribbel", 12]]],
  ['Marathontempo', [["4×2 km marathontempo, 2' dribbel", 11], ["3×3 km marathontempo (5:40/km), 1' dribbel", 13], ['12 km waarvan 8 km marathontempo', 12]]],
  ['Test', [['Test: 10 km voluit', 14]]]
];
const LANG = [
  ['Rustig', [[R, 0]]],
  ['Marathontempo', [['Rustig, laatste 5 km op marathontempo', 0], ['Rustig, laatste 8 km op marathontempo', 0], ['Rustig met 10 km marathontempo', 0], ['Rustig met 2×8 km marathontempo', 0]]],
  ['Test', [['Test: halve marathon voluit (+ in- en uitlopen)', 25]]]
];
// Wat past er bij de fase? Een herstel- of testweek blijft licht.
const PAST = {
  Basis: ["3×8' drempel, 2' dribbel", "5×5' drempel, 2'30 dribbel"],
  Opbouw: ["2×12' drempel, 3' dribbel", "6×1 km op 5:00/km, 2' dribbel"],
  Specifiek: ["3×3 km marathontempo (5:40/km), 1' dribbel", "8×1 km op 4:55–5:00/km, 2' dribbel"],
  Taper: ["4×2 km marathontempo, 2' dribbel", "4×5' drempel, 2' dribbel"],
  licht: ["4×5' drempel, 2' dribbel", R]
};
function past(w, slot) {
  if (slot === 'vr') return [R, 'Rustig + 6 versnellingen'];
  const licht = /herstel|testweek/i.test(w.focus || '') || plan.raceIn(w) || w.fase === 'Rotterdam';
  if (slot === 'lang') return w.fase === 'Specifiek' && !licht ? [R, 'Rustig, laatste 8 km op marathontempo'] : [R];
  return licht ? PAST.licht : PAST[w.fase] || PAST.licht;
}

const totaal = (b) => b.segs.reduce((s, x) => s + (x.km || x.sec / P[x.z].s), 0);
/** Het kleinste aantal kilometers waar deze training in past. */
export function minKm(tekst) {
  for (let k = 3; k < 45; k++) { const b = build(tekst, k); if (!b || totaal(b) <= k + 0.6) return k; }
  return 3;
}
/** Sommige teksten noemen het totaal zelf ("12 km waarvan 8 km …"): die loopt mee als je de kilometers verandert. */
export const metKm = (tekst, km) => tekst.replace(/^\d+(?:,\d+)? km (?=waarvan|met)/, `${fmtKm(km)} km `).replace(/ \(2 km in- en uitlopen\)$/, km === 14 ? '$&' : '');

/** Alles waaruit je kunt kiezen: { nu, voorstel: [{ t, km, label }], groepen: [[naam, [{ t, km }]]] }. */
export function keuzes(w, slot) {
  const [tx, kk] = VELD[slot], def = plan.defaultFor(w.start) || {};
  const std = (slot === 'wo' ? 0 : +w[kk] || +def[kk]) || (slot === 'lang' ? 20 : 8);
  const maak = ([t, km]) => { const tekst = plan.metTempo(t); return { t: tekst, km: km || Math.max(std, minKm(tekst)) }; };
  const groepen = (slot === 'lang' ? LANG : KORT).map(([n, l]) => [n, l.map(maak)]);
  const alle = groepen.flatMap((g) => g[1]), nu = { t: w[tx] || (+w[kk] ? R : 'Rust'), km: +w[kk] || 0, label: 'Nu gepland' };
  if (!nu.km) nu.t = 'Rust';
  const voorstel = [nu];
  const erbij = (x, label) => { if (x && x.km && !voorstel.some((y) => y.t === x.t && (y.km === x.km || label !== 'Uit je schema'))) voorstel.push({ ...x, label }); };
  erbij(def[tx] && { t: def[tx], km: +def[kk] }, 'Uit je schema');
  for (const t of past(w, slot)) erbij(alle.find((x) => x.t === plan.metTempo(t)), 'Past bij deze week');
  return { nu, voorstel, groepen };
}

/** Eén zin uitleg: in- en uitlopen, en hoe lang je ongeveer bezig bent. */
export function uitleg(tekst, km) {
  const b = build(tekst, km);
  if (!b) return km ? '' : 'Deze dag loop je niet.';
  const g = b.segs, kern = g.length > 2 && g[0].z === 'R' && g[g.length - 1].z === 'R';
  return `${kern ? `${fmtKm(g[0].km)} km inlopen en ${fmtKm(g[g.length - 1].km)} km uitlopen. ` : ''}Ongeveer ${Math.round(b.sec / 60 / 5) * 5} minuten.`;
}

/** De velden die in de week veranderen. */
export function wijziging(slot, tekst, km) {
  const [tx, kk] = VELD[slot], rust = !(km > 0) || /^rust\b/i.test(tekst);
  return rust ? { [tx]: 'Rust', [kk]: 0 } : { [tx]: plan.bewaarTekst(tekst.trim()) || R, [kk]: km };
}
