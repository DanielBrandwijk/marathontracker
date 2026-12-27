// Zoekt bij elk FIT-bestand de loop die al in de app staat. Maakt of wijzigt zelf nooit een loop.
export const VANAF = '2026-08-01';
export const MIN_KM = 2;
const MINUTEN = 5;

const minuut = (date, time) => Date.parse(`${date}T${time}:00Z`) / 60000;
export const zelfdeAfstand = (km, a) => Math.abs(km - a.distanceKm) <= Math.max(0.3, a.distanceKm * 0.03);
export const teltMee = (a) => a.category === 'run' && !a.deleted && a.distanceKm >= MIN_KM && a.date >= VANAF;

/**
 * fits: gelezen bestanden, acts: trainingen uit de app, bewaard: [{ id, actId }] die al gekoppeld zijn.
 * Geeft per bestand { status, act?, opties?, reden? } in dezelfde volgorde.
 * status: gekoppeld, kies, al, dubbel, bezet, geenloop, oud, kort
 */
export function koppel(fits, acts, bewaard = []) {
  const lopen = acts.filter(teltMee), opId = new Map(lopen.map((a) => [a.id, a]));
  const oud = bewaard.filter((x) => opId.has(x.actId)); // een gewiste loop telt niet meer
  const bezet = new Set(oud.map((x) => x.actId)), uit = [], paren = [], gezien = new Set();
  fits.forEach((f, i) => {
    if (!f.loop) { uit[i] = { status: 'geenloop' }; return; }
    if (gezien.has(f.id)) { uit[i] = { status: 'dubbel' }; return; }
    gezien.add(f.id);
    if (f.date < VANAF) { uit[i] = { status: 'oud' }; return; }
    const km = f.afstandM / 1000;
    if (km < MIN_KM) { uit[i] = { status: 'kort' }; return; }
    const al = oud.find((x) => x.id === f.id);
    if (al) { uit[i] = { status: 'al', act: opId.get(al.actId) }; return; }
    for (const a of lopen) {
      if (!a.time) continue;
      const v = Math.abs(minuut(a.date, a.time.slice(0, 5)) - minuut(f.date, f.time));
      if (v <= MINUTEN && zelfdeAfstand(km, a)) paren.push({ i, a, v: v + Math.abs(km - a.distanceKm) });
    }
  });
  // Beste paar eerst; elke loop krijgt hooguit één bestand.
  paren.sort((x, y) => x.v - y.v);
  for (const { i, a } of paren) if (!uit[i] && !bezet.has(a.id)) { bezet.add(a.id); uit[i] = { status: 'gekoppeld', act: a }; }
  fits.forEach((f, i) => {
    if (uit[i]) return;
    const vol = paren.find((x) => x.i === i);
    if (vol) { uit[i] = { status: 'bezet', act: vol.a }; return; }
    const km = f.afstandM / 1000, nu = minuut(f.date, f.time);
    const ver = (a) => Math.abs(minuut(a.date, (a.time || '12:00').slice(0, 5)) - nu);
    const opties = lopen.filter((a) => !bezet.has(a.id) && Math.abs(Date.parse(a.date) - Date.parse(f.date)) <= 864e5).sort((a, b) => ver(a) - ver(b));
    const dag = opties.filter((a) => a.date === f.date);
    const reden = !dag.length ? 'Op deze dag staat er geen vrije loop in de app.'
      : dag.some((a) => a.time && ver(a) <= MINUTEN) ? 'De starttijd klopt, maar de afstand is anders.'
        : dag.some((a) => zelfdeAfstand(km, a)) ? 'De afstand klopt, maar de starttijd ontbreekt of is anders.'
          : 'De starttijd en de afstand passen niet bij een loop.';
    uit[i] = { status: 'kies', opties, reden };
  });
  return uit;
}
