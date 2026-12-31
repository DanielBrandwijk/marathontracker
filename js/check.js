// Hartslagcheck bij rustige lopen, en bijzonderheden per dag (klachten of een notitie). De app vraagt nergens om: alleen als er iets was.
import * as store from './store.js';
import * as plan from './plan.js';
import { todayISO, addDays, daysBetween, fmtDate, esc } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
export function init(ctx) { ui = ctx; }

// ---------- hartslag ----------
/** Zoveel slagen boven je grens telt nog als rustig: een horloge meet niet op de slag nauwkeurig. */
export const MARGE_HR = 3;
export const isEasyRun = (a) => a.category === 'run' && !a.testKm && /rustig|lange|herstel/i.test(a.type || '') && !plan.zwaarGepland(a);
/** 'ok' = onder je grens, 'net' = 0 tot 2 slagen erboven, 'hoog' = te hard, null = niet van toepassing of geen hartslag. */
export function hrStand(a) {
  if (!isEasyRun(a) || !a.avgHr) return null;
  const d = a.avgHr - plan.easyHr();
  return d < 0 ? 'ok' : d < MARGE_HR ? 'net' : 'hoog';
}
export const hrOk = (a) => { const s = hrStand(a); return s == null ? null : s !== 'hoog'; };
export function hrChip(a) {
  const s = hrStand(a);
  if (!s) return '';
  const [teken, uitleg] = { ok: ['✓', 'Rustig gebleven'], net: ['≈', 'Net boven je grens, dat is prima'], hoog: ['↑', 'Te hard voor een rustige loop'] }[s];
  return `<span class="hrchip ${s === 'hoog' ? 'hi' : s}" title="${uitleg}">♥ ${Math.round(a.avgHr)} ${teken}</span>`;
}
export function easyStats(list) {
  const e = list.filter((a) => hrOk(a) != null);
  return { n: e.length, ok: e.filter((a) => hrOk(a)).length };
}
export function easyLineHtml(list) {
  const { n, ok } = easyStats(list);
  if (!n) return '';
  const cls = ok === n ? 'good' : ok / n >= 0.5 ? 'warn' : 'bad';
  return `<p class="easyline e-${cls}">♥ Rustig gebleven: <b>${ok} van ${n}</b> rustige ${n === 1 ? 'loop' : 'lopen'} (grens ${plan.easyHr()} bpm)${ok < n ? '. Houd het tempo lager, ook als het goed voelt.' : ''}</p>`;
}

// ---------- bijzonderheden ----------
export const COMPLAINTS = {
  ziek: 'Verkouden of ziek', moe: 'Erg moe', slaap: 'Slecht geslapen', borst: 'Pijn op de borst', duizelig: 'Duizelig',
  knie: 'Knie', heup: 'Heup', kuit: 'Kuit of achilles', voet: 'Voet', rug: 'Rug', spier: 'Spierpijn'
};
const RED = ['borst', 'duizelig'];
// Zoveel dagen na de melding houdt het advies er nog rekening mee. Eén slechte nacht telt alleen die dag.
const DAGEN = { slaap: 0, moe: 1, ziek: 3, knie: 3, heup: 3, kuit: 3, voet: 3, rug: 3 };
export const checks = () => store.all('check').sort((a, b) => b.date.localeCompare(a.date));
const heeft = (c) => (c.complaints || []).length > 0 || !!c.note;
/** Bijzonderheden in de week die op deze maandag begint. */
export const inWeek = (start) => checks().filter((c) => c.date >= start && c.date <= addDays(start, 6) && heeft(c));
export const klachtTekst = (l) => [...new Set(l.flatMap((c) => (c.complaints || []).map((k) => COMPLAINTS[k]).filter(Boolean)))].join(', ') || (l.length ? 'notitie' : '');

