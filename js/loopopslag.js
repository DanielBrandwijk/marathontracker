// Bewaart de meetpunten uit FIT-bestanden in IndexedDB, alleen op dit toestel. Gaat niet mee met de synchronisatie.
const NAAM = 'marathontracker-loopanalyse';
let open = null;
function db() {
  if (!open) {
    open = new Promise((ok, mis) => {
      const r = indexedDB.open(NAAM, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('lopen', { keyPath: 'id' }); r.result.createObjectStore('punten', { keyPath: 'id' }); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); open = null; }; ok(r.result); };
      r.onerror = () => mis(r.error);
    });
    open.catch(() => { open = null; });
  }
  return open;
}
async function doe(manier, werk) {
  const d = await db();
  return new Promise((ok, mis) => {
    const t = d.transaction(['lopen', 'punten'], manier), vraag = werk(t);
    t.oncomplete = () => ok(vraag && vraag.result);
    t.onabort = t.onerror = () => mis(t.error || new Error('Opslaan is niet gelukt.'));
  });
}
/** Gegevens per gekoppeld bestand, zonder de meetpunten. */
export const alles = () => doe('readonly', (t) => t.objectStore('lopen').getAll());
export const punten = (id) => doe('readonly', (t) => t.objectStore('punten').get(id)).then((x) => (x ? x.punten : null));
/** Bewaart een meting bij een loop. weg: metingen die hierdoor vervallen (bijvoorbeeld die van Intervals.icu). */
export function bewaar(fit, actId, weg = []) {
  const { punten: p, loop, ...rest } = fit;
  return doe('readwrite', (t) => {
    weg.forEach((id) => { t.objectStore('lopen').delete(id); t.objectStore('punten').delete(id); });
    t.objectStore('lopen').put({ ...rest, actId, aantal: p.t.length, ingelezen: new Date().toISOString() });
    t.objectStore('punten').put({ id: fit.id, punten: p });
  });
}
/** Zet de hele back-up in één keer terug: alles of niets. [{ fit, actId, weg }] */
export const bewaarAlles = (l) => doe('readwrite', (t) => {
  for (const { fit, actId, weg } of l) {
    const { punten: p, loop, ...rest } = fit;
    weg.forEach((id) => { t.objectStore('lopen').delete(id); t.objectStore('punten').delete(id); });
    t.objectStore('lopen').put({ ...rest, actId, aantal: p.t.length, ingelezen: new Date().toISOString() });
    t.objectStore('punten').put({ id: fit.id, punten: p });
  }
});
/** Werkt alleen de gegevens bij, niet de meetpunten. */
export const werkBij = (rec) => doe('readwrite', (t) => { t.objectStore('lopen').put(rec); });
export const wis = (id) => doe('readwrite', (t) => { t.objectStore('lopen').delete(id); t.objectStore('punten').delete(id); });
/** Vraagt de browser om deze gegevens niet vanzelf op te ruimen. */
export const houVast = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* kan niet */ } };
