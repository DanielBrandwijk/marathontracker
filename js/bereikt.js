// Wat je al bereikt hebt: mijlpalen, toen en nu, en een duwtje om door te gaan.
import * as store from './store.js';
import * as plan from './plan.js';
import { isEasyRun as easy } from './check.js';
import { halveTijd } from './test.js';
import { measurements } from './body.js';
import { todayISO, addDays, mondayOf, daysBetween, fmtDate, fmtDur, fmtPace, fmtKm, esc } from './util.js';

const COUNT_FROM = '2026-08-01'; // lopen tellen vanaf augustus 2026
const runs = () => store.all('act')
  .filter((a) => a.category === 'run' && a.distanceKm >= 2 && a.date >= COUNT_FROM)
  .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));

// ---------- mijlpalen ----------
export function milestones() {
  const rs = runs(), ms = measurements();
  const out = []; // { group, title, date|null, cur, target, unit }
  // Totale kilometers
  let cum = 0;
  const kmDates = {};
  const KM = [100, 250, 500, 750, 1000, 1500, 2000];
  for (const a of rs) { cum += a.distanceKm; for (const k of KM) if (!kmDates[k] && cum >= k) kmDates[k] = a.date; }
  KM.forEach((k) => out.push({ group: 'km', icon: '∑', title: `${fmtKm(k, 0)} km gelopen`, date: kmDates[k] || null, cur: cum, target: k, unit: 'km' }));
  // Aantal lopen
  [25, 50, 75, 100, 150, 200].forEach((n) => out.push({ group: 'n', icon: '#', title: `${n} lopen`, date: rs[n - 1] ? rs[n - 1].date : null, cur: rs.length, target: n, unit: 'lopen' }));
  // Langste loop
  const LR = [[10, '10 km aan één stuk'], [15, '15 km aan één stuk'], [21.1, 'Halve marathon-afstand'], [25, '25 km aan één stuk'],
    [30, '30 km aan één stuk'], [32, '32 km: piekafstand'], [42.2, 'Marathon uitgelopen']];
  const longest = rs.reduce((m, a) => Math.max(m, a.distanceKm), 0);
  LR.forEach(([k, t]) => { const a = rs.find((x) => x.distanceKm >= k - 0.05); out.push({ group: 'lr', icon: '↗', title: t, date: a ? a.date : null, cur: longest, target: k, unit: 'km' }); });
  // Halve marathon-tijden
  const halves = rs.map((a) => ({ date: a.date, durationSec: halveTijd(a) })).filter((a) => a.durationSec);
  const bestHalf = halves.length ? Math.min(...halves.map((a) => a.durationSec)) : null;
  [[7200, 'Halve marathon onder 2:00'], [6900, 'Halve marathon onder 1:55']].forEach(([s, t]) => {
    const a = halves.find((x) => x.durationSec < s);
    out.push({ group: 'hm', icon: '⏱', title: t, date: a ? a.date : null, cur: bestHalf, target: s, unit: 'time' });
  });
  // Lichaam
  if (ms.length) {
    const w0 = ms.find((m) => m.weight != null);
    const wl = ms.filter((m) => m.weight != null);
    const lost = w0 ? w0.weight - wl[wl.length - 1].weight : 0;
    [5, 10, 15, 20].forEach((k) => {
      const m = w0 && wl.find((x) => w0.weight - x.weight >= k);
      out.push({ group: 'kg', icon: '⚖', title: `${k} kilo lichter`, date: m ? m.date : null, cur: lost, target: k, unit: 'kg' });
    });
    const bmiFirst = ms.find((m) => m.bmi != null);
    const bmiNow = ms.filter((m) => m.bmi != null).pop();
    [[30, 'BMI onder 30'], [25, 'BMI onder 25: gezond gewicht']].forEach(([k, t]) => {
      const m = ms.find((x) => x.bmi != null && x.bmi < k);
      out.push({ group: 'bmi', icon: '⚖', title: t, date: m ? m.date : null, cur: bmiNow ? bmiNow.bmi : null, start: bmiFirst ? bmiFirst.bmi : null, target: k, unit: 'down' });
    });
    const visFirst = ms.find((m) => m.visceral != null);
    const visNow = ms.filter((m) => m.visceral != null).pop();
    [[12, 'Visceraal vet 12 of lager'], [10, 'Visceraal vet 10 of lager'], [9, 'Visceraal vet normaal (9)']].forEach(([k, t]) => {
      const m = ms.find((x) => x.visceral != null && x.visceral <= k);
      out.push({ group: 'vis', icon: '♥', title: t, date: m ? m.date : null, cur: visNow ? visNow.visceral : null, start: visFirst ? visFirst.visceral : null, target: k, unit: 'down' });
    });
  }
  // Wedstrijden
  for (const r of [plan.MARATHON, plan.ROTTERDAM]) {
    const a = rs.find((x) => x.date === r.date && x.distanceKm >= 40);
    out.push({ group: 'race-' + r.date, icon: '★', title: `${r.name} gefinisht`, date: a ? a.date : null, cur: null, target: null, unit: 'race', race: r });
  }
  return out;
}

