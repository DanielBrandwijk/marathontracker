// A4-overzicht (HTML, af te drukken of als PDF te bewaren) en het schema als agendabestand (.ics).
import * as store from './store.js';
import * as plan from './plan.js';
import { prognose, trainingsZin } from './prognose.js';
import { measurements, METRICS } from './body.js';
import { milestones, split, thenNow } from './bereikt.js';
import { halveTijd } from './test.js';
import { hrOk, easyStats, MARGE_HR } from './check.js';
import { todayISO, addDays, daysBetween, fmtDate, fmtDateLong, fmtDur, fmtPace, fmtKm, esc, downloadFile, MAANDEN, fromISO } from './util.js';

const FASE = { Basis: '#7FA35E', Opbouw: '#2F7489', Specifiek: '#23395B', Taper: '#9FAEB2', Race: '#F2C230', Rotterdam: '#F2C230' };
const n1 = (v, d = 1) => (v == null ? '–' : fmtKm(v, d));
const shortD = (s) => { const d = fromISO(s); return d.getDate() + ' ' + MAANDEN[d.getMonth()]; };

function runs() {
  return store.all('act').filter((a) => a.category === 'run' && a.distanceKm >= 2 && a.date >= '2026-08-01')
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
}

export function reportHtml(owner, settings) {
  const today = todayISO();
  const rs = runs();
  const acts = store.all('act');
  const weeks = plan.weeks();
  const pg = prognose(acts, today);
  const pred = pg.recent || pg.best;
  const goal = settings.goalSec || 4 * 3600;
  const longest = rs.reduce((m, a) => (!m || a.distanceKm > m.distanceKm ? a : m), null);
  const halves = rs.map((a) => ({ ...a, durationSec: halveTijd(a) })).filter((a) => a.durationSec);
  const bestHalf = halves.reduce((m, a) => (!m || a.durationSec < m.durationSec ? a : m), null);
  const totalKm = rs.reduce((s, a) => s + a.distanceKm, 0);
  const daysTo = daysBetween(today, plan.MARATHON.date);
  const curIdx = weeks.findIndex((w) => today >= w.start && today <= plan.weekEnd(w));
  const { done, next } = split(milestones());
  const tn = thenNow();
  const ms = measurements();
  const title = 'Op weg naar de marathon';

  const kpi = (v, l) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const weekRows = weeks.map((w, i) => {
    const list = plan.actsInWeek(acts, w.start);
    const st = plan.stats(list);
    const past = w.start <= today;
    const es = easyStats(list);
    return `<tr${i === curIdx ? ' class="now"' : ''}><td>${i + 1}</td><td><i class="dot" style="background:${FASE[w.fase] || '#999'}"></i>${esc(w.fase || '')}</td><td>${shortD(w.start)}</td>
      <td class="n">${n1(plan.target(w))}</td><td class="n">${past ? n1(st.km) : ''}</td><td class="n">${n1(w.lang)}</td><td class="n">${past ? n1(st.longest) : ''}</td>
      <td class="n">${past && es.n ? `${es.ok}/${es.n}` : ''}</td><td class="n">${past ? st.gymDays + '/' + w.gym : ''}</td><td>${esc(w.status && w.status !== 'normaal' ? plan.STATUS[w.status] : '')}</td></tr>`;
  }).join('');
  const phases = [...new Set(weeks.map((w) => w.fase || ''))];
  const schemaHtml = phases.map((f) => `<h3><i class="dot" style="background:${FASE[f] || '#999'}"></i>${esc(f || 'Schema')}</h3>
    <table><thead><tr><th>Week</th><th>Start</th><th>Woensdag</th><th>Vrijdag</th><th>Lange duurloop</th><th class="n">Totaal</th></tr></thead><tbody>
    ${weeks.map((w, i) => ({ w, i })).filter(({ w }) => (w.fase || '') === f).map(({ w, i }) => `<tr${i === curIdx ? ' class="now"' : ''}><td>${i + 1}</td><td>${shortD(w.start)}</td>
      <td>${esc(plan.toon(w.woT))}${w.wo ? ` <span class="m">(${n1(w.wo)} km)</span>` : ''}</td><td>${esc(plan.toon(w.vrT))}${w.dov ? ` <span class="m">(${n1(w.dov)} km)</span>` : ''}</td>
      <td>${esc(plan.toon(w.langT))} <span class="m">(${n1(w.lang)} km)</span></td><td class="n">${n1(plan.target(w))}</td></tr>`).join('')}
    </tbody></table>`).join('');
  const usedM = METRICS.filter((m) => ms.some((x) => x[m.k] != null) && ['weight', 'bmi', 'fatPct', 'fatKg', 'muscleKg', 'skeletalPct', 'visceral', 'bodyAge'].includes(m.k));
  const bodyHtml = ms.length ? `<table><thead><tr><th></th>${ms.map((m) => `<th class="n">${shortD(m.date)}</th>`).join('')}<th class="n">Verschil</th></tr></thead><tbody>
    ${usedM.map((m) => {
      const vals = ms.map((x) => x[m.k]);
      const f = vals.find((v) => v != null), l = [...vals].reverse().find((v) => v != null);
      const d = l - f;
      return `<tr><td>${esc(m.l)}${m.u ? ` <span class="m">(${m.u})</span>` : ''}</td>${vals.map((v) => `<td class="n">${n1(v, m.d)}</td>`).join('')}<td class="n"><b>${d > 0 ? '+' : d < 0 ? '−' : ''}${n1(Math.abs(d), m.d)}</b></td></tr>`;
    }).join('')}</tbody></table>` : '<p>Nog geen metingen.</p>';
  const tnRow = (l, a, b, f) => (a == null || b == null ? '' : `<tr><td>${l}</td><td class="n">${f(a)}</td><td class="n"><b>${f(b)}</b></td></tr>`);
  const runRows = rs.slice().reverse().map((a) => {
    const ok = hrOk(a);
    return `<tr><td>${esc(fmtDate(a.date, { year: false }))}</td><td>${esc(a.type || '')}${a.indoor ? ' (loopband)' : ''}</td><td class="n">${n1(a.distanceKm, 2)}</td>
      <td class="n">${fmtDur(a.durationSec)}</td><td class="n">${a.durationSec ? fmtPace(a.durationSec / a.distanceKm) : '–'}</td>
      <td class="n${ok === false ? ' hi' : ok ? ' ok' : ''}">${a.avgHr ? Math.round(a.avgHr) : '–'}</td><td>${esc(a.note || '')}</td></tr>`;
  }).join('');

  return `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} – ${esc(owner)}</title><meta name="author" content="${esc(owner)}">
<style>
@page { size: A4; margin: 16mm 14mm 18mm;
  @bottom-left { content: "${esc(owner)} · ${title}"; font: 9pt Barlow, Arial, sans-serif; color: #5b6870; }
  @bottom-right { content: counter(page) " / " counter(pages); font: 9pt Barlow, Arial, sans-serif; color: #5b6870; } }
* { box-sizing: border-box; }
body { margin: 0; background: #F3F5F4; color: #14232B; font: 10.5pt/1.45 Barlow, "Segoe UI", Arial, sans-serif; }
main { max-width: 190mm; margin: 0 auto; padding: 10mm 0; }
section { break-before: page; } section:first-of-type { break-before: auto; }
h1, h2, h3 { font-family: "Barlow Condensed", "Arial Narrow", Arial, sans-serif; line-height: 1.1; margin: 0 0 6px; }
h1 { font-size: 34pt; } h2 { font-size: 20pt; margin-top: 4px; border-bottom: 3px solid #14232B; padding-bottom: 4px; } h3 { font-size: 13pt; margin-top: 14px; }
.sub { color: #44535b; font-size: 12pt; margin-bottom: 14px; }
.kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin: 14px 0; }
.kpi { background: #fff; border-radius: 8px; padding: 10px; border-top: 4px solid #2F7489; }
.kpi .v { font: 700 18pt "Barlow Condensed", "Arial Narrow", Arial, sans-serif; } .kpi .l { font-size: 9pt; color: #5b6870; }
table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; font-size: 9pt; background: #fff; }
th, td { padding: 4px 6px; border-bottom: 1px solid #dfe5e3; text-align: left; vertical-align: top; }
th { background: #14232B; color: #fff; font-weight: 600; } td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
tr.now td { background: #fdf3cf; font-weight: 600; } tr { break-inside: avoid; }
.m { color: #6b777d; } .ok { color: #1d7a3a; font-weight: 700; } .hi { color: #b3261e; font-weight: 700; }
.dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; }
ul.ms { columns: 2; padding-left: 18px; margin: 6px 0; } ul.ms li { break-inside: avoid; margin-bottom: 3px; }
.road { display: flex; align-items: flex-end; gap: 2px; height: 90px; margin: 10px 0 2px; }
.road div { flex: 1; border-radius: 3px 3px 0 0; }
.road-l { display: flex; justify-content: space-between; font-size: 8pt; color: #5b6870; }
.note { font-size: 9pt; color: #5b6870; }
@media screen { section { background: #fff0; padding-top: 18px; } }
</style></head><body><main>
<section>
  <h1>${title}</h1>
  <div class="sub">${esc(owner)} · stand ${esc(fmtDateLong(today))}${curIdx >= 0 ? ` · week ${curIdx + 1} van ${weeks.length}` : ''}</div>
  <p>Marathon op <b>${esc(fmtDateLong(plan.MARATHON.date))}</b> met als doel <b>${fmtDur(goal)}</b> (${fmtPace(goal / 42.195)}/km). Daarna <b>${esc(plan.ROTTERDAM.name)}</b> op ${esc(fmtDateLong(plan.ROTTERDAM.date))}.</p>
  <div class="kpis">
    ${kpi(longest ? n1(longest.distanceKm) + ' km' : '–', 'Langste loop' + (longest ? ' · ' + shortD(longest.date) : ''))}
    ${kpi(bestHalf ? fmtDur(bestHalf.durationSec) : '–', 'Snelste halve marathon' + (bestHalf ? ' · ' + shortD(bestHalf.date) : ''))}
    ${kpi(pred ? fmtDur(pred.t) : '–', 'Prognose (Riegel)' + (pred ? ' · ' + (pg.recent ? 'laatste 6 wk' : 'beste ooit') : ''))}
    ${kpi(fmtDur(goal), 'Doeltijd')}
    ${kpi(daysTo > 0 ? Math.ceil(daysTo / 7) : '–', 'Weken tot de start')}
  </div>
  ${pred ? `<p class="note">Prognose volgens de formule van Riegel (tijd × (42,195 / afstand)<sup>1,06</sup>) op basis van ${n1(pred.km)} km in ${fmtDur(pred.sec)} op ${shortD(pred.a.date)}${pg.best && pg.best !== pred ? `; beste ooit ${fmtDur(pg.best.t)}` : ''}.${pred.voluit ? '' : ' ' + trainingsZin(today)}</p>` : ''}
  <h3>Lange duurloop per week</h3>
  <div class="road">${weeks.map((w) => `<div title="${shortD(w.start)}" style="height:${Math.max(4, (w.lang / 42.2) * 100)}%;background:${FASE[w.fase] || '#999'};opacity:${w.start <= today ? 1 : 0.45}"></div>`).join('')}</div>
  <div class="road-l"><span>${shortD(weeks[0] ? weeks[0].start : today)}</span><span>${shortD(plan.MARATHON.date)}</span><span>${shortD(plan.ROTTERDAM.date)}</span></div>
  <p class="note">Volle kleur = gelopen weken, licht = nog te gaan. Kleuren: Basis, Opbouw, Specifiek, Taper, Race.</p>
  <h3>Wat je al bereikt hebt</h3>
  <p><b>${n1(totalKm, 0)} km</b> in ${rs.length} lopen sinds ${rs[0] ? esc(fmtDate(rs[0].date, { weekday: false, year: true })) : '–'}. ${done.length} mijlpalen behaald.</p>
  <ul class="ms">${done.map((m) => `<li><b>${esc(m.title)}</b> <span class="m">${shortD(m.date)}</span></li>`).join('')}</ul>
  ${tn && tn.now ? `<h3>Toen en nu</h3><table><thead><tr><th></th><th class="n">Eerste 4 weken</th><th class="n">Laatste 4 weken</th></tr></thead><tbody>
    ${tnRow('Kilometers per week', tn.then.kmWeek, tn.now.kmWeek, (v) => n1(v, 0) + ' km')}
    ${tnRow('Langste loop', tn.then.longest, tn.now.longest, (v) => n1(v) + ' km')}
    ${tnRow('Tempo rustige lopen', tn.then.pace, tn.now.pace, (v) => fmtPace(v) + '/km')}
    ${tnRow('Hartslag rustige lopen', tn.then.hr, tn.now.hr, (v) => Math.round(v) + ' bpm')}
    ${tnRow('Meters per hartslag', tn.then.eff, tn.now.eff, (v) => n1(v, 2))}
  </tbody></table>` : ''}
  ${next.length ? `<h3>Hier werk je naartoe</h3><ul class="ms">${next.map((m) => `<li>${esc(m.title)}</li>`).join('')}</ul>` : ''}
</section>
<section>
  <h2>Voortgang per week</h2>
  <p class="note">Rustig = rustige en lange lopen met een gemiddelde hartslag onder ${plan.easyHr() + MARGE_HR} bpm.</p>
  <table><thead><tr><th>Wk</th><th>Fase</th><th>Start</th><th class="n">Plan km</th><th class="n">Gelopen</th><th class="n">Lang plan</th><th class="n">Langste</th><th class="n">Rustig</th><th class="n">Sportschool</th><th>Status</th></tr></thead>
  <tbody>${weekRows}</tbody></table>
</section>
<section>
  <h2>Lichaam</h2>
  ${bodyHtml}
</section>
<section>
  <h2>Schema</h2>
  <p>Vast weekritme: maandag sportschool (niet hardlopen), dinsdag rust, woensdag kwaliteit, donderdag sportschool, vrijdag rustig, zaterdag of zondag de lange duurloop.</p>
  ${schemaHtml}
</section>
<section>
  <h2>Alle lopen</h2>
  <table><thead><tr><th>Datum</th><th>Type</th><th class="n">km</th><th class="n">Tijd</th><th class="n">Tempo</th><th class="n">Hartslag</th><th>Notitie</th></tr></thead><tbody>${runRows}</tbody></table>
</section>
</main></body></html>`;
}

