// Schema omzetten naar trainingen met stappen voor de kalender van Intervals.icu (en zo naar je Garmin).
import * as plan from './plan.js';
import * as sync from './sync.js';
import { addDays, todayISO, fmtKm, esc } from './util.js';

const KEY = 'marathontracker.workouts';
const P = {
  R: { p: '6:15-6:45/km Pace', s: 390 }, DRIB: { p: '6:45-7:45/km Pace', s: 435 },
  MT: { p: '5:35-5:45/km Pace', s: 340 }, DR: { p: '5:15-5:30/km Pace', s: 322 },
  IV: { p: '4:55-5:05/km Pace', s: 300 }, VS: { p: '4:30-4:50/km Pace', s: 280 }
};
const round = (v) => Math.max(0.5, Math.round(v * 2) / 2);
const kmTxt = (v) => String(round(v)).replace(/\.0$/, '');
const num = (s) => Number(String(s).replace(',', '.'));

// Geeft { steps: [regels], sec } of null (geen loop).
export function build(text, km) {
  const t = (text || '').toLowerCase();
  if (!km || /^rust\b/.test(t)) return null;
  const L = [];
  let sec = 0, used = 0;
  const stepKm = (k, z) => { L.push(`- ${kmTxt(k)}km ${P[z].p}`); sec += round(k) * P[z].s; used += round(k); };
  const stepMin = (m, z, label = '') => { L.push(`- ${m}m ${P[z].p}${label}`); sec += m * 60; used += (m * 60) / P[z].s; };
  const rep = (n, fn) => { const s0 = sec, u0 = used; L.push('', `${n}x`); fn(); L.push(''); sec += (sec - s0) * (n - 1); used += (used - u0) * (n - 1); };
  let main = null;
  let m;
  if ((m = t.match(/(\d+) km voluit/)) || /halve marathon voluit/.test(t)) {
    const k = m ? num(m[1]) : 21.1;
    main = () => { L.push(`- ${String(k)}km Voluit`); sec += k * 300; used += k; };
  } else if ((m = t.match(/(\d+)×(\d+)' drempel(?:.*?(\d+)'(30)? dribbel)?/))) {
    const n = +m[1], w = +m[2], r = m[3] ? +m[3] + (m[4] ? 0.5 : 0) : 2;
    main = () => rep(n, () => { stepMin(w, 'DR'); L.push(`- ${r}m ${P.DRIB.p}`); sec += r * 60; used += (r * 60) / P.DRIB.s; });
  } else if ((m = t.match(/(\d+)×(\d+(?:,\d+)?) km (?:op [\d:–-]+\/km|marathontempo)/))) {
    const n = +m[1], k = num(m[2]);
    const z = /marathontempo/.test(m[0]) ? 'MT' : 'IV';
    const d = t.match(/(\d+)' dribbel/);
    main = () => rep(n, () => {
      stepKm(k, z);
      if (d) { L.push(`- ${d[1]}m ${P.DRIB.p}`); sec += +d[1] * 60; used += (+d[1] * 60) / P.DRIB.s; } else stepKm(1, 'R');
    });
  } else if ((m = t.match(/(\d+)' aaneengesloten tempo/))) {
    main = () => stepMin(+m[1], 'DR');
  } else if ((m = t.match(/(\d+) km waarvan (\d+) km marathontempo/)) || (m = t.match(/met (\d+) km marathontempo/))) {
    const y = num(m[2] || m[1]);
    main = () => stepKm(y, 'MT');
  } else if ((m = t.match(/laatste (\d+) km (?:op )?marathontempo/))) {
    const y = num(m[1]);
    stepKm(km - y, 'R'); stepKm(y, 'MT');
    return { steps: L, sec };
  } else if ((m = t.match(/(\d+)' los \+ (\d+) versnellingen/))) {
    stepMin(+m[1], 'R'); rep(+m[2], () => { L.push(`- 20s ${P.VS.p}`, `- 1m ${P.DRIB.p}`); sec += 80; });
    return { steps: L, sec };
  } else if ((m = t.match(/(\d+) versnellingen/))) {
    stepKm(Math.max(1, km - 1), 'R'); rep(+m[1], () => { L.push(`- 20s ${P.VS.p}`, `- 1m ${P.DRIB.p}`); sec += 80; });
    return { steps: L, sec };
  }
  if (!main) { stepKm(km, 'R'); return { steps: L, sec }; }
  // Inlopen, kern, uitlopen: de rest van de kilometers gelijk verdelen.
  main(); const mainLines = L.splice(0);
  const rest = Math.max(2, km - used);
  const warm = round(rest / 2), cool = Math.max(0.5, round(rest - warm));
  L.push(`- ${kmTxt(warm)}km ${P.R.p}`); sec += warm * P.R.s;
  L.push(...mainLines);
  L.push(`- ${kmTxt(cool)}km ${P.R.p}`); sec += cool * P.R.s;
  return { steps: L, sec };
}

export function events(from = todayISO()) {
  const out = [];
  for (const w of plan.weeks()) {
    const race = plan.raceIn(w);
    const items = [[2, w.woT, w.wo], [4, w.vrT, w.dov], [6, w.langT, w.lang]];
    for (const [off, text, km] of items) {
      const date = addDays(w.start, off);
      if (date < from) continue;
      if (race && off === 6) continue; // de wedstrijd zelf zet je er niet als training in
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

export async function push() {
  const evs = events();
  const res = await sync.fn('intervals', { action: 'push', events: evs });
  const m = meta();
  setMeta({ at: Date.now(), ids: [...new Set([...(m.ids || []), ...evs.map((e) => e.external_id)])], last: res });
  return res;
}
export async function unpush() {
  const m = meta();
  const ids = [...new Set([...(m.ids || []), ...events('2026-01-01').map((e) => e.external_id)])].filter((id) => id >= 'mt-' + todayISO());
  const res = await sync.fn('intervals', { action: 'unpush', ids });
  setMeta({ ...m, ids: (m.ids || []).filter((id) => id < 'mt-' + todayISO()), at: Date.now(), last: null });
  return res;
}

export function cardHtml() {
  const m = meta();
  const n = events().length;
  const when = m.at ? new Date(m.at).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) : null;
  const next = events().slice(0, 1)[0];
  return `<section class="card" id="woCard"><h2>Schema op je horloge</h2>
    <p>Zet je komende ${n} looptrainingen met stappen en tempo's in de kalender van Intervals.icu. Pas je later het schema aan, tik dan opnieuw: bestaande trainingen worden bijgewerkt.</p>
    ${next ? `<details class="table"><summary>Voorbeeld: ${esc(next.date)}</summary><pre class="wo-pre">${esc(next.description)}</pre></details>` : ''}
    <p class="muted small">Naar je Garmin: zet in Intervals.icu bij Settings → Garmin de optie voor het uploaden van geplande trainingen aan. Garmin zet ze dan in je agenda op het horloge.</p>
    ${when ? `<p class="muted">Laatst verstuurd: ${when}${m.last ? ` · ${m.last.saved} opgeslagen, ${m.last.withSteps} met stappen herkend` : ''}</p>` : ''}
    <div class="stack"><button class="btn btn-primary" data-act="wo-push">Zet in Intervals.icu</button>
    ${when ? '<button class="btn btn-ghost" data-act="wo-unpush">Haal ze er weer uit</button>' : ''}</div></section>`;
}