function progressOf(m) {
  if (m.cur == null) return 0;
  if (m.unit === 'time') return Math.max(0, Math.min(1, (9000 - m.cur) / (9000 - m.target)));
  if (m.unit === 'down') { const s = m.start ?? m.cur; return s <= m.target ? 1 : Math.max(0, Math.min(1, (s - m.cur) / (s - m.target))); }
  return Math.max(0, Math.min(1, m.cur / m.target));
}
function leftText(m) {
  if (m.unit === 'race') return `nog ${daysBetween(todayISO(), m.race.date)} dagen`;
  if (m.cur == null) return '';
  if (m.unit === 'time') return `nu ${fmtDur(m.cur)}, nog ${fmtDur(m.cur - m.target)} sneller`;
  if (m.unit === 'down') return `nu ${fmtKm(m.cur)}, nog ${fmtKm(m.cur - m.target)} omlaag`;
  if (m.unit === 'lopen') return `nog ${m.target - m.cur} lopen`;
  return `nog ${fmtKm(m.target - m.cur, 1)} ${m.unit}`;
}
// Per groep: alles wat behaald is + de eerstvolgende.
export function split(list) {
  const done = list.filter((m) => m.date).sort((a, b) => b.date.localeCompare(a.date));
  const seen = new Set(), next = [];
  for (const m of list) if (!m.date && !seen.has(m.group)) { seen.add(m.group); next.push(m); }
  next.sort((a, b) => progressOf(b) - progressOf(a));
  return { done, next };
}

// ---------- toen en nu ----------
function periodStats(list, weeks) {
  if (!list.length) return null;
  const e = list.filter(easy);
  const paceList = e.filter((a) => a.durationSec);
  const pace = paceList.length ? paceList.reduce((s, a) => s + a.durationSec, 0) / paceList.reduce((s, a) => s + a.distanceKm, 0) : null;
  const hrList = e.filter((a) => a.avgHr && a.durationSec);
  const hr = hrList.length ? hrList.reduce((s, a) => s + a.avgHr, 0) / hrList.length : null;
  // Meters per hartslag: (meters per minuut) / hartslag. Hoger = zuiniger lopen.
  const eff = hrList.length ? hrList.reduce((s, a) => s + (a.distanceKm * 1000 / (a.durationSec / 60)) / a.avgHr, 0) / hrList.length : null;
  return {
    kmWeek: list.reduce((s, a) => s + a.distanceKm, 0) / weeks,
    longest: Math.max(...list.map((a) => a.distanceKm)),
    pace, hr, eff, n: list.length,
    calm: hrList.length ? hrList.filter((a) => a.avgHr < 145).length / hrList.length : null
  };
}
export function thenNow() {
  const rs = runs();
  if (rs.length < 3) return null;
  const start = mondayOf(rs[0].date);
  const thenList = rs.filter((a) => a.date < addDays(start, 28));
  const end = mondayOf(todayISO()), from = addDays(end, -28);
  const nowList = rs.filter((a) => a.date >= from && a.date < end);
  if (addDays(start, 28) > from) return null;
  const ms = measurements().filter((m) => m.weight != null);
  return {
    then: periodStats(thenList, 4), now: periodStats(nowList, 4), start, from,
    w0: ms[0], w1: ms[ms.length - 1]
  };
}

