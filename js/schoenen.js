// Schoenen bijhouden: kilometers per paar, met een seintje rond 600 en 800 km.
import * as store from './store.js';
import { todayISO, fmtKm, fmtDate, parseNum, esc } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
export function init(ctx) { ui = ctx; }
export const WARN_KM = 600, MAX_KM = 800;

export const shoes = () => store.all('shoe').sort((a, b) => (a.retired ? 1 : 0) - (b.retired ? 1 : 0) || (b.since || '').localeCompare(a.since || ''));
export const defaultShoe = () => shoes().find((s) => s.isDefault && !s.retired) || null;

// Welke schoen hoort bij een loop: de gekozen schoen, of anders de standaardschoen (vanaf de datum dat je hem gebruikt).
export function shoeOf(a, list = shoes()) {
  if (a.category !== 'run') return null;
  if (a.shoeId) return list.find((s) => s.id === a.shoeId) || null;
  const d = list.find((s) => s.isDefault && !s.retired);
  return d && a.date >= (d.since || '0000') ? d : null;
}
export function kmOf(shoe) {
  const list = shoes();
  return (Number(shoe.startKm) || 0) + store.all('act').filter((a) => { const x = shoeOf(a, list); return x && x.id === shoe.id; })
    .reduce((s, a) => s + (a.distanceKm || 0), 0);
}

/** Moet je iets met dit paar? Heb je al een nieuwer paar klaarstaan, dan is dat genoeg. */
function advies(s, list, km = kmOf(s)) {
  if (s.retired || km < WARN_KM) return null;
  const vers = list.some((x) => x.id !== s.id && !x.retired && kmOf(x) < WARN_KM);
  if (km >= MAX_KM) return { code: 'bad', t: vers ? 'De demping is na ±800 km meestal op. Loop je er niet meer op, zet dit paar dan op afgedankt.' : 'Tijd voor een nieuw paar: de demping is na ±800 km meestal op.' };
  return vers ? null : { code: 'warn', t: 'Begin met inlopen van een nieuw paar, dan is dat klaar voor de wedstrijd.' };
}
/** Korte melding op Trainingen, alleen als er een nieuw paar nodig is. */
export function meldingHtml() {
  const list = shoes(), s = list.find((x) => advies(x, list) && !list.some((y) => y.id !== x.id && !y.retired && kmOf(y) < WARN_KM));
  return s ? `<p class="hint">${esc(s.name)}: ${fmtKm(kmOf(s), 0)} km. ${esc(advies(s, list).t)} <a class="link" href="#/schoenen">Schoenen</a></p>` : '';
}

export function cardHtml() {
  const list = shoes();
  const rows = list.map((s) => {
    const km = kmOf(s);
    const code = km >= MAX_KM ? 'bad' : km >= WARN_KM ? 'warn' : 'good', a = advies(s, list, km);
    return `<button class="shoe" type="button" data-act="shoe-edit" data-id="${esc(s.id)}">
      <div class="meter-top"><span><b>${esc(s.name)}</b>${s.isDefault && !s.retired ? ' <span class="muted">· standaard</span>' : ''}${s.retired ? ' <span class="muted">· afgedankt</span>' : ''}</span><span class="meter-val"><strong>${fmtKm(km, 0)}</strong> km</span></div>
      <div class="track"><div class="fill fill-${code}" style="width:${Math.min(100, (km / MAX_KM) * 100)}%"></div></div>
      ${a ? `<div class="small" style="color:var(--${a.code})">${a.t}</div>` : ''}
    </button>`;
  }).join('');
  return `<section class="card"><div class="card-head"><h2>Je schoenen</h2><button class="btn btn-secondary btn-small" type="button" data-act="shoe-new">Toevoegen</button></div>
    ${rows || '<p class="empty">Voeg je loopschoenen toe. Lopen tellen dan vanzelf mee bij je standaardpaar.</p>'}</section>`;
}

export function openForm(id) {
  const s = id ? store.get(id) : null;
  ui.openSheet(`<h2>${s ? 'Schoen aanpassen' : 'Schoen toevoegen'}</h2>
    <form id="shoeForm" novalidate>
      <label class="field"><span>Naam</span><input type="text" name="name" value="${esc(s ? s.name : '')}" placeholder="bijv. Asics Novablast 4"></label>
      <div class="grid2">
        <label class="field"><span>In gebruik sinds</span><input type="date" name="since" value="${esc(s ? s.since || '' : todayISO())}"></label>
        <label class="field"><span>Al gelopen (km)</span><input name="startKm" inputmode="decimal" value="${s ? String(s.startKm || 0).replace('.', ',') : '0'}"></label>
      </div>
      <label class="check"><input type="checkbox" name="isDefault" ${!s || s.isDefault ? 'checked' : ''}> <span>Standaardschoen: lopen zonder gekozen schoen tellen hiervoor</span></label>
      ${s ? `<label class="check"><input type="checkbox" name="retired" ${s.retired ? 'checked' : ''}> <span>Afgedankt</span></label>` : ''}
      <p class="form-error" id="shoeErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${s ? '<button class="btn btn-danger" type="button" id="shoeDel">Verwijderen</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#shoeForm', sh), E = f.elements;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = E.name.value.trim();
      if (!name) { const p = $('#shoeErr', sh); p.textContent = 'Geef de schoen een naam.'; p.hidden = false; return; }
      const rec = { id: s ? s.id : 'shoe-' + Date.now().toString(36), kind: 'shoe', name, since: E.since.value || '', startKm: Math.max(0, parseNum(E.startKm.value) || 0),
        isDefault: E.isDefault.checked, retired: E.retired ? E.retired.checked : false };
      if (rec.isDefault) shoes().filter((x) => x.isDefault && x.id !== rec.id).forEach((x) => store.put({ ...x, isDefault: false }));
      store.put(rec);
      ui.closeSheet(); ui.toast('Schoen opgeslagen'); ui.rerender();
    });
    const del = $('#shoeDel', sh);
    if (del) del.addEventListener('click', () => {
      if (!confirm('Deze schoen verwijderen? Je lopen blijven bewaard.')) return;
      store.remove(s.id); ui.closeSheet(); ui.toast('Schoen verwijderd'); ui.rerender();
    });
  });
}

// Keuzelijst voor het trainingsformulier.
export function selectHtml(a) {
  const list = shoes().filter((s) => !s.retired || s.id === a.shoeId);
  if (!list.length) return '';
  const d = defaultShoe();
  return `<label class="field f-shoe"><span>Schoen</span><select name="shoeId">
    <option value="">${d ? 'Standaard (' + esc(d.name) + ')' : 'Geen'}</option>
    ${list.map((s) => `<option value="${esc(s.id)}" ${a.shoeId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`;
}
export const fmtSince = (s) => (s.since ? fmtDate(s.since, { year: true }) : '');
