// Hartslagcheck bij rustige lopen, en dagelijks bijhouden hoe je je voelt (klachten, fitheid).
import * as store from './store.js';
import * as plan from './plan.js';
import { todayISO, addDays, daysBetween, fmtDate, esc } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
export function init(ctx) { ui = ctx; }

// ---------- hartslag ----------
export const EASY_HR = 145;
export const isEasyRun = (a) => a.category === 'run' && /rustig|lange|herstel/i.test(a.type || '') && !plan.zwaarGepland(a);
// true = rustig gebleven, false = te hard, null = niet van toepassing / geen hartslag
export function hrOk(a) {
  if (!isEasyRun(a) || !a.avgHr) return null;
  return a.avgHr < EASY_HR;
}
export function hrChip(a) {
  const ok = hrOk(a);
  if (ok == null) return '';
  return `<span class="hrchip ${ok ? 'ok' : 'hi'}" title="${ok ? 'Rustig gebleven' : 'Te hard voor een rustige loop'}">♥ ${Math.round(a.avgHr)} ${ok ? '✓' : '↑'}</span>`;
}
export function easyStats(list) {
  const e = list.filter((a) => hrOk(a) != null);
  return { n: e.length, ok: e.filter((a) => hrOk(a)).length };
}
export function easyLineHtml(list) {
  const { n, ok } = easyStats(list);
  if (!n) return '';
  const cls = ok === n ? 'good' : ok / n >= 0.5 ? 'warn' : 'bad';
  return `<p class="easyline e-${cls}">♥ Rustig gebleven: <b>${ok} van ${n}</b> rustige ${n === 1 ? 'loop' : 'lopen'} onder ${EASY_HR} bpm${ok < n ? ' – houd het tempo lager, ook als het goed voelt' : ''}</p>`;
}

// ---------- klachten en gevoel ----------
export const FEEL = ['', 'Slecht', 'Matig', 'Oké', 'Goed', 'Top'];
export const COMPLAINTS = {
  ziek: 'Verkouden of ziek', moe: 'Erg moe', slaap: 'Slecht geslapen', borst: 'Pijn op de borst', duizelig: 'Duizelig',
  knie: 'Knie', heup: 'Heup', kuit: 'Kuit of achilles', voet: 'Voet', rug: 'Rug', spier: 'Spierpijn'
};
const RED = ['borst', 'duizelig'];
const AMBER = ['ziek', 'moe', 'slaap', 'knie', 'heup', 'kuit', 'voet', 'rug'];
export const checks = () => store.all('check').sort((a, b) => b.date.localeCompare(a.date));

// Rode klachten blijven staan tot je aangeeft dat ernaar gekeken is.
const ROOD_VANAF = '2026-12-20';
const openRood = (today) => checks().filter((c) => c.date >= ROOD_VANAF && c.date <= today && !c.nagekeken && (c.complaints || []).some((k) => RED.includes(k)));
export function nagekeken() {
  store.putMany(openRood(todayISO()).map((c) => ({ ...c, nagekeken: todayISO() })));
}
/** Kniepijn doorgegeven vandaag of in de twee dagen ervoor? */
export const knie = (today = todayISO()) => checks().some((c) => c.date <= today && daysBetween(c.date, today) <= 2 && (c.complaints || []).includes('knie'));

