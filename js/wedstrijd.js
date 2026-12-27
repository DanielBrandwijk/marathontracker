// Wedstrijdplan: tussentijden, gels, plan B en een polsbandje om te printen.
import * as store from './store.js';
import * as plan from './plan.js';
import * as voeding from './voeding.js';
import { prognose } from './prognose.js';
import { todayISO, addDays, daysBetween, fmtDate, fmtDateLong, fmtDur, fmtPace, fmtKm, parseNum, esc, downloadFile, pad } from './util.js';

const MARA = 42.195;
const $ = (s, el = document) => el.querySelector(s);
let ui = null, which = 'a';
export function init(ctx) { ui = ctx; }
const S = () => store.get('settings') || {};
const RACES = { marathon: plan.MARATHON, rotterdam: plan.ROTTERDAM };
const acts = () => store.all('act');
const resultOf = (r) => acts().find((a) => a.date === r.date && a.category === 'run' && a.distanceKm >= 40) || null;
const up5 = (sec) => Math.ceil(sec / 300) * 300;

// Hele seconden per km die net onder de doeltijd uitkomen (4:00:00 wordt 5:41/km = 3:59:48).
const under = (sec) => Math.round(Math.floor((sec - 1) / MARA) * MARA);

export function settings(race, eigen = true) {
  const s = (eigen && store.get('race-' + race.date)) || {};
  const goal = S().goalSec || 4 * 3600;
  let a, b;
  if (race === plan.MARATHON) {
    a = under(goal);
    const pg = prognose(acts()).recent;
    b = pg && pg.t > goal + 300 ? up5(pg.t) : goal + 900;
  } else {
    // Drie weken na een marathon ben je niet helemaal hersteld: rustiger starten.
    const res = resultOf(plan.MARATHON);
    a = up5((res ? res.durationSec : goal) + 15 * 60);
    b = a + 20 * 60;
  }
  return { start: '10:00', ...s, a: s.a || a, b: s.b || b };
}

// Rustig van start (eerste 5 km 6 seconden per km langzamer), daarna vlak.
export function pacing(total) {
  const base = (total - 30) / MARA;
  const at = (km) => km * base + Math.min(km, 5) * 6;
  const kmAt = (sec) => (sec <= at(5) ? sec / (base + 6) : (sec - 30) / base);
  return { base, first: base + 6, at, kmAt };
}
const MARKS = [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, MARA];
const kmLabel = (k) => (k === MARA ? 'Finish' : k === 21.0975 ? 'Half' : String(k));

export function table(total) {
  const p = pacing(total), pr = voeding.practice();
  const g = voeding.gelTimes(total, pr);
  const gels = g.times.map((m, i) => ({ n: i + 1, min: m, km: Math.round(p.kmAt(m * 60)) }));
  const rows = [...MARKS.map((k) => ({ km: k, label: kmLabel(k), t: p.at(k) })), ...gels.map((x) => ({ km: x.km, gel: x.n, label: String(x.km), t: p.at(x.km) }))]
    .sort((x, y) => x.km - y.km);
  // Gel op een tussentijd: samenvoegen.
  const out = [];
  for (const r of rows) { const l = out[out.length - 1]; if (l && l.km === r.km) { l.gel = l.gel || r.gel; } else out.push({ ...r }); }
  return { p, rows: out, gels, gelG: pr.gelG, perHour: g.perHour, practiced: pr.best };
}
const hrMax30 = () => Math.round((S().maxHr || 174) * 0.89);

export function planB(total) {
  const p = pacing(total), t30 = p.at(30), rest = MARA - 30;
  return [
    { when: 'Tot 2 minuten achter', what: `Houd ${fmtPace(p.base)}/km vast. Haal het niet in met een versnelling.`, t: total + 120 },
    { when: '2 tot 5 minuten achter', what: `Laat het doel los en loop ${fmtPace(p.base + 20)}/km. Zo voorkom je dat het helemaal stopt.`, t: t30 + 210 + rest * (p.base + 20) },
    { when: 'Meer dan 5 minuten achter, of kramp', what: 'Wissel 9 minuten rustig lopen af met 1 minuut stevig wandelen. Drink en eet bij elke post.', t: t30 + 420 + rest * (p.base + 55) }
  ];
}