export function downloadReport(owner, settings, fileBase) {
  downloadFile(fileBase + ' overzicht.html', reportHtml(owner, settings), 'text/html');
}

// ---------- schema als agendabestand ----------
const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const fold = (line) => { const out = []; let s = line; while (s.length > 73) { out.push(s.slice(0, 73)); s = ' ' + s.slice(73); } out.push(s); return out.join('\r\n'); };
const dstr = (iso) => iso.replace(/-/g, '');

export function buildICS(owner) {
  const today = todayISO();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = [];
  const add = (date, slot, summary, desc) => {
    ev.push(['BEGIN:VEVENT', `UID:mt-${date}-${slot}@marathon`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${dstr(date)}`,
      `DTEND;VALUE=DATE:${dstr(addDays(date, 1))}`, `SUMMARY:${icsEsc(summary)}`, desc ? `DESCRIPTION:${icsEsc(desc)}` : null,
      'TRANSP:TRANSPARENT', 'END:VEVENT'].filter(Boolean).map(fold).join('\r\n'));
  };
  for (const w of plan.weeks()) {
    if (plan.weekEnd(w) < today) continue;
    const rows = plan.dayPlan(w, {}, []);
    const map = { Ma: 0, Di: 1, Wo: 2, Do: 3, Vr: 4, Za: 5, Zo: 6, 'Za/zo': 6 };
    for (const r of rows) {
      if (plan.eigenDagen(w) ? !r.run && !r.gym && !r.race : r.d === 'Di') continue;
      const date = addDays(w.start, map[r.d] ?? 0);
      if (date < today) continue;
      if (r.d === 'Vr' && r.t === 'Rust') continue;
      const gym = plan.eigenDagen(w) ? !r.run && !r.race : r.d === 'Ma' || (r.d === 'Do' && !r.run);
      const summary = r.race || /^rust\b/i.test(r.t) ? r.t : gym ? r.t.split(' – ')[0] : `Lopen: ${r.t}`;
      const desc = [r.hr, w.focus, r.d === 'Za/zo' ? 'Zaterdag of zondag.' : ''].filter(Boolean).join('\n');
      add(date, r.d.replace('/', ''), summary, desc);
    }
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${icsEsc(owner)}//Marathonschema//NL`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc('Marathonschema')}`, ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
export function downloadICS(owner) {
  downloadFile('marathonschema.ics', buildICS(owner), 'text/calendar');
}
