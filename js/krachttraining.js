// De twee vaste krachttrainingen en hoe zwaar ze zijn in elke week van het marathonschema.
import * as plan from './plan.js';
import * as fitness from './fitness.js';
import { addDays, mondayOf, weekday } from './util.js';

// doel: herhalingen of seconden zoals je ze ziet; werk: seconden per set (per kant); rust: seconden na een set.
const BENEN = true;
export const TRAININGEN = {
  ma: {
    naam: 'Maandag', titel: 'Bovenlichaam en buik', opwarmen: 0,
    start: 'Je 20 minuten crosstrainer komen hier nog bij. Heb je weinig tijd, sla dan de laatste twee oefeningen over.',
    delen: [
      ['Bovenlichaam', [
        { id: 'machine-chest-press', sets: 3, doel: '8–10', werk: 38, rust: 60 },
        { id: 'machine-seated-cable-row', sets: 3, doel: '8–10', werk: 38, rust: 60 },
        { id: 'dumbbell-seated-overhead-press', sets: 2, doel: '10', werk: 40, rust: 60 },
        { id: 'lat-pulldown', sets: 2, doel: '10', werk: 40, rust: 60 }
      ]],
      ['Buik en romp', [
        { id: 'reverse-crunch', sets: 2, doel: '12', werk: 40, rust: 45 },
        { id: 'cable-pallof-press', sets: 2, doel: '10', kant: 'kant', werk: 40, rust: 30 }
      ]],
      ['Knieën en heupen, licht', [
        { id: 'banded-monster-walk', sets: 2, doel: '10', kant: 'kant', werk: 25, rust: 30 },
        { id: 'front-plank-on-elbows', sets: 2, doel: '30–45 sec', werk: 40, rust: 45 }
      ]]
    ]
  },
  do: {
    naam: 'Donderdag', titel: 'Benen, bovenlichaam en buik', opwarmen: 5,
    start: 'Begin met 5 minuten rustig op de crosstrainer en één lichte set op de leg press.',
    delen: [
      ['Benen en knieën', [
        { id: 'machine-leg-press', sets: 3, doel: '6–8', werk: 32, rust: 120, benen: BENEN },
        { id: 'barbell-romanian-deadlift', sets: 3, doel: '8', werk: 32, rust: 120, benen: BENEN },
        { id: 'single-leg-step-down', sets: 2, doel: '8', kant: 'been', werk: 32, rust: 60, benen: BENEN },
        { id: 'seated-leg-curl', sets: 2, doel: '10', werk: 40, rust: 60, benen: BENEN },
        { id: 'standing-calf-raise-machine', sets: 3, doel: '10–12', werk: 45, rust: 60, benen: BENEN }
      ]],
      ['Bovenlichaam', [
        { id: 'dumbbell-incline-bench-press', sets: 2, doel: '10', werk: 40, rust: 60 },
        { id: 'chest-supported-dumbbell-row', sets: 2, doel: '10', werk: 40, rust: 60 },
        { id: 'cable-rope-face-pulls', sets: 2, doel: '12', werk: 45, rust: 45 }
      ]],
      ['Buik en romp', [
        { id: 'kneeling-cable-crunch', sets: 2, doel: '12', werk: 45, rust: 45 },
        { id: 'elbow-side-plank', sets: 2, doel: '30 sec', kant: 'kant', werk: 30, rust: 30 }
      ]]
    ],
    knie: 'Gevoelige knie vandaag? Zak bij de leg press minder diep, neem minder gewicht en vervang de step-down door de <a href="#/kracht/wall-sit">muurzit</a>: 3 × 30–45 seconden.'
  }
};

// Oefeningen die je knieën sterker maken of er minder druk op zetten: bovenbeen, heup en kuit.
export const KNIE = new Set(['single-leg-step-down', 'wall-sit', 'split-squat-isometric-hold', 'bodyweight-box-squat', 'machine-leg-press', 'machine-leg-extension',
  'dumbbell-step-up-low', 'single-leg-balance-reach', 'seated-leg-curl', 'single-leg-glute-bridge', 'banded-clamshell', 'banded-monster-walk', 'machine-hip-abduction', 'machine-seated-calf-raise']);