// Waarschuwing: rood bij borstpijn of duizeligheid, oranje bij ziek/moe/pijn in de laatste 3 dagen.
export function warning(today = todayISO()) {
  const recent = checks().filter((c) => c.date <= today && daysBetween(c.date, today) <= 7);
  const red = openRood(today);
  if (red.length) {
    const ks = [...new Set(red.flatMap((c) => c.complaints.filter((k) => RED.includes(k))))].map((k) => COMPLAINTS[k].toLowerCase());
    return { level: 'bad', title: 'Eerst laten nakijken', text: `Je gaf op ${fmtDate(red[0].date, { weekday: false })} aan: ${ks.join(' en ')}. Train niet tot een arts ernaar heeft gekeken. Rustig wandelen mag. Heb je nu pijn op de borst, bel dan 112.` };
  }
  const mig = store.all('migraine').filter((m) => m.date <= today && (daysBetween(m.date, today) <= 1 || (m.duur === 'bezig' && daysBetween(m.date, today) <= 7))).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (mig) {
    const dagen = daysBetween(mig.date, today), bezig = mig.duur === 'bezig';
    const text = bezig && dagen >= 3 ? 'Je aanval duurt al drie dagen of langer. Bel je huisarts, en train niet. Is hij voorbij, werk hem dan bij.'
      : bezig || !dagen ? 'Train vandaag niet. Rust, drink genoeg en haal de training niet in.'
        : 'Je had gisteren een aanval. Voel je je weer goed, loop dan alleen kort en rustig.';
    return { level: 'warn', title: bezig || !dagen ? 'Migraine: neem rust' : 'Rustig aan na je migraine', text, mig: mig.id };
  }
  const near = recent.filter((c) => daysBetween(c.date, today) <= 3);
  const amb = near.filter((c) => (c.complaints || []).some((k) => AMBER.includes(k)) || (c.feel && c.feel <= 2));
  if (amb.length) {
    const ks = [...new Set(amb.flatMap((c) => (c.complaints || []).filter((k) => AMBER.includes(k))))].map((k) => COMPLAINTS[k].toLowerCase());
    return { level: 'warn', title: 'Doe het rustig aan', text: `${ks.length ? 'Je gaf de afgelopen dagen aan: ' + ks.join(', ') + '. ' : 'Je voelde je de afgelopen dagen niet goed. '}Sla harde trainingen over of maak ze korter. Liever één training minder dan een week uit.` };
  }
  return null;
}
export function warningHtml() {
  const w = warning();
  return w ? `<section class="card warncard w-${w.level}"><h2>${esc(w.title)}</h2><p>${esc(w.text)}</p>${w.level === 'bad' ? '<button class="btn btn-secondary" type="button" data-act="check-nagekeken">Een arts heeft ernaar gekeken</button>' : w.mig ? `<button class="btn btn-secondary" type="button" data-act="mig-edit" data-id="${esc(w.mig)}">Aanval bijwerken</button>` : ''}</section>` : '';
}

export function feelInlineHtml() {
  const today = todayISO();
  const c = store.get('check-' + today);
  if (c) {
    const ks = (c.complaints || []).map((k) => COMPLAINTS[k]).join(', ');
    return `<p class="feelnote">Je voelt je <b>${esc(FEEL[c.feel] || '–').toLowerCase()}</b>${ks ? ` · ${esc(ks)}` : ' · geen klachten'} · <button class="linkbtn" type="button" data-act="check-edit">aanpassen</button> · <button class="linkbtn" type="button" data-act="mig-new">Migraine noteren</button></p>`;
  }
  return `<div class="feelask"><span class="muted">Hoe voel je je?</span><div class="feelrow">${[1, 2, 3, 4, 5].map((n) => `<button class="feelbtn" data-act="check-feel" data-v="${n}" aria-label="${FEEL[n]}"><b>${n}</b><small>${FEEL[n]}</small></button>`).join('')}</div>
    <button class="linkbtn" type="button" data-act="check-edit">Klachten doorgeven</button> · <button class="linkbtn" type="button" data-act="mig-new">Migraine noteren</button></div>`;
}

export function homeCardHtml() {
  const today = todayISO();
  const c = store.get('check-' + today);
  if (c) {
    const ks = (c.complaints || []).map((k) => COMPLAINTS[k]).join(', ');
    return `<section class="card checkcard"><div class="card-head"><h2>Vandaag</h2><button class="btn btn-secondary btn-small" data-act="check-edit">Aanpassen</button></div>
      <p>Je voelt je <b>${esc(FEEL[c.feel] || '–').toLowerCase()}</b>${ks ? ` · ${esc(ks)}` : ' · geen klachten'}.</p></section>`;
  }
  return `<section class="card checkcard"><h2>Hoe voel je je vandaag?</h2>
    <div class="feelrow">${[1, 2, 3, 4, 5].map((n) => `<button class="feelbtn" data-act="check-feel" data-v="${n}"><b>${n}</b><small>${FEEL[n]}</small></button>`).join('')}</div>
    <button class="btn btn-ghost btn-small" data-act="check-edit">Klachten doorgeven</button></section>`;
}

