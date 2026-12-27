// Trainingen automatisch ophalen via Intervals.icu (dat is gekoppeld aan Garmin Connect).
import * as store from './store.js';
import * as sync from './sync.js';
import { runType } from './garmin.js';
import { uid, addDays, esc } from './util.js';

const LKEY = 'marathontracker.koppeling';
let info = null; // { ready, ok, athlete, error }
let busy = false;
const meta = () => { try { return JSON.parse(localStorage.getItem(LKEY) || '{}'); } catch (e) { return {}; } };
const setMeta = (m) => { try { localStorage.setItem(LKEY, JSON.stringify({ ...meta(), ...m })); } catch (e) { /* */ } };

async function status(force) {
  if (info && !force) return info;
  info = await sync.fn('intervals', { action: 'status' });
  return info;
}

// Activiteit omzetten naar een training in de app.
function toRow(a) {
  const t = String(a.type || '');
  const date = String(a.start_date_local || '').slice(0, 10);
  const time = String(a.start_date_local || '').slice(11, 16);
  let category = 'other', type = 'Overig', indoor = false;
  if (/Run/.test(t)) { category = 'run'; indoor = t === 'VirtualRun' || !!a.trainer; }
  else if (/WeightTraining|Crossfit|Workout|Elliptical|StairStepper|Rowing|HighIntensity|Yoga|Pilates|Cardio/.test(t)) {
    category = 'gym';
    type = /Elliptical/.test(t) ? 'Crosstrainer' : /WeightTraining|Crossfit/.test(t) ? 'Kracht' : /Rowing/.test(t) ? 'Roeien' : 'Cardio';
  } else if (/Walk|Hike/.test(t)) type = 'Wandelen';
  else if (/Ride|Bike/.test(t)) type = 'Fietsen';
  else if (/Swim/.test(t)) type = 'Zwemmen';
  const dist = category === 'gym' || !a.distance ? null : Math.round(a.distance / 10) / 100;
  if (category === 'run') type = runType(date, dist || 0);
  return {
    date, time, category, type, distanceKm: dist, durationSec: a.moving_time || a.elapsed_time || null,
    avgHr: a.average_heartrate ? Math.round(a.average_heartrate) : null, maxHr: a.max_heartrate ? Math.round(a.max_heartrate) : null,
    ascent: a.total_elevation_gain ?? null, indoor, extId: 'icu-' + a.id, title: a.name || ''
  };
}
function similar(a, b) {
  if (a.distanceKm && b.distanceKm) return Math.abs(a.distanceKm - b.distanceKm) <= Math.max(0.3, b.distanceKm * 0.03);
  if (a.durationSec && b.durationSec) return Math.abs(a.durationSec - b.durationSec) <= Math.max(300, b.durationSec * 0.1);
  return false;
}

// Haalt nieuwe activiteiten op en voegt alleen toe wat nog niet in de app staat (ook niet via Garmin-import).
export async function pull() {
  if (busy) return { added: 0 };
  busy = true;
  try {
    const existing = store.allRaw('act');
    const known = new Set(existing.filter((a) => a.extId).map((a) => a.extId));
    const live = existing.filter((a) => !a.deleted);
    const lastDate = live.reduce((m, a) => (a.date > m ? a.date : m), '2026-08-01');
    const oldest = addDays(lastDate, meta().lastPull ? -7 : -21);
    const res = await sync.fn('intervals', { action: 'activities', oldest });
    const add = [];
    for (const a of res.activities || []) {
      const r = toRow(a);
      if (!r.date || known.has(r.extId)) continue;
      if (r.category === 'other') continue; // wandelen en fietsen tellen niet mee
      if (r.category === 'run' && (r.distanceKm || 0) < 2) continue;
      const twin = live.find((x) => x.date === r.date && x.category === r.category && similar(x, r));
      if (twin) { if (!twin.extId) store.put({ ...twin, extId: r.extId }); continue; }
      known.add(r.extId);
      add.push({ id: uid(), kind: 'act', ...r, feel: null, note: '', source: 'garmin' });
    }
    if (add.length) store.putMany(add);
    setMeta({ lastPull: Date.now() });
    return { added: add.length };
  } finally { busy = false; }
}

