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

/**
 * Lopen zonder gekozen schoen horen bij het standaardpaar. Wisselt dat paar, leg ze dan eerst vast,
 * anders raakt het oude paar zijn kilometers kwijt. tot = alleen lopen vóór deze datum (leeg = alles).
 */
export function legVast(oud, tot = '') {
  const list = shoes();
  const vast = store.all('act').filter((a) => !a.shoeId && (!tot || a.date < tot) && (shoeOf(a, list) || {}).id === oud.id);
  if (vast.length) store.putMany(vast.map((a) => ({ ...a, shoeId: oud.id })));
  return vast.length;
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
      const was = defaultShoe();
      if (was && rec.isDefault && !rec.retired && was.id !== rec.id) legVast(was, rec.since);
      else if (was && was.id === rec.id && (!rec.isDefault || rec.retired)) legVast(was);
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

/** Afgedankte paren die je toen nog droeg, blijven te kiezen voor oudere lopen. */
function opties(a) {
  const d = shoeOf({ ...a, shoeId: null });
  return `<option value="">${d ? 'Standaard (' + esc(d.name) + ')' : 'Nog niet gekozen'}</option>
    ${shoes().map((s) => `<option value="${esc(s.id)}" ${a.shoeId === s.id ? 'selected' : ''}>${esc(s.name)}${s.retired ? ' (afgedankt)' : ''}</option>`).join('')}`;
}
// Keuzelijst voor het trainingsformulier.
export function selectHtml(a) {
  return shoes().length ? `<label class="field f-shoe"><span>Schoen</span><select name="shoeId">${opties(a)}</select></label>` : '';
}

/** Op de pagina van een loop: kiezen slaat meteen op. */
export function kiesHtml(a) {
  if (a.category !== 'run') return '';
  return `<section class="card">${shoes().length ? `<label class="field schoenkeuze"><span>Schoen</span><select data-schoen="${esc(a.id)}">${opties(a)}</select></label>`
    : '<h2>Schoen</h2><p class="muted">Voeg je loopschoenen toe, dan kun je hier kiezen.</p><button class="btn btn-secondary" type="button" data-act="shoe-new">Schoen toevoegen</button>'}</section>`;
}
export function kies(actId, shoeId) {
  const a = store.get(actId);
  if (!a || (shoeId && !store.get(shoeId))) return;
  store.put({ ...a, shoeId: shoeId || null });
  const s = shoeOf(store.get(actId));
  ui.toast(s ? `${s.name}: nu ${fmtKm(kmOf(s), 0)} km` : 'Schoen weggehaald');
}

/** Op de pagina Schoenen: per loop een keuzelijst, handig om eerdere lopen na te lopen. */
const STAP = 15;
let aantal = STAP;
export const meer = () => { aantal += STAP; };
export function lopenHtml() {
  if (!shoes().length) return '';
  const lopen = store.all('act').filter((a) => a.category === 'run').sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  if (!lopen.length) return '';
  return `<section class="card"><h2>Schoen per training</h2>
    ${lopen.slice(0, aantal).map((a) => `<label class="field schoenrij"><span>${esc(fmtDate(a.date))} · ${esc(a.type)} · ${fmtKm(a.distanceKm || 0)} km</span><select data-schoen="${esc(a.id)}">${opties(a)}</select></label>`).join('')}
    ${lopen.length > aantal ? '<button class="btn btn-ghost" type="button" data-act="shoe-meer">Toon oudere trainingen</button>' : ''}</section>`;
}
/** Naam voor in de lijst met trainingen; bij één paar zegt dat niets. */
export function naamVan(a, list = shoes()) {
  const s = list.length > 1 && shoeOf(a, list);
  return s ? s.name : '';
}
export const fmtSince = (s) => (s.since ? fmtDate(s.since, { year: true }) : '');
