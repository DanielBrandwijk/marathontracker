// Trainingen automatisch ophalen via Strava (Garmin zet je activiteiten vanzelf door naar Strava).
import * as store from './store.js';
import * as sync from './sync.js';
import { runType } from './garmin.js';
import { uid, addDays, todayISO, esc } from './util.js';

const LKEY = 'marathontracker.strava';
let info = null; // { ready, clientId, connected, athlete }
let busy = false;
const meta = () => { try { return JSON.parse(localStorage.getItem(LKEY) || '{}'); } catch (e) { return {}; } };
const setMeta = (m) => { try { localStorage.setItem(LKEY, JSON.stringify({ ...meta(), ...m })); } catch (e) { /* */ } };
const appUrl = () => location.origin + location.pathname;

export async function status(force) {
  if (info && !force) return info;
  info = await sync.fn('strava', { action: 'status' });
  return info;
}

// Strava-activiteit omzetten naar een training in de app.
function toRow(a) {
  const t = String(a.sport_type || '');
  const date = String(a.start_date_local || '').slice(0, 10);
  const time = String(a.start_date_local || '').slice(11, 16);
  let category = 'other', type = 'Overig', indoor = false;
  if (/Run/.test(t)) { category = 'run'; indoor = t === 'VirtualRun' || !!a.trainer; }
  else if (/WeightTraining|Crossfit|Workout|Elliptical|StairStepper|Rowing|HighIntensity|Yoga|Pilates/.test(t)) {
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
    ascent: a.total_elevation_gain ?? null, indoor, stravaId: String(a.id), title: a.name || ''
  };
}
function similar(a, b) {
  if (a.distanceKm && b.distanceKm) return Math.abs(a.distanceKm - b.distanceKm) <= Math.max(0.3, b.distanceKm * 0.03);
  if (a.durationSec && b.durationSec) return Math.abs(a.durationSec - b.durationSec) <= Math.max(300, b.durationSec * 0.1);
  return false;
}

// Haalt nieuwe activiteiten op en voegt alleen toe wat nog niet in de app staat (ook niet via Garmin-import).
export async function pull({ quiet = false } = {}) {
  if (busy) return { added: 0 };
  busy = true;
  try {
    const existing = store.allRaw('act');
    const known = new Set(existing.filter((a) => a.stravaId).map((a) => a.stravaId));
    const live = existing.filter((a) => !a.deleted);
    const lastDate = live.reduce((m, a) => (a.date > m ? a.date : m), '2026-08-01');
    const since = meta().lastPull ? addDays(lastDate, -7) : addDays(lastDate, -21);
    const after = Math.floor(new Date(since + 'T00:00:00').getTime() / 1000);
    const res = await sync.fn('strava', { action: 'activities', after });
    const add = [];
    for (const a of res.activities || []) {
      const r = toRow(a);
      if (!r.date || known.has(r.stravaId)) continue;
      if (r.category === 'other') continue; // wandelen en fietsen tellen niet mee
      if (r.category === 'run' && (r.distanceKm || 0) < 2) continue;
      const twin = live.find((x) => x.date === r.date && x.category === r.category && similar(x, r));
      if (twin) { if (!twin.stravaId) store.put({ ...twin, stravaId: r.stravaId }); continue; }
      known.add(r.stravaId);
      add.push({ id: uid(), kind: 'act', ...r, feel: null, note: '', source: 'strava' });
    }
    if (add.length) store.putMany(add);
    setMeta({ lastPull: Date.now() });
    return { added: add.length };
  } finally { busy = false; }
}

// Bij het openen: terugkomen van Strava afhandelen, en anders af en toe automatisch ophalen.
export async function onStart(toast) {
  const q = new URLSearchParams(location.search);
  if (q.get('state') === 'strava') {
    const code = q.get('code'), err = q.get('error');
    history.replaceState(null, '', appUrl() + (location.hash || '#/meer'));
    if (err || !code) { toast('Strava koppelen is afgebroken'); return; }
    if (!(q.get('scope') || '').includes('activity:read')) { toast('Geef bij Strava toestemming om activiteiten te lezen'); return; }
    try {
      await sync.fn('strava', { action: 'exchange', code });
      info = null;
      toast('Strava gekoppeld');
      const r = await pull();
      toast(r.added ? `${r.added} trainingen van Strava toegevoegd` : 'Strava gekoppeld · alles was al binnen');
    } catch (e) { toast('Koppelen mislukt: ' + e.message); }
    return;
  }
  if (!sync.loggedIn() || !meta().connected) return;
  if (Date.now() - (meta().lastPull || 0) < 60 * 60 * 1000) return;
  try { const r = await pull({ quiet: true }); if (r.added) toast(`${r.added} nieuwe training${r.added === 1 ? '' : 'en'} van Strava`); } catch (e) { /* stil */ }
}