/** Zoekt bij elke buitenloop zonder verwijzing (uit de CSV) de activiteit in Intervals.icu: zelfde dag, bijna zelfde afstand. */
export function paren(lopen, activiteiten, bezet = new Set()) {
  const kandidaten = [];
  const vrij = activiteiten.map(toRow).filter((r) => r.category === 'run' && !r.indoor && r.distanceKm && !bezet.has(r.extId));
  for (const a of lopen) for (const r of vrij) {
    if (a.date === r.date && a.distanceKm && similar(a, r)) kandidaten.push({ a, r, v: Math.abs(a.distanceKm - r.distanceKm) + (a.time && a.time.slice(0, 5) === r.time ? 0 : 0.2) });
  }
  // Beste paar eerst, en elke activiteit hoort bij hooguit één training.
  const klaar = new Set(), uit = [];
  kandidaten.sort((x, y) => x.v - y.v).forEach(({ a, r }) => {
    if (klaar.has(a.id) || klaar.has(r.extId)) return;
    klaar.add(a.id); klaar.add(r.extId); uit.push([a, r.extId]);
  });
  return uit;
}
/** Koppelt oude lopen aan Intervals.icu, zodat hun route opgehaald kan worden. Geeft het aantal nieuwe koppelingen. */
export async function koppelOud() {
  const live = store.all('act'), los = live.filter((a) => a.category === 'run' && !a.indoor && !a.extId);
  if (!los.length) return 0;
  const res = await sync.fn('intervals', { action: 'activities', oldest: los.reduce((m, a) => (a.date < m ? a.date : m), los[0].date) });
  const nieuw = paren(los, res.activities || [], new Set(store.allRaw('act').map((a) => a.extId).filter(Boolean)));
  if (nieuw.length) store.putMany(nieuw.map(([a, extId]) => ({ ...a, extId })));
  return nieuw.length;
}

// Bij het openen: en terugkeren: hooguit één keer per 20 minuten automatisch ophalen.
export async function onStart(toast) {
  if (!sync.loggedIn() || !meta().connected) return;
  if (Date.now() - (meta().lastPull || 0) < 20 * 60 * 1000) return;
  try { const r = await pull(); if (r.added) toast(`${r.added} nieuwe training${r.added === 1 ? '' : 'en'} van Garmin`); } catch (e) { /* stil */ }
}

export function cardHtml() {
  return '<section class="card" id="linkCard"><h2>Automatisch ophalen uit Garmin</h2><p class="muted">Even kijken…</p></section>';
}
export async function fillCard(rerender, toast) {
  const el = document.getElementById('linkCard');
  if (!el) return;
  const head = '<h2>Automatisch ophalen uit Garmin</h2>';
  if (!sync.loggedIn()) { el.innerHTML = head + '<p>Log eerst in (hierboven). Daarna werkt het automatisch ophalen.</p>'; return; }
  let s;
  try { s = await status(); } catch (e) { el.innerHTML = head + `<p class="muted">Kon de koppeling niet controleren: ${esc(e.message)}</p>`; return; }
  setMeta({ connected: !!(s.ready && s.ok) });
  if (!s.ready || !s.ok) {
    el.innerHTML = head + `${s.ready && s.error ? `<p class="form-error">${esc(s.error)}</p>` : ''}
      <p>Via het gratis <b>Intervals.icu</b> komen je Garmin-trainingen vanzelf in de app, zonder CSV. Eén keer instellen:</p>
      <ol class="steps">
        <li>Maak een gratis account op <b>intervals.icu</b> en koppel daar <b>Garmin Connect</b> (Settings → Connections → Garmin).</li>
        <li>Ga in Intervals.icu naar <b>Settings</b> → <b>Developer Settings</b>. Maak een <b>API key</b> aan en noteer je <b>Athlete ID</b> (begint met een i).</li>
        <li>Open in Supabase je project → <b>Edge Functions</b> → <b>Secrets</b>. Voeg toe: <b>INTERVALS_API_KEY</b> (de sleutel) en <b>INTERVALS_ATHLETE_ID</b> (bijvoorbeeld i123456).</li>
        <li>Kom hier terug en tik op <b>Opnieuw controleren</b>.</li>
      </ol>
      <button class="btn btn-secondary btn-big" type="button" id="linkRecheck">Opnieuw controleren</button>`;
    el.querySelector('#linkRecheck').addEventListener('click', () => { info = null; fillCard(rerender, toast); });
    return;
  }
  const last = meta().lastPull ? new Date(meta().lastPull).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' }) : 'nog niet';
  el.innerHTML = head + `<p>Gekoppeld via Intervals.icu${s.athlete ? ' (' + esc(s.athlete) + ')' : ''}. De app haalt nieuwe trainingen op als je hem opent of ernaar terugkeert, hooguit één keer per 20 minuten. Dubbele trainingen worden herkend.</p>
    <p class="muted">Laatst opgehaald: ${esc(last)}</p>
    <button class="btn btn-primary btn-big" type="button" id="linkPull">Nu ophalen</button>`;
  el.querySelector('#linkPull').addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Bezig…';
    try { const r = await pull(); toast(r.added ? `${r.added} trainingen toegevoegd` : 'Geen nieuwe trainingen'); }
    catch (err) { toast('Ophalen mislukt: ' + err.message); }
    fillCard(rerender, toast);
  });
}