// ---------- duwtje ----------
const LINES = [
  'Elke kilometer die je nu loopt, hoef je op 20 maart niet meer te bewijzen.',
  'Rustig lopen voelt soms als niks doen. Het is juist waar je motor groeit.',
  'Discipline is kiezen voor wat je het liefst wilt, niet voor wat je nu wilt.',
  'Je hoeft niet elke dag goed te lopen. Je moet alleen blijven lopen.',
  'De marathon wordt niet op de racedag gewonnen, maar op gewone woensdagen in december.',
  'Een gemiste training is een zandkorrel. Opgeven is de woestijn.',
  'Je lichaam past zich aan aan wat je het steeds weer vraagt. Blijf vragen.',
  'Over drie maanden ben je blij dat je vandaag bent begonnen.',
  'Moe na een training is iets anders dan moe van het leven. Het eerste maakt je sterker.',
  'Je loopt niet tegen anderen. Je loopt tegen de versie van augustus, en die ben je al ver voorbij.'
];
function nudges() {
  const today = todayISO(), rs = runs(), out = [];
  const last = rs[rs.length - 1];
  const weeks = plan.weeks();
  const cur = weeks.find((w) => today >= w.start && today <= plan.weekEnd(w));
  if (cur && cur.status && cur.status !== 'normaal') out.push('Deze week staat op ' + (plan.STATUS[cur.status] || cur.status).toLowerCase() + '. Herstel is ook training: liever een week rustig dan een maand uit.');
  else if (last) {
    const d = daysBetween(last.date, today);
    if (d >= 5) out.push(`Je laatste loop was ${d} dagen geleden. Een rustige loop van 30 minuten telt ook en zet je weer in beweging.`);
  }
  if (cur) {
    const st = plan.stats(plan.actsInWeek(store.all('act'), cur.start));
    const t = plan.target(cur);
    if (t && st.km >= t) out.push(`Je hebt het weekdoel van ${fmtKm(t)} km al gehaald. Sterk! Extra kilometers hoeven niet: rust is nu je training.`);
    else if (t && st.km > 0) out.push(`Deze week staat er ${fmtKm(st.km)} van ${fmtKm(t)} km. Nog ${fmtKm(t - st.km)} km te gaan.`);
  }
  const race = [plan.MARATHON, plan.ROTTERDAM].find((r) => r.date >= today);
  if (race) {
    const d = daysBetween(today, race.date);
    if (d > 0) out.push(`Nog ${d} dagen tot de ${race === plan.MARATHON ? 'marathon' : 'Marathon Rotterdam'}. Dat zijn nog ongeveer ${Math.round(d / 7 * 3)} trainingen.`);
  }
  return out;
}
const dayLine = () => LINES[Math.floor(Date.now() / 864e5) % LINES.length];

// ---------- kaart op Overzicht ----------
export function homeCardHtml() {
  const rs = runs();
  if (!rs.length) return '';
  const km = rs.reduce((s, a) => s + a.distanceKm, 0);
  const { done, next } = split(milestones());
  const lastDone = done[0], nx = next.filter((m) => m.unit !== 'race')[0];
  return `<a class="card motiv-card" href="#/voortgang">
    <div class="motiv-big">${fmtKm(km, 0)} km</div>
    <div class="motiv-sub">gelopen sinds ${esc(fmtDate(rs[0].date, { weekday: false }))} · ${done.length} mijlpalen behaald</div>
    ${lastDone ? `<div class="motiv-line">✓ Laatst behaald: <b>${esc(lastDone.title)}</b></div>` : ''}
    ${nx ? `<div class="motiv-line">→ Volgende: <b>${esc(nx.title)}</b> (${esc(leftText(nx))})</div>` : ''}
    <div class="motiv-more">Bekijk je voortgang →</div>
  </a>`;
}