// Rode klachten blijven staan tot je aangeeft dat ernaar gekeken is.
const ROOD_VANAF = '2026-12-20';
const openRood = (today) => checks().filter((c) => c.date >= ROOD_VANAF && c.date <= today && !c.nagekeken && (c.complaints || []).some((k) => RED.includes(k)));
export function nagekeken() {
  store.putMany(openRood(todayISO()).map((c) => ({ ...c, nagekeken: todayISO() })));
}
/** Klachten die nu nog meetellen: [{ c, ks }]. Wat voorbij is telt niet mee. */
const actueel = (today) => checks().filter((c) => c.date <= today && !c.voorbij)
  .map((c) => ({ c, ks: (c.complaints || []).filter((k) => k in DAGEN && daysBetween(c.date, today) <= DAGEN[k]) })).filter((x) => x.ks.length);
/** Het gaat weer goed: deze klachten tellen vanaf nu niet meer mee. */
export function voorbij(today = todayISO()) {
  store.putMany(actueel(today).map(({ c }) => ({ ...c, voorbij: today })));
}
/** Kniepijn doorgegeven vandaag of in de twee dagen ervoor? */
export const knie = (today = todayISO()) => checks().some((c) => c.date <= today && !c.voorbij && daysBetween(c.date, today) <= 2 && (c.complaints || []).includes('knie'));

/** Rood bij borstpijn of duizeligheid, oranje bij een klacht die nog meetelt. Oranje past het advies aan, maar neemt het niet over. */
export function warning(today = todayISO()) {
  const red = openRood(today);
  if (red.length) {
    const ks = [...new Set(red.flatMap((c) => c.complaints.filter((k) => RED.includes(k))))].map((k) => COMPLAINTS[k].toLowerCase());
    return { level: 'bad', title: 'Eerst laten nakijken', klachten: ks, text: `Je gaf op ${fmtDate(red[0].date, { weekday: false })} aan: ${ks.join(' en ')}. Train niet tot een arts ernaar heeft gekeken. Rustig wandelen mag. Heb je nu pijn op de borst, bel dan 112.` };
  }
  const nu = actueel(today);
  if (!nu.length) return null;
  const sleutels = [...new Set(nu.flatMap((x) => x.ks))], ks = sleutels.map((k) => COMPLAINTS[k].toLowerCase());
  return { level: 'warn', title: 'Doe het rustig aan', klachten: ks, ziek: sleutels.includes('ziek'), text: `Je gaf ${nu[0].c.date === today ? 'vandaag' : 'op ' + fmtDate(nu[0].c.date, { weekday: false })} aan: ${ks.join(', ')}. Je advies voor vandaag houdt er rekening mee.` };
}
export function warningHtml() {
  const w = warning();
  return w ? `<section class="card warncard w-${w.level}"><h2>${esc(w.title)}</h2><p>${esc(w.text)}</p>${w.level === 'bad'
    ? '<button class="btn btn-secondary" type="button" data-act="check-nagekeken">Een arts heeft ernaar gekeken</button>'
    : '<button class="btn btn-secondary" type="button" data-act="check-voorbij">Het gaat weer goed</button>'}</section>` : '';
}

/** Bijzonderheden van één dag als tekst (voor de export). */
export function dagTekst(date) {
  const c = store.get('check-' + date);
  return c ? [(c.complaints || []).map((k) => COMPLAINTS[k] || k).join(', '), c.note].filter(Boolean).join(' · ') : '';
}
/** De knop Bijzonderheden, op Overzicht (vandaag) en bij een training (die dag). */
export function dagHtml(date = todayISO()) {
  const c = store.get('check-' + date), vol = c && heeft(c);
  return `<div class="bijz">${vol ? `<p>${(c.complaints || []).map((k) => `<span class="pill">${esc(COMPLAINTS[k] || k)}</span>`).join(' ')}${c.note ? ` <span>${esc(c.note)}</span>` : ''}</p>` : ''}
    <button class="btn btn-secondary" type="button" data-act="check-edit" data-date="${esc(date)}">Bijzonderheden${vol ? ' aanpassen' : ''}</button></div>`;
}