function clock(start, min) { const [h, m] = start.split(':').map(Number); const t = ((h * 60 + m + min) % 1440 + 1440) % 1440; return `${pad(Math.floor(t / 60))}:${pad(Math.round(t % 60))}`; }
function dayList(race, s) {
  const d = (n) => fmtDate(addDays(race.date, -n), { weekday: true });
  return [
    [`${d(3)} t/m ${d(1)}`, 'Meer koolhydraten: brood, pasta, rijst. Minder vezels en vet. Elke avond vroeg naar bed.'],
    [d(1), 'Leg alles klaar: startnummer, schoenen die je kent, gels, polsbandje, oud shirt voor de start. Horloge opladen.'],
    [clock(s.start, -180), 'Ontbijt dat je kent van je lange lopen. Rustig blijven drinken.'],
    [clock(s.start, -60), 'Bij de start zijn. Tas inleveren, naar de wc.'],
    [clock(s.start, -15), 'Paar slokken water, 5 minuten losdribbelen. Meer inlopen hoeft niet.'],
    [s.start, `Start. De eerste 5 km voelen te makkelijk. Dat hoort zo.`]
  ];
}

function realism(race, s) {
  const today = todayISO();
  if (race === plan.ROTTERDAM) return `Je loopt Rotterdam drie weken na je eerste marathon. Je lijf is dan niet volledig hersteld. Plan A is daarom ${resultOf(plan.MARATHON) ? '15 minuten rustiger dan je eerste marathon' : 'een kwartier rustiger dan je doeltijd'}. Voel je je niet goed, dan is uitlopen met plezier het doel.`;
  const pg = prognose(acts()).recent;
  if (!pg) return 'De laatste 6 weken is er geen loop van 10 km of langer, dus de app kan niet zeggen of plan A haalbaar is.';
  const diff = pg.t - s.a;
  const test = '2027-01-17';
  if (diff <= 0) return `Je prognose is ${fmtDur(pg.t)}. Plan A past daarbij.`;
  if (today <= test) return `Je prognose is nu ${fmtDur(pg.t)}, ${fmtDur(diff)} boven plan A. Dat zegt nog niet alles, want rustige lopen geven een te langzame prognose. De halve marathon-test van 17 januari geeft het eerlijke antwoord.`;
  if (diff < 300) return `Je prognose is ${fmtDur(pg.t)}, net boven plan A. Start op plan A en beslis op 30 km.`;
  return `Je prognose is ${fmtDur(pg.t)}, ${fmtDur(diff)} boven plan A. Start dan liever op plan B. Voel je je na 30 km goed, dan mag je versnellen.`;
}

