// Weekterugblik: zondagavond en maandag een samenvatting van de afgelopen week.
import * as store from './store.js';
import * as plan from './plan.js';
import * as fitness from './fitness.js';
import { easyStats } from './check.js';
import { milestones } from './bereikt.js';
import { todayISO, addDays, mondayOf, fmtKm, esc } from './util.js';

const KEY = 'marathontracker.terugblik';

// Welke week bekijken we? Zondag vanaf 17:00: deze week. Maandag: vorige week. Anders: geen.
export function reviewWeek(now = new Date()) {
  const today = todayISO();
  const dow = now.getDay();
  if (dow === 0 && now.getHours() >= 17) return mondayOf(today);
  if (dow === 1) return addDays(mondayOf(today), -7);
  return null;
}

export function cardHtml(now = new Date()) {
  const start = reviewWeek(now);
  if (!start) return '';
  try { if (localStorage.getItem(KEY) === start) return ''; } catch (e) { /* */ }
  const end = addDays(start, 6);
  const acts = store.all('act');
  const list = plan.actsInWeek(acts, start);
  const st = plan.stats(list);
  const weeks = plan.weeks();
  const w = weeks.find((x) => x.start === start);
  const idx = w ? weeks.indexOf(w) + 1 : null;
  const fit = !w && fitness.active(start) ? fitness.settings() : null;
  const target = w ? plan.target(w) : fit ? fit.kmWeek : null;
  const gymT = w ? w.gym : fit ? fit.gymWeek : null;
  const es = easyStats(list);
  const checks = store.all('check').filter((c) => c.date >= start && c.date <= end && c.feel);
  const feel = checks.length ? checks.reduce((s, c) => s + c.feel, 0) / checks.length : null;
  const ms = milestones().filter((m) => m.date && m.date >= start && m.date <= end);
  const ratio = target ? st.km / target : null;
  let verdict;
  if (w && w.status && w.status !== 'normaal') verdict = 'Een week met ' + (plan.STATUS[w.status] || '').toLowerCase() + '. Herstel gaat voor; pak het rustig weer op.';
  else if (w && w.lang && !plan.raceIn(w) && st.longest >= w.lang + 3 && st.longest > w.lang * 1.2) verdict = `Je lange loop was ${fmtKm(st.longest, 0)} km, er stond ${fmtKm(w.lang, 0)} km. Knap, maar zo'n sprong is precies waar blessures ontstaan. Begin deze week rustig en stop bij de volgende lange loop op de geplande afstand.`;
  else if (ratio == null) verdict = 'Week afgerond.';
  else if (ratio > 1.15) verdict = 'Meer gelopen dan gepland. Fijn dat het lekker gaat, maar extra kilometers verhogen het blessurerisico. Houd je deze week aan het plan.';
  else if (ratio >= 0.9) verdict = 'Precies volgens plan. Zo bouw je het op!';
  else if (ratio >= 0.7) verdict = 'Bijna alles gedaan. Haal het niet in: gewoon door met de volgende week.';
  else verdict = 'Een lichtere week. Dat kan gebeuren; begin de nieuwe week rustig en sla niets over om in te halen.';
  const row = (l, v) => `<div><span>${l}</span><strong>${v}</strong></div>`;
  return `<section class="card review">
    <div class="card-head"><h2>${idx ? `Week ${idx} afgerond` : 'Je week'}</h2><button class="btn btn-ghost btn-small" type="button" data-act="review-close" data-v="${start}">Sluiten</button></div>
    <p>${esc(verdict)}</p>
    <div class="summary">
      ${row('Kilometers', fmtKm(st.km) + (target ? ' / ' + fmtKm(target) + ' km' : ' km'))}
      ${row('Langste loop', fmtKm(st.longest) + (w && w.lang ? ' / ' + fmtKm(w.lang) : '') + ' km')}
      ${es.n ? row('Echt rustig (onder 145)', `${es.ok} van ${es.n}`) : ''}
      ${row('Sportschool', st.gymDays + (gymT != null ? ' / ' + gymT : '') + '×')}
      ${feel ? row('Gemiddeld gevoel', feel.toFixed(1).replace('.', ',') + ' van 5') : ''}
    </div>
    ${ms.length ? `<p><b>${ms.length > 1 ? 'Nieuwe mijlpalen' : 'Nieuwe mijlpaal'}:</b> ${ms.map((m) => esc(m.title)).join(', ')} 🎉</p>` : ''}
  </section>`;
}
export function dismiss(start) { try { localStorage.setItem(KEY, start); } catch (e) { /* */ } }
