// Back-up als ingepakt bestand. Voor de loopanalyse: meetpunten, koppelingen, temperaturen en instellingen.
const SOORT = 'marathontracker-loopanalyse';
const KOLOMMEN = ['t', 'afstand', 'hs', 'snelheid', 'hoogte', 'cad', 'temp'];
const fout = () => new Error('Dit is geen back-up van de loopanalyse.');

function naarTekst(f) {
  const b = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
function naarKolom(s) {
  const t = atob(s), b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  if (b.length % 4) throw fout();
  return new Float32Array(b.buffer);
}
const door = async (data, stroom) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stroom)).arrayBuffer());

/** Gegevens naar een ingepakt bestand en terug (een gewoon JSON-bestand mag ook). */
export const inpakken = (data) => door(new TextEncoder().encode(JSON.stringify(data)), new CompressionStream('gzip'));
export async function uitpakken(buf) {
  const b = new Uint8Array(buf);
  return JSON.parse(new TextDecoder().decode(b[0] === 0x1f && b[1] === 0x8b ? await door(b, new DecompressionStream('gzip')) : b));
}
export const isLoopanalyse = (j) => !!j && j.soort === SOORT;

/** lopen: [{ ...gegevens, punten }]. */
export const gegevens = (lopen, instellingen) => ({
  soort: SOORT, versie: 1, gemaakt: new Date().toISOString(), instellingen,
  lopen: lopen.map(({ punten, controle, ...rest }) => ({ ...rest, punten: Object.fromEntries(KOLOMMEN.map((k) => [k, naarTekst(punten[k])])) }))
});
export const maak = (lopen, instellingen) => inpakken(gegevens(lopen, instellingen));

/** Leest en controleert een back-up van de loopanalyse. */
export async function lees(buf) {
  let j;
  try { j = await uitpakken(buf); } catch (e) { throw fout(); }
  return controleer(j);
}
export function controleer(j) {
  if (!j || j.soort !== SOORT || !Array.isArray(j.lopen)) throw fout();
  if (j.versie !== 1) throw new Error('Deze back-up is van een nieuwere versie van de app.');
  const tekst = (x) => typeof x === 'string' && x.length < 100, getal = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
  const lopen = j.lopen.map((l) => {
    if (!l || !tekst(l.id) || !tekst(l.actId) || !l.punten) throw fout();
    const punten = Object.fromEntries(KOLOMMEN.map((k) => { if (typeof l.punten[k] !== 'string') throw fout(); return [k, naarKolom(l.punten[k])]; }));
    const n = punten.t.length;
    if (n < 10 || KOLOMMEN.some((k) => punten[k].length !== n)) throw fout();
    const pauzes = (Array.isArray(l.pauzes) ? l.pauzes : []).filter((p) => Array.isArray(p) && getal(p[0]) != null && getal(p[1]) != null).map((p) => [p[0], p[1]]);
    return {
      id: l.id, actId: l.actId, bron: l.bron === 'icu' ? 'icu' : 'fit', date: tekst(l.date) ? l.date : '', time: tekst(l.time) ? l.time : '', binnen: !!l.binnen,
      afstandM: getal(l.afstandM), puntenM: getal(l.puntenM), duur: getal(l.duur), stijging: getal(l.stijging), daling: getal(l.daling), pauzes, punten
    };
  });
  const i = j.instellingen || {}, temps = {};
  for (const [k, v] of Object.entries(i.temps || {})) if (tekst(k) && getal(v) != null && v >= -20 && v <= 45) temps[k] = v;
  const tempo = (v) => getal(v) != null && v >= 180 && v <= 720;
  const groepen = {};
  for (const k of ['rustig', 'duur', 'marathon']) if (i.groepen && tempo(i.groepen[k])) groepen[k] = i.groepen[k];
  return { lopen, instellingen: { temps, grens: tempo(i.grens) ? i.grens : null, groepen: Object.keys(groepen).length ? groepen : null } };
}

/**
 * Wat moet er terug? Een loop die al een Garmin-bestand heeft blijft zoals hij is; een Garmin-bestand vervangt Intervals.icu.
 * bestaat(actId) zegt of de training op dit toestel staat.
 */
export function plan(lopen, bewaard, bestaat) {
  const opAct = new Map(bewaard.map((x) => [x.actId, x])), terug = [];
  let al = 0, zonder = 0;
  for (const l of lopen) {
    const x = opAct.get(l.actId);
    if (!bestaat(l.actId)) zonder++;
    else if (x && (x.bron !== 'icu' || l.bron === 'icu')) al++;
    else { terug.push(l); opAct.set(l.actId, l); }
  }
  return { terug, al, zonder };
}
