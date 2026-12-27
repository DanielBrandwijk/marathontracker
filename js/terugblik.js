// Weekterugblik: zondagavond en maandag een samenvatting van de afgelopen week. Het oordeel staat ook bij elke oude week in het Schema.
import * as store from './store.js';
import * as plan from './plan.js';
import * as fitness from './fitness.js';
import { easyStats, inWeek, klachtTekst } from './check.js';
import { milestones } from './bereikt.js';
import { testZin } from './aanpassen.js';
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
/** De week waarvan de terugblik nu op Overzicht staat, of null. */
export function openWeek(now = new Date()) {
  const start = reviewWeek(now);
  try { if (start && localStorage.getItem(KEY) === start) return null; } catch (e) { /* */ }
  return start;
}

/** Eén zin over een afgeronde week. w = week uit het schema (of null), ratio = gelopen / gepland. */
export function oordeel(w, st, ratio) {
  if (w && w.status && w.status !== 'normaal') return 'Een week met ' + (plan.STATUS[w.status] || '').toLowerCase() + '. Herstel gaat voor; pak het rustig weer op.';
  if (w && plan.raceIn(w)) return st.longest >= 40 ? 'Wedstrijdweek. Gefeliciteerd, en neem nu je rust.' : 'Wedstrijdweek.';
  const over = w && plan.teVeel(w, st);
  if (over && over.lang) return `Je lange loop was ${fmtKm(st.longest, 0)} km, er stond ${fmtKm(w.lang, 0)} km. Knap, maar zo'n sprong is precies waar blessures ontstaan. Stop bij de volgende lange loop op de geplande afstand.`;
  if (ratio == null) return 'Week afgerond.';
  if (ratio > 1.15) return 'Meer gelopen dan gepland. Fijn dat het lekker gaat, maar extra kilometers verhogen het blessurerisico. Houd je aan het plan.';
  if (ratio >= 0.9) return 'Precies volgens plan. Zo bouw je het op!';
  if (ratio >= 0.7) return 'Bijna alles gedaan. Haal het niet in: gewoon door met de volgende week.';
  return 'Een lichtere week. Dat kan gebeuren. Haal het niet in.';
}

export function cardHtml(now = new Date()) {
  const start = openWeek(now);
  if (!start) return '';
  const end = addDays(start, 6);
  const list = plan.actsInWeek(store.all('act'), start);
  const st = plan.stats(list);
  const weeks = plan.weeks();
  const w = weeks.find((x) => x.start === start);
  const idx = w ? weeks.indexOf(w) + 1 : null;
  const fit = !w && fitness.active(start) ? fitness.settings() : null;
  const target = w ? plan.target(w) : fit ? fit.kmWeek : null;
  const gymT = w ? w.gym : fit ? fit.gymWeek : null;
  const es = easyStats(list);
  const bijz = klachtTekst(inWeek(start));
  const ms = milestones().filter((m) => m.date && m.date >= start && m.date <= end);
  const row = (l, v) => `<div><span>${l}</span><strong>${v}</strong></div>`;
  return `<section class="card review${w && plan.teVeel(w, st) ? ' review-warn' : ''}">
    <div class="card-head"><h2>${idx ? `Week ${idx} afgerond` : 'Je week'}</h2><button class="btn btn-ghost btn-small" type="button" data-act="review-close" data-v="${start}">Sluiten</button></div>
    <p>${esc(oordeel(w, st, target ? st.km / target : null))}${w && testZin(w, store.all('act')) ? ' ' + esc(testZin(w, store.all('act'))) : ''}</p>
    <div class="summary">
      ${row('Kilometers', fmtKm(st.km) + (target ? ' / ' + fmtKm(target) + ' km' : ' km'))}
      ${row('Langste loop', fmtKm(st.longest) + (w && w.lang ? ' / ' + fmtKm(w.lang) : '') + ' km')}
      ${es.n ? row('Rustig gebleven', `${es.ok} van ${es.n}`) : ''}
      ${row('Sportschool', st.gymDays + (gymT != null ? ' / ' + gymT : '') + '×')}
      ${bijz ? row('Bijzonderheden', esc(bijz)) : ''}
    </div>
    ${ms.length ? `<p><b>${ms.length > 1 ? 'Nieuwe mijlpalen' : 'Nieuwe mijlpaal'}:</b> ${ms.map((m) => esc(m.title)).join(', ')} 🎉</p>` : ''}
  </section>`;
}
export function dismiss(start) { try { localStorage.setItem(KEY, start); } catch (e) { /* */ } }
