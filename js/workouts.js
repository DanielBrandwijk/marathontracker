// Schema omzetten naar trainingen met stappen voor de kalender van Intervals.icu (en zo naar je Garmin).
import * as store from './store.js';
import * as plan from './plan.js';
import * as sync from './sync.js';
import { warning } from './check.js';
import { addDays, todayISO, fmtKm, fmtPace, esc } from './util.js';

const KEY = 'marathontracker.workouts';
export const P = {
  get R() { const [a, b] = plan.rustigSec(); return { p: `${fmtPace(a)}-${fmtPace(b)}/km Pace`, s: (a + b) / 2 }; },
  DRIB: { p: '6:45-7:45/km Pace', s: 435 },
  get MT() { const s = plan.mtSec(); return { p: `${fmtPace(s - 5)}-${fmtPace(s + 5)}/km Pace`, s }; },
  DR: { p: '5:15-5:30/km Pace', s: 322 },
  IV: { p: '4:55-5:05/km Pace', s: 300 }, VS: { p: '4:30-4:50/km Pace', s: 280 }
};
const round = (v) => Math.max(0.5, Math.round(v * 2) / 2);
const kmTxt = (v) => String(round(v)).replace(/\.0$/, '');
const num = (s) => Number(String(s).replace(',', '.'));

