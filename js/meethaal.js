// Haalt meetpunten vanzelf op uit Intervals.icu, voor lopen zonder Garmin-bestand. Ze worden alleen op dit toestel bewaard.
import * as store from './store.js';
import * as sync from './sync.js';
import * as opslag from './loopopslag.js';
import { koppel, teltMee } from './koppelfit.js';
import { uitStreams } from './meting.js';
import { meet } from './drift.js';

const KEY = 'marathontracker.loopanalyse';
const WACHT = 20 * 60 * 1000;
export const meta = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
export const zetMeta = (m) => { try { localStorage.setItem(KEY, JSON.stringify({ ...meta(), ...m })); } catch (e) { /* vol */ } };

export const kan = () => sync.loggedIn();
export const staat = { bezig: false, klaar: 0, van: 0, fout: '' };

/** Zoekt bij lopen zonder verwijzing de activiteit in Intervals.icu (zelfde regels als bij een bestand). De loop zelf verandert niet. */
export function zoek(lopen, activiteiten, bekend = new Set()) {
  const a = activiteiten.filter((x) => /Run/.test(x.type || '') && !bekend.has('icu-' + x.id)).map((x) => ({
    loop: true, id: 'icu-' + x.id, date: String(x.start_date_local).slice(0, 10), time: String(x.start_date_local).slice(11, 16), afstandM: x.distance || 0
  }));
  const uit = new Map();
  koppel(a, lopen).forEach((r, i) => { if (r.status === 'gekoppeld') uit.set(r.act.id, a[i].id); });
  return uit;
}

/** Haalt alles op wat nog ontbreekt. Geeft het aantal nieuwe lopen. toon() wordt na elke loop aangeroepen. */
export async function haal({ nu = false, toon = () => {} } = {}) {
  if (staat.bezig || !kan()) return 0;
  if (!nu && Date.now() - (meta().laatst || 0) < WACHT) return 0;
  Object.assign(staat, { bezig: true, klaar: 0, van: 0, fout: '' });
  let nieuw = 0;
  try {
    const heeft = new Set((await opslag.alles()).map((x) => x.actId));
    const leeg = nu ? {} : meta().leeg || {};
    const mist = store.all('act').filter((a) => teltMee(a) && !heeft.has(a.id) && !leeg[a.id]).sort((a, b) => b.date.localeCompare(a.date));
    if (!mist.length) { zetMeta({ laatst: Date.now() }); return 0; }
    staat.van = mist.length; toon();
    const isIcu = (a) => String(a.extId || '').startsWith('icu-');
    const los = mist.filter((a) => !isIcu(a));
    let erbij = new Map();
    if (los.length) {
      const res = await sync.fn('intervals', { action: 'activities', oldest: los[los.length - 1].date });
      erbij = zoek(los, res.activities || [], new Set(store.allRaw('act').map((a) => a.extId).filter(Boolean)));
    }
    const niets = { ...leeg };
    let mis = 0, opRij = 0;
    for (const a of mist) {
      const ext = isIcu(a) ? a.extId : erbij.get(a.id);
      if (ext) {
        let d;
        // Eén loop die niet lukt houdt de rest niet tegen; na drie op rij stoppen we.
        try { d = await sync.fn('intervals', { action: 'activity', id: ext.slice(4) }); opRij = 0; } catch (e) { mis++; if (e.offline || ++opRij >= 3) throw e; staat.klaar++; toon(); continue; }
        const m = uitStreams(a, ext, d.streams);
        if (!m) niets[a.id] = 1;
        // Is er intussen een Garmin-bestand ingelezen, dan gaat dat voor.
        else if (!(await opslag.alles()).some((x) => x.actId === a.id)) { await opslag.bewaar({ ...m, controle: meet(m.punten, m.pauzes) }, a.id); nieuw++; }
      }
      staat.klaar++; toon();
    }
    if (nieuw) opslag.houVast();
    zetMeta({ laatst: Date.now(), leeg: niets });
    if (mis) staat.fout = `Bij ${mis === 1 ? 'één loop' : mis + ' lopen'} is het ophalen niet gelukt. De app probeert het later opnieuw.`;
  } catch (e) {
    staat.fout = e && e.name === 'QuotaExceededError' ? 'De opslag van dit toestel is vol.' : 'Ophalen is niet helemaal gelukt. De app probeert het later opnieuw.';
  } finally { staat.bezig = false; toon(); }
  return nieuw;
}
