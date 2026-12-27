// Migraine: noteren wanneer je het had en hoe zwaar.
import * as store from './store.js';
import { todayISO, addDays, fmtDate, esc, uid, MAANDEN } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
export function init(ctx) { ui = ctx; }

const ERNST = { 1: 'Licht', 2: 'Matig', 3: 'Zwaar' };
const CODE = { 1: 'good', 2: 'warn', 3: 'bad' };
const lijst = () => store.all('migraine').sort((a, b) => b.date.localeCompare(a.date));

export function render(view) {
  const l = lijst(), maanden = new Map();
  for (const a of l) { const k = a.date.slice(0, 7); if (!maanden.has(k)) maanden.set(k, []); maanden.get(k).push(a); }
  view.innerHTML = `<a class="link back" href="#/lichaam">← Lichaam</a><h1>Migraine</h1>
    <p><button class="btn btn-primary btn-big" type="button" data-act="mig-new">Migraine noteren</button></p>
    ${l.length ? [...maanden].map(([k, rij]) => `<section class="card"><div class="group-head"><h2>${MAANDEN[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}</h2><span class="muted">${rij.length}×</span></div>
      <ul class="krlijst">${rij.map((a) => `<li><button type="button" class="migrij" data-act="mig-edit" data-id="${esc(a.id)}"><b>${esc(fmtDate(a.date))}</b><span class="pill pill-${CODE[a.ernst] || 'warn'}">${ERNST[a.ernst] || '–'}</span></button></li>`).join('')}</ul></section>`).join('')
    : '<section class="card"><p class="empty">Nog niets genoteerd.</p></section>'}`;
}
/** Kaart op het tabblad Lichaam. */
export function linkHtml() {
  const l = lijst(), van = addDays(todayISO(), -29), n = l.filter((a) => a.date >= van).length;
  return `<a class="card cardlink" href="#/migraine"><h2>Migraine</h2><p class="muted">${l.length ? `${n}× in de laatste 30 dagen` : 'Noteer wanneer je het had'} →</p></a>`;
}

export function openForm(id, datum) {
  const src = id ? store.get(id) : null;
  const a = src || { date: datum || todayISO(), ernst: 2 };
  ui.openSheet(`<h2>${src ? 'Migraine aanpassen' : 'Migraine noteren'}</h2><form id="migForm" novalidate>
      <label class="field"><span>Datum</span><input type="date" name="date" max="${todayISO()}" value="${esc(a.date)}"></label>
      <fieldset class="field"><legend>Hoe zwaar?</legend><div class="seg">${Object.entries(ERNST).map(([k, t]) => `<label><input type="radio" name="ernst" value="${k}" ${String(a.ernst) === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>
      <p class="form-error" id="migErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${src ? '<button class="btn btn-danger" type="button" id="migDel">Verwijderen</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div></form>`, (sh) => {
    const f = $('#migForm', sh), E = f.elements;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const date = E.date.value;
      if (!date || date > todayISO()) { const p = $('#migErr', sh); p.textContent = 'Kies een datum van vandaag of eerder.'; p.hidden = false; return; }
      store.put({ ...(src || {}), id: src ? src.id : 'migraine-' + uid(), kind: 'migraine', date, ernst: Number(E.ernst.value) || 2 });
      ui.closeSheet(); ui.toast('Opgeslagen'); ui.rerender();
    });
    const del = $('#migDel', sh);
    if (del) del.addEventListener('click', () => { if (confirm('Deze notitie verwijderen?')) { store.remove(src.id); ui.closeSheet(); ui.toast('Verwijderd'); ui.rerender(); } });
  });
}
