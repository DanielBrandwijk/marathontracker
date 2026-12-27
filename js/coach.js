// Coach op vaste regels: één advies per dag op basis van herstel (Intervals.icu/Garmin), je check-in en je trainingen.
import * as store from './store.js';
import * as sync from './sync.js';
import * as plan from './plan.js';
import { warning, isEasyRun, hrStand } from './check.js';
import { longOver } from './vergelijk.js';
import { longRunTip } from './voeding.js';
import { todayISO, addDays, mondayOf, fmtDate, fmtKm, esc } from './util.js';

const KEY = 'marathontracker.wellness';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };

export async function refresh(force = false) {
  const c = read();
  // Zijn de cijfers van vandaag er nog niet, kijk dan na een half uur opnieuw.
  const nu = c && (c.days || []).find((d) => d.date === todayISO());
  const wacht = nu && (nu.hrv != null || nu.sleep != null) ? 3 * 3600e3 : 1800e3;
  if (!force && c && Date.now() - c.at < wacht) return false;
  if (!sync.loggedIn || !sync.loggedIn()) return false;
  const res = await sync.fn('intervals', { action: 'wellness', oldest: addDays(todayISO(), -42) });
  localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), days: res.days || [] }));
  return true;
}
export const days = () => (read() || {}).days || [];