function splitsHtml(t) {
  return `<div class="tbl-wrap"><table class="splits"><thead><tr><th>Km</th><th class="num">Tijd</th><th>Gel</th></tr></thead><tbody>
    ${t.rows.map((r) => `<tr class="${r.label === 'Finish' ? 'best' : ''}"><td>${r.label}</td><td class="num">${fmtDur(r.t)}</td><td>${r.gel ? `<span class="gel">Gel ${r.gel}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

export function render(view, sub) {
  const key = sub === 'rotterdam' || (!sub && todayISO() > plan.MARATHON.date) ? 'rotterdam' : 'marathon';
  const race = RACES[key], s = settings(race), total = s[which], t = table(total);
  const seg = (v, l) => `<label><input type="radio" name="planab" value="${v}" ${which === v ? 'checked' : ''}><span>${l}<small>${fmtDur(s[v])}</small></span></label>`;
  view.innerHTML = `<a class="link back" href="#/schema">← Schema</a><h1>Wedstrijdplan</h1>
    <div class="chips">${Object.entries(RACES).map(([k, r]) => `<a class="chip" href="#/wedstrijd/${k}" ${k === key ? 'aria-current="page"' : ''}>${esc(r.name)}</a>`).join('')}</div>
    <section class="card"><div class="card-head"><h2>${esc(fmtDateLong(race.date))}</h2><button class="btn btn-secondary btn-small" data-act="race-edit" data-id="${key}">Aanpassen</button></div>
      <p>${esc(realism(race, s))}</p>
      <div class="seg seg-thema" style="--n:2" role="radiogroup" aria-label="Plan">${seg('a', 'Plan A')}${seg('b', 'Plan B')}</div></section>
    <section class="card"><h2>Tempo</h2>
      <div class="tiles"><div class="tile"><div class="v">${fmtPace(t.p.first)}</div><div class="l">Km 1 tot 5, per km</div></div><div class="tile"><div class="v">${fmtPace(t.p.base)}</div><div class="l">Daarna, per km</div></div></div>
      <ul class="nudges"><li>Blijf tot 30 km onder ongeveer ${hrMax30()} bpm. Ga je erboven, neem dan gas terug.</li>
      <li>Je horloge meet bijna altijd iets te veel afstand. Kijk bij de kilometerborden naar je tijd, niet naar het tempo op je pols.</li></ul>
      ${splitsHtml(t)}</section>
    <section class="card"><h2>Gels en water</h2>
      <p><b>${t.gels.length} gels</b>, op km ${t.gels.map((g) => g.km).join(', ')}. Dat is ${Math.round(t.perHour)} g koolhydraten per uur bij ${t.gelG} g per gel${t.practiced ? '' : '; je hebt dit nog niet geoefend'}.</p>
      <ul class="nudges"><li>Neem elke gel vlak voor een waterpost en spoel hem weg met een paar slokken water.</li><li>Drink bij elke post een halve beker, ook als je geen dorst hebt. Waar de posten staan, vind je bij de organisatie.</li><li>Neem alleen wat je op lange lopen hebt geoefend.</li></ul></section>
    ${voeding.historyHtml()}
    <section class="card"><h2>Als het op 30 km tegenzit</h2><p>Op schema ben je daar op <b>${fmtDur(t.p.at(30))}</b>.</p>
      <ul class="adjlist">${planB(total).map((r) => `<li><b>${r.when}</b><span>${esc(r.what)}</span><span>Finish rond ${fmtDur(Math.ceil(r.t / 60) * 60).replace(/:00$/, '')}</span></li>`).join('')}</ul>
      <p class="note-bad">Pijn op de borst, duizelig of verward? Stop en ga naar de EHBO. Geen tijd is dat waard.</p></section>
    <section class="card"><h2>De dagen ervoor</h2>${store.get('race-' + race.date) ? '' : '<p class="muted">Starttijd 10:00 is een aanname. Vul de echte tijd in bij Aanpassen, bovenaan.</p>'}<ul class="checklist">${dayList(race, s).map(([w, x]) => `<li><span>${esc(w)}</span><span>${esc(x)}</span></li>`).join('')}</ul></section>
    <section class="card"><h2>Mee op je pols</h2><p>Print dit op A4: twee polsbandjes (plan A en plan B) en je hele plan op één blad.</p>
      <button class="btn btn-primary btn-big" data-act="race-print" data-id="${key}">Polsbandje en plan downloaden</button></section>`;
  view.querySelectorAll('input[name=planab]').forEach((r) => r.addEventListener('change', () => { which = r.value; const y = window.scrollY; render(view, key); window.scrollTo(0, y); }));
}

export function openForm(key) {
  const race = RACES[key], s = settings(race);
  ui.openSheet(`<h2>${esc(race.name)}</h2><form id="raceForm" novalidate>
      <label class="field"><span>Starttijd</span><input type="time" name="start" value="${esc(s.start)}"></label>
      <div class="grid2"><label class="field"><span>Plan A (u:mm:ss)</span><input name="a" autocomplete="off" value="${fmtDur(s.a)}"></label>
      <label class="field"><span>Plan B (u:mm:ss)</span><input name="b" autocomplete="off" value="${fmtDur(s.b)}"></label></div>
      <p class="hint">Plan A is je doel. Plan B is een tijd waar je ook tevreden mee bent.</p><p class="form-error" id="raceErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${store.get('race-' + race.date) ? '<button class="btn btn-secondary" type="button" id="raceReset">Terug naar voorstel van de app</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div></form>`, (sh) => {
    const f = $('#raceForm', sh), E = f.elements;
    const read = (v) => { const p = v.trim().split(':').map(Number); return p.some(isNaN) || p.length < 2 ? NaN : p[0] * 3600 + p[1] * 60 + (p[2] || 0); };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const a = read(E.a.value), b = read(E.b.value);
      const err = (m) => { const p = $('#raceErr', sh); p.textContent = m; p.hidden = false; };
      if (!(a > 9000 && a < 25200) || !(b > 9000 && b < 25200)) return err('Schrijf de tijden als 3:59:48.');
      if (b < a) return err('Plan B hoort langzamer te zijn dan plan A.');
      // Alleen eigen tijden bewaren: anders volgt het plan je doeltijd niet meer.
      const d = settings(race, false), eigen = (v, std) => (v === Math.round(std) ? null : v);
      store.put({ id: 'race-' + race.date, kind: 'race', date: race.date, start: E.start.value || '10:00', a: eigen(a, d.a), b: eigen(b, d.b) });
      ui.closeSheet(); ui.toast('Opgeslagen'); ui.rerender();
    });
    const rs = $('#raceReset', sh); if (rs) rs.addEventListener('click', () => { store.remove('race-' + race.date); ui.closeSheet(); ui.toast('Voorstel teruggezet'); ui.rerender(); });
  });
}