// Geeft { steps: [regels], sec, segs: [{z, km|sec}] } of null (geen loop).
// segs = dezelfde training als losse stukken, herhalingen uitgeschreven (voor gepland tegenover gelopen).
export function build(text, km) {
  const t = (text || '').toLowerCase();
  if (!km || /^rust\b/.test(t)) return null;
  const L = [], G = [];
  let sec = 0, used = 0;
  const stepKm = (k, z) => { L.push(`- ${kmTxt(k)}km ${P[z].p}`); G.push({ z, km: round(k) }); sec += round(k) * P[z].s; used += round(k); };
  const stepMin = (m, z) => { L.push(`- ${m}m ${P[z].p}`); G.push({ z, sec: m * 60 }); sec += m * 60; used += (m * 60) / P[z].s; };
  const rep = (n, fn) => {
    const s0 = sec, u0 = used, g0 = G.length;
    L.push('', `${n}x`); fn(); L.push('');
    const once = G.slice(g0); for (let i = 1; i < n; i++) G.push(...once.map((x) => ({ ...x })));
    sec += (sec - s0) * (n - 1); used += (used - u0) * (n - 1);
  };
  const strides = (n) => rep(n, () => { L.push(`- 20s ${P.VS.p}`, `- 1m ${P.DRIB.p}`); G.push({ z: 'VS', sec: 20 }, { z: 'DRIB', sec: 60 }); sec += 80; });
  const out = () => ({ steps: L, sec, segs: G });
  let main = null;
  let m;
  if ((m = t.match(/(\d+) km voluit/)) || /halve marathon voluit/.test(t)) {
    const k = m ? num(m[1]) : 21.1;
    main = () => { L.push(`- ${String(k)}km Voluit`); G.push({ z: 'MAX', km: k }); sec += k * 300; used += k; };
  } else if ((m = t.match(/(\d+)×(\d+)' drempel(?:.*?(\d+)'(30)? dribbel)?/))) {
    const n = +m[1], w = +m[2], r = m[3] ? +m[3] + (m[4] ? 0.5 : 0) : 2;
    main = () => rep(n, () => { stepMin(w, 'DR'); stepMin(r, 'DRIB'); });
  } else if ((m = t.match(/(\d+)×(\d+(?:,\d+)?) km (?:op [\d:–-]+\/km|marathontempo)/))) {
    const n = +m[1], k = num(m[2]);
    const z = /marathontempo/.test(m[0]) ? 'MT' : 'IV';
    const d = t.match(/(\d+)' dribbel/);
    main = () => rep(n, () => { stepKm(k, z); if (d) stepMin(+d[1], 'DRIB'); else stepKm(1, 'R'); });
  } else if ((m = t.match(/(\d+)' aaneengesloten tempo/))) {
    main = () => stepMin(+m[1], 'DR');
  } else if ((m = t.match(/(\d+) km waarvan (\d+) km marathontempo/)) || (m = t.match(/met (\d+) km marathontempo/))) {
    const y = num(m[2] || m[1]);
    main = () => stepKm(y, 'MT');
  } else if ((m = t.match(/laatste (\d+) km (?:op )?marathontempo/))) {
    const y = Math.min(num(m[1]), km / 2);
    stepKm(km - y, 'R'); stepKm(y, 'MT'); return out();
  } else if ((m = t.match(/(\d+)' los \+ (\d+) versnellingen/))) {
    stepMin(+m[1], 'R'); strides(+m[2]); return out();
  } else if ((m = t.match(/(\d+) versnellingen/))) {
    stepKm(Math.max(1, km - 1), 'R'); strides(+m[1]); return out();
  }
  if (!main) { stepKm(km, 'R'); return out(); }
  // Inlopen, kern, uitlopen: de rest van de kilometers gelijk verdelen.
  main(); const mainLines = L.splice(0), mainSegs = G.splice(0);
  const rest = Math.max(2, km - used);
  const warm = round(rest / 2), cool = Math.max(0.5, round(rest - warm));
  stepKm(warm, 'R'); L.push(...mainLines); G.push(...mainSegs); stepKm(cool, 'R');
  return out();
}

// Pijn op de borst of duizelig en nog niet nagekeken: geen trainingen op je horloge.
const gestopt = () => (warning() || {}).level === 'bad';

// Alle geplande lopen vanaf een datum. Al gelopen op een andere dag, of een week ziek/gemist? Dan valt de training weg.
export function events(from = todayISO(), acts = store.all('act')) {
  const out = [];
  if (gestopt()) return out;
  for (const w of plan.weeks()) {
    if (plan.weekEnd(w) < from || w.status === 'ziek' || w.status === 'gemist') continue;
    const race = plan.raceIn(w);
    const runs = plan.actsInWeek(acts, w.start).filter((a) => a.category === 'run');
    const ranOn = (off, minKm) => runs.some((a) => a.date === addDays(w.start, off) && (a.distanceKm || 0) >= minKm);
    for (const { slot, off, text, km } of plan.runSlots(w)) {
      const date = addDays(w.start, off);
      if (date < from) continue;
      if (race && slot === 'lang') continue; // de wedstrijd zelf zet je er niet als training in
      if (slot === 'vr' && off === 4 && ranOn(3, km * 0.6)) continue;
      if (slot === 'lang' && off === 6 && ranOn(5, km * 0.6)) continue;
      const b = build(text, km);
      if (!b) continue;
      out.push({
        date, external_id: 'mt-' + date, moving_time: Math.round(b.sec),
        name: `${text}${/km/.test(text) ? '' : ' · ' + fmtKm(km) + ' km'}`.slice(0, 100),
        description: `${text} · ${fmtKm(km)} km (${w.fase})\n\n${b.steps.join('\n').replace(/\n{3,}/g, '\n\n').trim()}`
      });
    }
  }
  return out;
}

const meta = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
const setMeta = (m) => localStorage.setItem(KEY, JSON.stringify(m));
const sigOf = (evs) => Object.fromEntries(evs.map((e) => [e.external_id, e.description]));

export async function push() {
  const evs = events();
  const res = await sync.fn('intervals', { action: 'push', events: evs });
  await dropStale(evs);
  setMeta({ at: Date.now(), ids: evs.map((e) => e.external_id), sig: sigOf(evs), last: res });
  return res;
}
// Wat eerder verstuurd is maar niet meer in het schema staat, uit de kalender halen.
async function dropStale(evs) {
  const now = new Set(evs.map((e) => e.external_id));
  const stale = (meta().ids || []).filter((id) => id >= 'mt-' + todayISO() && !now.has(id));
  if (stale.length) await sync.fn('intervals', { action: 'unpush', ids: stale });
  return stale.length;
}
export async function unpush() {
  const m = meta();
  const ids = [...new Set([...(m.ids || []), ...events().map((e) => e.external_id)])].filter((id) => id >= 'mt-' + todayISO());
  const res = await sync.fn('intervals', { action: 'unpush', ids });
  setMeta({ at: null, ids: [], sig: null, last: null });
  return res;
}

// Houdt de kalender van Intervals.icu bij zodra je hem één keer hebt gevuld. Stuurt alleen wat veranderd is.
let busy = false;
export async function autoSync() {
  const m = meta();
  if (busy || !m.last || !sync.loggedIn()) return 0;
  busy = true;
  try {
    const evs = events();
    // Eerste keer na de update: de trainingen staan er al, dus alleen onthouden wat er staat.
    const known = m.sig || Object.fromEntries(evs.filter((e) => (m.ids || []).includes(e.external_id)).map((e) => [e.external_id, e.description]));
    const changed = evs.filter((e) => known[e.external_id] !== e.description);
    const removed = await dropStale(evs);
    if (changed.length) await sync.fn('intervals', { action: 'push', events: changed });
    if (changed.length || removed || !m.sig) setMeta({ ...m, at: changed.length || removed ? Date.now() : m.at, ids: evs.map((e) => e.external_id), sig: sigOf(evs) });
    return changed.length + removed;
  } finally { busy = false; }
}

export function cardHtml() {
  if (gestopt()) return '<section class="card" id="woCard"><h2>Schema op je horloge</h2><p>Staat op pauze. Zodra je op Overzicht aangeeft dat je klacht is nagekeken, komen je trainingen terug in de kalender.</p></section>';
  const m = meta();
  const n = events().length;
  const when = m.at ? new Date(m.at).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) : null;
  const next = events().slice(0, 1)[0];
  return `<section class="card" id="woCard"><h2>Schema op je horloge</h2>
    <p>Zet je komende ${n} looptrainingen met stappen en tempo's in de kalender van Intervals.icu. Daarna houdt de app het zelf bij: pas je het schema aan, dan verandert de kalender mee zodra de app open is.</p>
    ${next ? `<details class="table"><summary>Voorbeeld: ${esc(next.date)}</summary><pre class="wo-pre">${esc(next.description)}</pre></details>` : ''}
    <p class="muted small">Naar je Garmin: zet in Intervals.icu bij Settings → Garmin de optie voor het uploaden van geplande trainingen aan. Garmin zet ze dan in je agenda op het horloge.</p>
    ${when ? `<p class="muted">Laatst bijgewerkt: ${when}${m.last ? ` · ${m.last.saved} opgeslagen, ${m.last.withSteps} met stappen herkend` : ''}</p>` : ''}
    <div class="stack"><button class="btn btn-primary" data-act="wo-push">${when ? 'Alles opnieuw versturen' : 'Zet in Intervals.icu'}</button>
    ${when ? '<button class="btn btn-ghost" data-act="wo-unpush">Haal ze er weer uit</button>' : ''}</div></section>`;
}