export const doelTekst = (x) => `${x.sets} × ${x.doel}${x.kant ? ' per ' + x.kant : ''}`;
const minuten = (t, delen) => Math.round(t.opwarmen + delen.flatMap((d) => d[1]).reduce((s, x) => s + x.sets * (x.werk * (x.kant ? 2 : 1) + x.rust) + 60, 0) / 60);

// Welke week hoort bij deze training? Na de trainingsdag (met een dag speling om te wisselen) telt de volgende week.
export function weekVan(dag, vandaag) {
  const d = (weekday(vandaag) + 6) % 7; // 0 = maandag
  const start = mondayOf(vandaag);
  return d > (dag === 'ma' ? 1 : 4) ? addDays(start, 7) : start;
}

/** Zwaarte van een week: { soort, titel, tekst }. */
export function weekSoort(start) {
  const gewoon = { soort: 'gewoon', titel: 'Gewone week', tekst: 'Stop als je nog 2 à 3 herhalingen over hebt. Haal je in alle sets het hoogste aantal, neem dan de volgende keer iets meer gewicht.' };
  if (fitness.active(start)) return gewoon;
  const w = plan.weeks().find((x) => x.start === start);
  if (!w) return gewoon;
  const f = w.focus || '';
  if (w.status === 'ziek') return { soort: 'geen', titel: 'Geen kracht', tekst: 'Je staat deze week op ziek. Begin weer als je helemaal beter bent.' };
  const k = plan.krachtSoort(w);
  if (k === 'geen') return { soort: 'geen', titel: 'Geen kracht', tekst: 'Wedstrijdweek: je benen moeten fris zijn.' };
  if (k === 'herstel') return { soort: 'geen', titel: 'Geen kracht', tekst: 'Herstelweek na de marathon. Rustig wandelen of fietsen mag.' };
  if (k === 'licht') return { soort: 'licht', titel: 'Lichte week', tekst: 'Hoogstens 2 sets, met ongeveer de helft van je gewone gewicht. Je hoort er niet moe van te worden.' };
  if (/piekweek/i.test(f)) return { soort: 'piek', titel: 'Piekweek', tekst: 'Hoogstens 2 sets voor je benen, vanwege je langste duurloop. De rest blijft gelijk.' };
  if (/herstelweek|testweek/i.test(f)) return { soort: 'minder', titel: /testweek/i.test(f) ? 'Testweek' : 'Herstelweek', tekst: 'Oefeningen van 3 sets doe je met 2 sets, met je gewone gewicht.' };
  if (start >= '2026-12-28' && start <= '2027-01-04') return { soort: 'minder', titel: 'Opstartweek', tekst: 'Begin licht: hoogstens 2 sets, en stop als je nog 4 herhalingen over hebt. Zo krijg je minder spierpijn bij je lange duurloop.' };
  return gewoon;
}

// Bij een gevoelige knie: lichtere leg press en de muurzit in plaats van de step-down.
const RUSTIGE_KNIE = {
  'machine-leg-press': { sets: 2, doel: '12, licht en minder diep', werk: 45 },
  'single-leg-step-down': { id: 'wall-sit', sets: 3, doel: '30–45 sec', kant: undefined, werk: 40 }
};

/** De training van een dag, met het aantal sets voor deze week. */
export function training(dag, start, knie = false) {
  const t = TRAININGEN[dag], week = weekSoort(start);
  const delen = t.delen.map(([naam, lijst]) => [naam, lijst.map((x) => (knie && RUSTIGE_KNIE[x.id] ? { ...x, ...RUSTIGE_KNIE[x.id] } : x)).map((x) => ({
    ...x, sets: ['minder', 'licht'].includes(week.soort) || (week.soort === 'piek' && x.benen) ? Math.min(2, x.sets) : x.sets
  }))]);
  return { ...t, week, delen, minuten: minuten(t, delen) };
}

/** Welke training hoort bij de tekst van vandaag in het schema? */
export const dagVan = (tekst) => (/bovenlichaam/i.test(tekst) && !/benen|full body/i.test(tekst) ? 'ma' : 'do');