// Kaart op Overzicht in de laatste vier weken voor een wedstrijd.
export function homeCardHtml(today = todayISO()) {
  const key = Object.keys(RACES).find((k) => RACES[k].date >= today && daysBetween(today, RACES[k].date) <= 28);
  if (!key) return '';
  const r = RACES[key], s = settings(r);
  return `<a class="card cardlink" href="#/wedstrijd/${key}"><h2>Je wedstrijdplan</h2><p>${esc(r.name)}: plan A ${fmtDur(s.a)}, plan B ${fmtDur(s.b)}. Tussentijden, gels en je polsbandje →</p></a>`;
}

// ---------- printversie ----------
export function printHtml(key, owner) {
  const race = RACES[key], s = settings(race);
  const title = `Wedstrijdplan ${race.name}`;
  const band = (v, l) => { const t = table(s[v]); return `<div class="band"><div class="bh">${l}<b>${fmtDur(s[v])}</b><small>${fmtPace(t.p.first)} → ${fmtPace(t.p.base)}/km</small></div>
    ${t.rows.map((r) => `<div class="br${r.label === 'Finish' ? ' fin' : ''}${r.gel ? ' g' : ''}"><span>${r.label}</span><b>${fmtDur(r.t)}</b><i>${r.gel ? 'GEL' : ''}</i></div>`).join('')}</div>`; };
  const t = table(s.a);
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} – ${esc(owner)}</title><meta name="author" content="${esc(owner)}"><style>
@page { size: A4; margin: 12mm; @bottom-left { content: "${esc(owner)} · ${esc(title)}"; font: 9pt Arial, sans-serif; color: #5b6870; } }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0 auto; max-width: 186mm; padding: 6mm 0; color: #14232B; font: 10.5pt/1.4 "Segoe UI", Arial, sans-serif; background: #fff; }
h1 { font-size: 24pt; margin: 0; } h2 { font-size: 13pt; margin: 12px 0 4px; border-bottom: 2px solid #7d2a19; } .sub { color: #44535b; margin: 2px 0 10px; }
.wrap { display: grid; grid-template-columns: 46mm 46mm 1fr; gap: 6mm; align-items: start; }
.band { border: 1px dashed #777; width: 46mm; padding: 2mm; }
.bh { background: #7d2a19; color: #fff; padding: 2mm; text-align: center; font-size: 9pt; } .bh b { display: block; font-size: 16pt; line-height: 1.1; } .bh small { font-size: 8pt; }
.br { display: grid; grid-template-columns: 12mm 1fr 9mm; align-items: center; padding: 1.1mm 1mm; border-bottom: 1px solid #ccc; font-variant-numeric: tabular-nums; }
.br span { font-size: 9pt; } .br b { font-size: 12.5pt; } .br i { font: 700 8pt Arial, sans-serif; text-align: right; } .br.g { background: #fbe3a6; } .br.fin { background: #e6efe6; }
ul { margin: 4px 0; padding-left: 16px; } li { margin-bottom: 3px; } table { border-collapse: collapse; width: 100%; font-size: 9.5pt; } td { padding: 3px 4px; border-bottom: 1px solid #ddd; vertical-align: top; }
@media (max-width: 700px) { body { padding: 12px; } .wrap { grid-template-columns: 46mm 46mm; } .txt { grid-column: 1 / -1; } }
</style></head><body><h1>${esc(title)}</h1><p class="sub">${esc(owner)} · ${esc(fmtDateLong(race.date))} · start ${esc(s.start)}</p>
<div class="wrap">${band('a', 'Plan A')}${band('b', 'Plan B')}<div class="txt">
<h2>Tempo</h2><ul><li>Km 1 tot 5: rustig, het voelt te makkelijk.</li><li>Tot 30 km onder ongeveer ${hrMax30()} bpm.</li><li>Kijk bij de borden naar je tijd.</li></ul>
<h2>Gels en water</h2><ul><li>${t.gels.length} gels van ${t.gelG} g (plan A), vlak voor een waterpost.</li><li>Elke post een halve beker water.</li></ul>
<h2>Als het op 30 km tegenzit (plan A)</h2><table>${planB(s.a).map((r) => `<tr><td><b>${r.when}</b><br>${esc(r.what)}</td></tr>`).join('')}</table>
<h2>Vooraf</h2><table>${dayList(race, s).map(([w, x]) => `<tr><td><b>${esc(w)}</b></td><td>${esc(x)}</td></tr>`).join('')}</table>
<h2>Stop direct</h2><p>Pijn op de borst, duizelig of verward: stop en ga naar de EHBO.</p></div></div>
<p class="sub">Knip een bandje uit langs de stippellijn, plak er doorzichtig plakband over en vouw het om je pols.</p></body></html>`;
}
export function download(key, owner) { downloadFile(`Wedstrijdplan ${RACES[key].name} ${owner}.html`, printHtml(key, owner), 'text/html'); }