export function quickFeel(v) {
  const today = todayISO();
  const c = store.get('check-' + today) || { id: 'check-' + today, kind: 'check', date: today, complaints: [], note: '' };
  store.put({ ...c, feel: v });
  if (v <= 2) openForm(); else ui.rerender();
}

export function openForm(date = todayISO()) {
  const c = store.get('check-' + date) || { date, feel: null, complaints: [], note: '' };
  ui.openSheet(`<h2>Hoe voel je je?</h2>
    <form id="checkForm" novalidate>
      <label class="field"><span>Datum</span><input type="date" name="date" value="${esc(c.date)}"></label>
      <fieldset class="field"><legend>Gevoel</legend><div class="feel">${[1, 2, 3, 4, 5].map((n) =>
        `<label><input type="radio" name="feel" value="${n}" ${c.feel == n ? 'checked' : ''}><span><b>${n}</b><small>${FEEL[n]}</small></span></label>`).join('')}</div></fieldset>
      <fieldset class="field"><legend>Klachten</legend><div class="chips">${Object.entries(COMPLAINTS).map(([k, l]) =>
        `<label class="chip"><input type="checkbox" name="k" value="${k}" ${(c.complaints || []).includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
      <label class="field"><span>Notitie</span><textarea name="note" rows="2" placeholder="Bijvoorbeeld: knie zeurt na 15 km">${esc(c.note || '')}</textarea></label>
      <p class="hint">Pijn op de borst of duizelig tijdens het lopen? Stop met trainen en laat het nakijken door een arts.</p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#checkForm', sh);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const E = f.elements;
      const d = E.date.value || todayISO();
      const fv = f.querySelector('input[name=feel]:checked');
      const ks = [...f.querySelectorAll('input[name=k]:checked')].map((x) => x.value);
      if (d !== c.date && store.get('check-' + c.date)) store.remove('check-' + c.date);
      store.put({ id: 'check-' + d, kind: 'check', date: d, feel: fv ? Number(fv.value) : null, complaints: ks, note: E.note.value.trim() });
      ui.closeSheet(); ui.toast('Opgeslagen'); ui.rerender();
    });
  });
}

// Overzicht van de laatste 30 dagen (voor het tabblad Lichaam).
export function historyHtml() {
  const today = todayISO(), from = addDays(today, -30);
  const list = checks().filter((c) => c.date >= from);
  const count = {};
  list.forEach((c) => (c.complaints || []).forEach((k) => { count[k] = (count[k] || 0) + 1; }));
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]);
  const avg = list.filter((c) => c.feel).reduce((s, c, _, arr) => s + c.feel / arr.length, 0);
  return `<section class="card"><div class="card-head"><h2>Hoe je je voelde</h2><button class="btn btn-secondary btn-small" data-act="check-edit">Invullen</button></div>
    ${list.length ? `<p class="muted">Laatste 30 dagen: ${list.length} keer ingevuld${avg ? `, gemiddeld gevoel ${avg.toFixed(1).replace('.', ',')} van 5` : ''}.</p>
      ${top.length ? `<p>${top.map(([k, n]) => `<span class="pill">${esc(COMPLAINTS[k])} · ${n}×</span>`).join(' ')}</p>` : '<p>Geen klachten. Mooi zo!</p>'}
      <ul class="checklist">${list.slice(0, 10).map((c) => `<li><span>${esc(fmtDate(c.date))}</span><span>${c.feel ? esc(FEEL[c.feel]) : '–'}${(c.complaints || []).length ? ' · ' + esc(c.complaints.map((k) => COMPLAINTS[k]).join(', ')) : ''}${c.note ? ` · <i>${esc(c.note)}</i>` : ''}</span></li>`).join('')}</ul>`
    : '<p class="empty">Vul af en toe in hoe je je voelt. Dan zie je hier patronen, bijvoorbeeld of je knie opspeelt na lange lopen.</p>'}
  </section>`;
}