export function connectUrl(clientId) {
  return 'https://www.strava.com/oauth/mobile/authorize?' + new URLSearchParams({
    client_id: clientId, redirect_uri: appUrl(), response_type: 'code', approval_prompt: 'auto', scope: 'activity:read_all', state: 'strava'
  });
}

// Kaart bij Meer. Wordt eerst leeg getoond en daarna gevuld.
export function cardHtml() {
  return '<section class="card" id="stravaCard"><h2>Automatisch ophalen via Strava</h2><p class="muted">Even kijken…</p></section>';
}
export async function fillCard(rerender, toast) {
  const el = document.getElementById('stravaCard');
  if (!el) return;
  const head = '<h2>Automatisch ophalen via Strava</h2>';
  if (!sync.loggedIn()) { el.innerHTML = head + '<p>Log eerst in (hierboven). Daarna kun je Strava koppelen.</p>'; return; }
  let s;
  try { s = await status(); } catch (e) { el.innerHTML = head + `<p class="muted">Kon de koppeling niet controleren: ${esc(e.message)}</p>`; return; }
  setMeta({ connected: !!s.connected });
  if (!s.ready) {
    el.innerHTML = head + `<p>Met Strava komen je Garmin-trainingen vanzelf in de app, zonder CSV. Dit moet je één keer instellen:</p>
      <ol class="steps">
        <li>Koppel in de <b>Garmin Connect</b>-app je account aan <b>Strava</b> (Instellingen → Verbonden apps).</li>
        <li>Ga op je computer naar <b>strava.com/settings/api</b> en maak een app. Naam: Marathon. Website en <b>Authorization Callback Domain</b>: <b>danielbrandwijk.github.io</b></li>
        <li>Open in Supabase je project → <b>Edge Functions</b> → <b>Secrets</b>. Voeg toe: <b>STRAVA_CLIENT_ID</b> en <b>STRAVA_CLIENT_SECRET</b> met de waarden van Strava.</li>
        <li>Kom hier terug en tik op <b>Koppel Strava</b>.</li>
      </ol>`;
    return;
  }
  if (!s.connected) {
    el.innerHTML = head + `<p>Je Garmin-trainingen komen dan vanzelf binnen via Strava. Dubbele trainingen worden herkend.</p>
      <a class="btn btn-primary btn-big" href="${esc(connectUrl(s.clientId))}">Koppel Strava</a>`;
    return;
  }
  const last = meta().lastPull ? new Date(meta().lastPull).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' }) : 'nog niet';
  el.innerHTML = head + `<p>Gekoppeld${s.athlete ? ' als <b>' + esc(s.athlete) + '</b>' : ''}. De app haalt nieuwe trainingen op als je hem opent (hooguit één keer per uur).</p>
    <p class="muted">Laatst opgehaald: ${esc(last)}</p>
    <div class="stack"><button class="btn btn-primary btn-big" type="button" id="stravaPull">Nu ophalen</button>
    <button class="btn btn-ghost" type="button" id="stravaOff">Koppeling verbreken</button></div>`;
  el.querySelector('#stravaPull').addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Bezig…';
    try { const r = await pull(); toast(r.added ? `${r.added} trainingen toegevoegd` : 'Geen nieuwe trainingen'); }
    catch (err) { toast('Ophalen mislukt: ' + err.message); }
    fillCard(rerender, toast);
  });
  el.querySelector('#stravaOff').addEventListener('click', async () => {
    if (!confirm('Koppeling met Strava verbreken? Je trainingen blijven in de app.')) return;
    try { await sync.fn('strava', { action: 'disconnect' }); setMeta({ connected: false }); info = null; toast('Strava ontkoppeld'); } catch (err) { toast(err.message); }
    fillCard(rerender, toast);
  });
}