const median = (a) => { const s = a.filter((v) => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

export function recovery(today = todayISO()) {
  const ds = days();
  if (!ds.length) return null;
  const t = ds.find((d) => d.date === today) || null;
  const prev = ds.filter((d) => d.date < today && d.date >= addDays(today, -28));
  const base = { hrv: median(prev.map((d) => d.hrv)), rhr: median(prev.map((d) => d.rhr)) };
  const last = [...ds].reverse().find((d) => d.ctl != null && d.atl != null);
  const form = last ? last.ctl - last.atl : null;
  return { t, base, form, ctl: last ? last.ctl : null };
}

const QUALITY = /drempel|interval|marathontempo|tempo|voluit|test|1 km op|versnelling/i;

// Geeft {level, title, text, notes[]}.
export function advice(todayPlan, today = todayISO()) {
  const notes = [];
  const w = warning(today), EASY_HR = plan.easyHr();
  if (w && w.level === 'bad') return { level: w.level, title: w.title, text: 'Volg eerst de melding hierboven. Trainen komt daarna.', notes };
  const rec = recovery(today);
  const planned = todayPlan ? todayPlan.t || '' : '';
  const isRun = todayPlan && (todayPlan.run || (!/^rust\b|sportschool|geen kracht/i.test(planned) && /km|loop|rustig|drempel|interval|tempo|marathon/i.test(planned)));
  const quality = isRun && QUALITY.test(planned);
  const acts = store.all('act').filter((a) => a.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  // Lange duurloop van de laatste 3 dagen die veel langer was dan gepland
  const farRun = acts.find((a) => a.date < today && a.date >= addDays(today, -3) && longOver(a, acts));
  const far = farRun ? longOver(farRun, acts) : null;
  const bad = [];
  if (rec && rec.t) {
    const { t, base } = rec;
    if (t.hrv != null && base.hrv && t.hrv < base.hrv * 0.85) bad.push(`HRV ${Math.round(t.hrv)} (normaal ±${Math.round(base.hrv)})`);
    if (t.rhr != null && base.rhr && t.rhr >= base.rhr + 5) bad.push(`rusthartslag ${Math.round(t.rhr)} (normaal ±${Math.round(base.rhr)})`);
    if (t.sleep != null && t.sleep < 6 * 3600) bad.push(`${fmtKm(t.sleep / 3600, 1)} uur slaap`);
  }

  // Alleen iets over herstel zeggen als er iets van vandaag bekend is.
  const t0 = (rec && rec.t) || {};
  const bekend = t0.hrv != null || t0.rhr != null || t0.sleep != null;
  const start = bad.length ? `Let op: ${bad.join(', ')}. ` : bekend ? 'Je herstel ziet er goed uit. ' : 'Van vandaag zijn er nog geen herstelgegevens, dus ga af op je gevoel. ';

  let main;
  if (w && w.ziek) {
    main = { level: 'warn', title: 'Eerst beter worden', text: 'Je bent ziek. Neem rust tot je weer fit bent, en begin daarna rustig.' };
  } else if (w && isRun) {
    main = { level: 'warn', title: 'Vandaag rustig aan', text: `Je gaf aan: ${w.klachten.join(', ')}. ${quality ? `Laat het tempo vandaag weg. Loop rustig, ongeveer de helft, onder ${EASY_HR} bpm.` : 'Loop rustig en stop als het erger wordt.'} Een dag overslaan mag ook.` };
  } else if (bad.length >= 2 && isRun) {
    main = { level: 'warn', title: 'Vandaag rustig aan', text: `${cap(bad.join(', '))}. ${quality ? 'Maak van de kwaliteitstraining een rustige loop van ongeveer de helft, onder ' + EASY_HR + ' bpm.' : 'Loop korter dan gepland en houd het onder ' + EASY_HR + ' bpm, of neem een rustdag.'}` };
  } else if (bad.length === 1 && quality) {
    main = { level: 'warn', title: 'Let op je lichaam', text: `${cap(bad[0])}. Doe de training, maar begin rustig. Gaat de hartslag sneller omhoog dan normaal, stop dan na de helft van de herhalingen.` };
  } else if (far && quality) {
    main = { level: 'warn', title: 'Eerst herstellen', text: `${cap(fmtDate(farRun.date))} liep je ${fmtKm(far.km, 0)} km, ${fmtKm(far.over, 0)} km meer dan gepland. Doe vandaag de helft van de blokken, of loop alles rustig onder ${EASY_HR} bpm.` };
  } else if (isRun && todayPlan.lang && todayPlan.km) {
    main = { level: 'good', title: 'Lange duurloop', text: `Stop bij ${fmtKm(todayPlan.km, 0)} km, ook als het lekker gaat. Houd het rustig: onder ${EASY_HR} bpm. Extra kilometers kosten je dagen herstel.` };
  } else if (isRun) {
    main = { level: 'good', title: 'Train zoals gepland', text: start + (quality ? 'Loop de herhalingen in het voorgeschreven tempo, niet sneller.' : `Houd het echt rustig: onder ${EASY_HR} bpm, ook als het makkelijk voelt.`) };
  } else {
    main = { level: 'good', title: /sportschool/i.test(planned) ? 'Sportschooldag' : 'Rustdag', text: /sportschool/i.test(planned) ? 'Kracht houdt je benen sterk voor de laatste kilometers. Geen hardlopen vandaag.' : 'Rust is ook training: je lichaam wordt sterker tijdens herstel.' };
  }
  if (far && !quality) notes.push(`${cap(fmtDate(farRun.date))} liep je ${fmtKm(far.over, 0)} km meer dan gepland. Neem je rust deze dagen serieus.`);
  if (bad.length && !isRun) notes.push(cap(bad.join(', ')) + '. Ga vroeg naar bed.');

  // Vorm (fitness min vermoeidheid) uit Intervals.icu
  if (rec && rec.form != null) {
    if (rec.form < -30) notes.push(`Je vermoeidheid is hoog (vorm ${Math.round(rec.form)}). Sla deze week geen rustdagen over.`);
    else if (rec.form > 10 && today < plan.MARATHON.date && addDays(today, 14) < plan.MARATHON.date) notes.push(`Je bent fris (vorm +${Math.round(rec.form)}). Precies goed voor een stevige week.`);
  }
  // Rustige lopen te hard?
  const easy = acts.filter((a) => isEasyRun(a) && a.avgHr).slice(0, 3);
  if (easy.length === 3 && easy.every((a) => hrStand(a) === 'hoog')) notes.push(`Je laatste 3 rustige lopen zaten ruim boven ${EASY_HR} bpm. Loop langzamer, desnoods met stukjes wandelen: zo bouw je je basis.`);
  // Te veel kilometers deze week?
  const w0 = plan.weeks().find((x) => x.start === mondayOf(today));
  if (w0) {
    const km = plan.stats(plan.actsInWeek(acts, w0.start)).km, t = plan.target(w0);
    if (t && km > t * 1.1) notes.push(`Je zit al op ${fmtKm(km, 0)} van ${fmtKm(t, 0)} km deze week. Niets extra's meer.`);
  }
  // Lange duurloop morgen?
  const tomorrow = addDays(today, 1);
  const dow = new Date(tomorrow + 'T12:00').getDay();
  if (w0 && dow === (plan.langDag(w0) === 'za' ? 6 : 0) && w0.lang >= 20) notes.push(`Morgen ${fmtKm(w0.lang, 0)} km: eet vanavond extra koolhydraten en drink goed.`);
  const tip = w0 && dow === (plan.langDag(w0) === 'za' ? 6 : 0) && w0.lang ? longRunTip(w0.lang, today) : '';
  if (tip) notes.unshift(tip);
  return { ...main, notes: notes.slice(0, 2) };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function statsHtml(today = todayISO()) {
  const rec = recovery(today);
  if (!rec) return '';
  const t = rec.t || {};
  const item = (l, v) => (v ? `<span><small>${l}</small><b>${v}</b></span>` : '');
  const s = [
    item('HRV', t.hrv != null ? Math.round(t.hrv) : ''),
    item('Rusthartslag', t.rhr != null ? Math.round(t.rhr) : ''),
    item('Slaap', t.sleep != null ? fmtKm(t.sleep / 3600, 1) + ' u' : ''),
    item('Vorm', rec.form != null ? (rec.form > 0 ? '+' : '') + Math.round(rec.form) : '')
  ].join('');
  return s ? `<div class="coachstats">${s}<a class="link small" href="#/meer/uitleg">Uitleg</a></div>` : '';
}

export function cardHtml(todayPlan) {
  const a = advice(todayPlan);
  return `<div class="coach coach-${a.level}"><div class="coach-head"><span class="coach-ico" aria-hidden="true">✦</span><b>${esc(a.title)}</b></div>
    <p>${esc(a.text)}</p>${a.notes.map((n) => `<p class="coach-note">${esc(n)}</p>`).join('')}${statsHtml()}</div>`;
}
