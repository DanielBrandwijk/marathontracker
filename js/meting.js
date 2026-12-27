// Controleert de meetpunten van een loop: ontbrekende hartslag, korte uitschieters, stops en de afstand op de loopband.
// Er wordt niets ingevuld of verbeterd: wat niet klopt telt niet mee en wordt gemeld.
export const VERSIE = 2;
const GAT = 10;       // zoveel seconden zonder meetpunt = de opname stond stil
const STILSTAAN = 10; // zo lang (bijna) geen snelheid = een stop
const TRAAG = 0.5;    // meter per seconde
const RAAM = 20;      // vergelijk de hartslag met 20 seconden ervoor en erna
const SPRONG = 15;    // zoveel slagen ernaast = uitschieter
export const TE_VEEL = 0.1; // mist er meer dan 10%, dan is de hartslag niet bruikbaar voor drift

const isHs = (h) => h >= 30 && h <= 230;
const midden = (l) => { l.sort((a, b) => a - b); const m = l.length >> 1; return l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2; };

/** p: kolommen met meetpunten, pauzes: [[van, tot]] in seconden. */
export function controle(p, pauzes = []) {
  const n = p.t.length, t = p.t, eind = t[n - 1];
  // Stops: pauzeknop, gaten in de opname en stilstaan.
  const ruw = pauzes.map(([a, b]) => [a, b]);
  const snel = (i) => {
    if (!Number.isNaN(p.snelheid[i])) return p.snelheid[i];
    return i > 0 && t[i] > t[i - 1] ? (p.afstand[i] - p.afstand[i - 1]) / (t[i] - t[i - 1]) : NaN;
  };
  let van = null;
  for (let i = 0; i < n; i++) {
    if (i > 0 && t[i] - t[i - 1] > GAT) ruw.push([t[i - 1], t[i]]);
    const stil = snel(i) < TRAAG; // onbekend telt niet als stilstaan
    if (stil && van == null) van = t[i];
    if (van != null && (!stil || i === n - 1)) { if (t[i] - van >= STILSTAAN) ruw.push([van, t[i]]); van = null; }
  }
  ruw.sort((a, b) => a[0] - b[0]);
  const stops = [];
  for (const [a, b] of ruw) {
    const l = stops[stops.length - 1];
    if (l && a <= l.tot + 2) l.tot = Math.max(l.tot, b); else stops.push({ van: a, tot: b });
  }
  // Stilstaan bij het starten of afsluiten van het horloge is geen echte stop.
  stops.forEach((s) => { s.rand = s.van <= 2 || s.tot >= eind - 2; });

  const inStop = new Uint8Array(n);
  for (let i = 0, k = 0; i < n; i++) {
    while (k < stops.length && stops[k].tot <= t[i]) k++;
    if (k < stops.length && t[i] >= stops[k].van) inStop[i] = 1;
  }
  const duur = (i) => (i === n - 1 ? 1 : t[i + 1] - t[i] > GAT ? 1 : t[i + 1] - t[i]);

  // Hartslag: vergelijk elk punt met het midden van de seconden eromheen.
  const hsOk = new Uint8Array(n), uitschieters = [];
  let totaal = 0, ontbreekt = 0, l = 0, r = 0, nu = null;
  for (let i = 0; i < n; i++) {
    const w = Math.min(RAAM, t[i] - t[0], eind - t[i]); // aan de randen een smaller raam, even breed aan beide kanten
    while (r < n && t[r] <= t[i] + RAAM) r++;
    while (t[l] < t[i] - RAAM) l++;
    if (!inStop[i]) totaal += duur(i);
    if (!isHs(p.hs[i])) { if (!inStop[i]) ontbreekt += duur(i); nu = null; continue; }
    const om = [];
    for (let j = l; j < r; j++) if (Math.abs(t[j] - t[i]) <= w && isHs(p.hs[j])) om.push(p.hs[j]);
    const m = midden(om);
    if (Math.abs(p.hs[i] - m) <= SPRONG) { hsOk[i] = 1; nu = null; continue; }
    if (nu) nu.tot = t[i] + duur(i);
    else { nu = { van: t[i], tot: t[i] + duur(i), hs: p.hs[i], normaal: Math.round(m) }; uitschieters.push(nu); }
    if (Math.abs(p.hs[i] - m) > Math.abs(nu.hs - nu.normaal)) { nu.hs = p.hs[i]; nu.normaal = Math.round(m); }
  }
  const raar = uitschieters.reduce((s, u) => s + u.tot - u.van, 0);
  const geenHs = totaal > 0 && ontbreekt >= totaal;
  return { v: VERSIE, totaal, ontbreekt, uitschieters, raar, geenHs, teVeel: totaal > 0 && (ontbreekt + raar) / totaal > TE_VEEL, stops, hsOk, inStop };
}
/** Zonder de lange kolommen, om bij de loop te bewaren. */
export function kort(c) { const { hsOk, inStop, ...rest } = c; return rest; }

/** Loopband: reken de meetpunten om naar de afstand die bij de training staat. Buiten verandert er niets. */
export function schaal(act, meet) {
  const doel = (act.distanceKm || 0) * 1000, gemeten = meet.puntenM || 0;
  if (!(act.indoor || meet.binnen) || gemeten < 500 || doel < 500) return { f: 1, gemeten, doel, raar: false };
  const f = doel / gemeten;
  return { f, gemeten, doel, raar: f < 0.7 || f > 1.4 };
}

/** Meetpunten uit Intervals.icu in dezelfde vorm als een FIT-bestand. Geeft null als er niets bruikbaars is. */
export function uitStreams(act, extId, s) {
  if (!s || !s.time || s.time.length < 10) return null;
  const n = s.time.length, t0 = s.time[0];
  const kolom = (l, ok = () => true) => Float32Array.from({ length: n }, (_, i) => (l && l.length === n && l[i] != null && ok(l[i]) ? l[i] : NaN));
  const punten = {
    t: Float32Array.from(s.time, (x) => x - t0), afstand: kolom(s.distance), hs: kolom(s.hr, (x) => x > 0), snelheid: kolom(s.speed),
    hoogte: kolom(s.alt), cad: kolom(s.cad), temp: kolom(null)
  };
  const af = punten.afstand.filter((x) => !Number.isNaN(x));
  if (!af.length) return null;
  return {
    loop: true, id: extId, bron: 'icu', date: act.date, time: act.time || '', binnen: !!act.indoor,
    afstandM: act.distanceKm * 1000, puntenM: af[af.length - 1], duur: act.durationSec ?? null, pauzes: [], punten
  };
}