export function openForm(date = todayISO()) {
  const c = store.get('check-' + date) || { date, complaints: [], note: '' }, vol = heeft(c);
  ui.openSheet(`<h2>Bijzonderheden</h2>
    <form id="checkForm" novalidate>
      <label class="field"><span>Datum</span><input type="date" name="date" max="${todayISO()}" value="${esc(c.date)}"></label>
      <fieldset class="field"><legend>Wat was er?</legend><div class="chips">${Object.entries(COMPLAINTS).map(([k, l]) =>
        `<label class="chip"><input type="checkbox" name="k" value="${k}" ${(c.complaints || []).includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
      <label class="field"><span>Notitie</span><textarea name="note" rows="2" placeholder="Bijvoorbeeld: knie zeurt na 15 km, of harde wind">${esc(c.note || '')}</textarea></label>
      <p><button class="linkbtn" type="button" data-act="mig-new">Migraine noteren</button></p>
      <p class="hint">Pijn op de borst of duizelig tijdens het lopen? Stop met trainen en laat het nakijken door een arts.</p>
      <p class="form-error" id="checkErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${vol ? '<button class="btn btn-danger" type="button" id="checkDel">Verwijderen</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#checkForm', sh), mis = (t) => { const p = $('#checkErr', sh); p.textContent = t; p.hidden = false; };
    const klaar = (t) => { ui.closeSheet(); ui.toast(t); ui.rerender(); };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const E = f.elements, d = E.date.value, note = E.note.value.trim();
      const ks = [...f.querySelectorAll('input[name=k]:checked')].map((x) => x.value);
      if (!d || d > todayISO()) return mis('Kies een datum van vandaag of eerder.');
      if (!ks.length && !note) return mis('Kies iets of schrijf een notitie.');
      // Zelfde klachten als eerst? Dan blijft staan dat ernaar gekeken is of dat het voorbij is.
      const oud = store.get('check-' + d) || (d === c.date ? c : {}), zelfde = [...(oud.complaints || [])].sort().join() === [...ks].sort().join();
      const { nagekeken: n, voorbij: v, ...rest } = oud;
      if (d !== c.date && vol) store.remove('check-' + c.date);
      store.put({ ...rest, ...(zelfde && n ? { nagekeken: n } : {}), ...(zelfde && v ? { voorbij: v } : {}), id: 'check-' + d, kind: 'check', date: d, complaints: ks, note });
      return klaar('Opgeslagen');
    });
    const del = $('#checkDel', sh);
    if (del) del.addEventListener('click', () => { if (confirm('Deze bijzonderheden verwijderen?')) { store.remove('check-' + c.date); klaar('Verwijderd'); } });
  });
}

// Overzicht van de laatste 60 dagen (voor het tabblad Lichaam).
export function historyHtml() {
  const from = addDays(todayISO(), -60), list = checks().filter((c) => c.date >= from && heeft(c)), count = {};
  list.forEach((c) => (c.complaints || []).forEach((k) => { count[k] = (count[k] || 0) + 1; }));
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]);
  return `<section class="card"><div class="card-head"><h2>Bijzonderheden</h2><button class="btn btn-secondary btn-small" type="button" data-act="check-edit">Toevoegen</button></div>
    ${list.length ? `<p class="muted">Laatste 60 dagen.</p>${top.length ? `<p>${top.map(([k, n]) => `<span class="pill">${esc(COMPLAINTS[k])} · ${n}×</span>`).join(' ')}</p>` : ''}
      <ul class="checklist">${list.slice(0, 15).map((c) => `<li><button class="linkbtn" type="button" data-act="check-edit" data-date="${esc(c.date)}">${esc(fmtDate(c.date))}</button><span>${esc([(c.complaints || []).map((k) => COMPLAINTS[k]).join(', '), c.note].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul>`
    : '<p class="empty">Niets doorgegeven. Was er iets bijzonders, bijvoorbeeld een pijnlijke knie of een slechte nacht, dan geef je dat door met de knop Bijzonderheden.</p>'}
  </section>`;
}