// ---------- pagina ----------
export function parts() {
  const rs = runs();
  const km = rs.reduce((s, a) => s + a.distanceKm, 0);
  const hours = rs.reduce((s, a) => s + (a.durationSec || 0), 0) / 3600;
  const { done, next } = split(milestones());
  const tn = thenNow();
  const nd = nudges();
  const row = (label, a, b, fmt, better) => {
    if (a == null || b == null) return '';
    const good = better === 'down' ? b < a : b > a;
    return `<tr><td>${label}</td><td class="num">${fmt(a)}</td><td class="num"><b>${fmt(b)}</b></td><td class="num ${good ? 'up-good' : ''}">${good ? '▲' : ''}</td></tr>`;
  };

  return {
    hero: `<section class="card motiv-hero">
      <div class="motiv-big">${fmtKm(km, 0)} km</div>
      <div class="motiv-sub">in ${rs.length} lopen sinds ${rs[0] ? esc(fmtDate(rs[0].date, { weekday: false, year: true })) : '–'} · ${fmtKm(hours, 0)} uur onderweg</div>
      <p class="motiv-quote">${esc(dayLine())}</p>
    </section>`,
    nudges: nd.length ? `<section class="card"><h2>Voor nu</h2><ul class="nudges">${nd.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>` : '',
    thenNow: tn && tn.now ? `<section class="card"><h2>Toen en nu</h2>
      <p class="muted">Je eerste 4 weken (vanaf ${esc(fmtDate(tn.start, { weekday: false }))}) naast de laatste 4 hele weken.</p>
      <div class="tbl-wrap"><table class="thennow"><thead><tr><th></th><th class="num">Toen</th><th class="num">Nu</th><th></th></tr></thead><tbody>
        ${row('Kilometers per week', tn.then.kmWeek, tn.now.kmWeek, (v) => fmtKm(v, 0) + ' km', 'up')}
        ${row('Langste loop', tn.then.longest, tn.now.longest, (v) => fmtKm(v, 1) + ' km', 'up')}
        ${row('Tempo rustige lopen', tn.then.pace, tn.now.pace, (v) => fmtPace(v) + '/km', 'down')}
        ${row('Hartslag rustige lopen', tn.then.hr, tn.now.hr, (v) => Math.round(v) + ' bpm', 'down')}
        ${row('Rustige lopen echt rustig (<145)', tn.then.calm, tn.now.calm, (v) => Math.round(v * 100) + '%', 'up')}
        ${row('Meters per hartslag', tn.then.eff, tn.now.eff, (v) => fmtKm(v, 2), 'up')}
        ${tn.w0 && tn.w1 && tn.w0 !== tn.w1 ? row('Gewicht', tn.w0.weight, tn.w1.weight, (v) => fmtKm(v, 1) + ' kg', 'down') : ''}
      </tbody></table></div>
      <p class="muted small">Meters per hartslag: hoeveel meter je per hartslag aflegt. Hoger betekent dat je hart minder hard hoeft te werken voor hetzelfde tempo.</p>
    </section>` : '',
    next: `<section class="card"><h2>Hier werk je naartoe</h2>
      ${next.map((m) => `<div class="meter"><div class="meter-top"><span>${esc(m.title)}</span><span class="meter-val">${esc(leftText(m))}</span></div>
        <div class="track"><div class="fill fill-now" style="width:${Math.round(progressOf(m) * 100)}%"></div></div></div>`).join('') || '<p class="empty">Alles behaald!</p>'}
    </section>`,
    done: `<section class="card"><h2>Behaald (${done.length})</h2>
      ${done.length ? `<ul class="badges">${done.map((m) => `<li><span class="badge-ico" aria-hidden="true">${m.icon}</span><span><b>${esc(m.title)}</b><small>${esc(fmtDate(m.date, { year: true }))}</small></span></li>`).join('')}</ul>` : '<p class="empty">Je eerste mijlpaal komt eraan.</p>'}
    </section>`
  };
}
