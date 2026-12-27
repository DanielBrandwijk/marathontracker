// Na Marathon Rotterdam: een vast fitnessritme in plaats van het marathonschema.
import * as store from './store.js';
import * as plan from './plan.js';
import { addDays, mondayOf, esc, fmtKm, parseNum } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
export function init(ctx) { ui = ctx; }

export const KINDS = {
  rust: 'Rust', kracht: 'Kracht', krachtB: 'Kracht – benen', crosstrainer: 'Crosstrainer', rustig: 'Rustig lopen',
  kwaliteit: 'Lopen – kwaliteit', lang: 'Lange loop', vrij: 'Vrij (wandelen, fietsen)'
};
const DAGEN = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'];
const DEFAULT = {
  id: 'fitness', kind: 'fitness', kmWeek: 25, gymWeek: 3, focus: 'Fit blijven, sterker worden en gezond gewicht houden.',
  days: [
    { k: 'kracht', t: '20\' crosstrainer + bovenlichaam' }, { k: 'rust', t: '' }, { k: 'kwaliteit', t: 'Bijvoorbeeld 5×1 km of 20\' tempo' },
    { k: 'krachtB', t: 'Lunges, step-ups, kuitheffen, core' }, { k: 'rustig', t: '6–8 km rustig' }, { k: 'vrij', t: '' }, { k: 'lang', t: '10–14 km rustig' }
  ]
};
export const settings = () => store.get('fitness') || DEFAULT;
export const active = (today) => today > plan.ROTTERDAM.date;
const RUN = ['rustig', 'kwaliteit', 'lang'], GYM = ['kracht', 'krachtB', 'crosstrainer'];

export function dayRows(start, weekActs = []) {
  const f = settings();
  return f.days.map((d, i) => {
    const date = addDays(start, i);
    const done = RUN.includes(d.k) ? weekActs.some((a) => a.date === date && a.category === 'run')
      : GYM.includes(d.k) ? weekActs.some((a) => a.date === date && a.category === 'gym') : false;
    return { d: DAGEN[i], date, done, t: KINDS[d.k] + (d.t ? ': ' + d.t : ''), hr: RUN.includes(d.k) && d.k !== 'kwaliteit' ? `Rustig: onder ${plan.easyHr()} bpm` : '' };
  });
}
export const todayRow = (today) => dayRows(mondayOf(today)).find((r) => r.date === today);

export function summaryHtml() {
  const f = settings();
  return `<ul class="days">${f.days.map((d, i) => `<li><span class="d">${DAGEN[i]}</span><span>${esc(KINDS[d.k])}${d.t ? `<small>${esc(d.t)}</small>` : ''}</span></li>`).join('')}</ul>
    <p class="muted">Doel per week: ${fmtKm(f.kmWeek, 0)} km lopen en ${f.gymWeek}× sportschool.</p>`;
}

export function openForm() {
  const f = settings();
  ui.openSheet(`<h2>Fitnessritme na Rotterdam</h2>
    <p class="muted">Vanaf maandag 12 april 2027 vervangt dit ritme het marathonschema.</p>
    <form id="fitForm" novalidate>
      ${f.days.map((d, i) => `<div class="fitday"><label class="field"><span>${DAGEN[i]}</span><select name="k${i}">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${d.k === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Toelichting</span><input type="text" name="t${i}" value="${esc(d.t || '')}"></label></div>`).join('')}
      <div class="grid2">
        <label class="field"><span>Kilometers per week</span><input name="kmWeek" inputmode="decimal" value="${f.kmWeek}"></label>
        <label class="field"><span>Sportschool per week</span><input name="gymWeek" inputmode="numeric" value="${f.gymWeek}"></label>
      </div>
      <label class="field"><span>Waar werk je aan?</span><input type="text" name="focus" value="${esc(f.focus || '')}"></label>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button><button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const form = $('#fitForm', sh), E = form.elements;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      store.put({ id: 'fitness', kind: 'fitness', days: DAGEN.map((_, i) => ({ k: E['k' + i].value, t: E['t' + i].value.trim() })),
        kmWeek: Math.max(0, parseNum(E.kmWeek.value) || 0), gymWeek: Math.max(0, Math.round(parseNum(E.gymWeek.value) || 0)), focus: E.focus.value.trim() });
      ui.closeSheet(); ui.toast('Fitnessritme opgeslagen'); ui.rerender();
    });
  });
}
