// Gels en drinken op lange lopen: bijhouden wat je nam en hoe je maag reageerde. Het wedstrijdplan rekent ermee.
import * as store from './store.js';
import { todayISO, addDays, fmtDate, fmtKm, parseNum, esc } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null;
export function init(ctx) { ui = ctx; }

export const START = '2027-01-18'; // vanaf hier oefenen op de lange duurloop
export const MAAG = { goed: 'Goed', gevoelig: 'Gevoelig', slecht: 'Slecht' };
const MAAG_CODE = { goed: 'good', gevoelig: 'warn', slecht: 'bad' };
const DEFAULT_G = 25;
const isLong = (a) => a.category === 'run' && a.distanceKm >= 15;

export const carbsPerHour = (a) => (a.fuel && a.durationSec ? (a.fuel.gels * a.fuel.gelG) / (a.durationSec / 3600) : null);

// Samenvatting van het oefenen in de laatste 100 dagen.
export function practice(today = todayISO()) {
  const list = store.all('act').filter((a) => a.fuel && a.category === 'run' && a.date <= today && a.date >= addDays(today, -100)).sort((a, b) => b.date.localeCompare(a.date));
  const good = list.filter((a) => a.fuel.maag === 'goed' && a.fuel.gels > 0);
  const best = good.length ? Math.max(...good.map(carbsPerHour)) : null;
  const withG = list.find((a) => a.fuel.gelG);
  const gelG = withG ? withG.fuel.gelG : DEFAULT_G;
  // Streef: wat je goed verdroeg plus een klein stapje, tussen 45 en 60 gram per uur.
  const target = best == null ? 45 : Math.round(Math.min(60, Math.max(45, best + 5)));
  return { list, best, gelG, target };
}

// Op welke minuten neem je een gel? Eerste na 40 minuten, daarna om de 25 tot 45 minuten, de laatste minstens 20 minuten voor de finish.
export function gelTimes(totalSec, { gelG = DEFAULT_G, target = 45 } = {}) {
  const step = Math.min(45, Math.max(25, Math.round((gelG / target) * 60)));
  const out = [];
  for (let m = 40; m <= totalSec / 60 - 20; m += step) out.push(m);
  return { times: out, step, perHour: (out.length * gelG) / (totalSec / 3600) };
}

// Tekst voor de coach op de avond voor de lange duurloop.
export function longRunTip(km, today = todayISO()) {
  if (addDays(today, 1) < START || km < 20) return '';
  const p = practice(today);
  const g = gelTimes(km * 375, p);
  return `Neem ${g.times.length} gels mee: de eerste na 40 minuten, daarna elke ${g.step} minuten met een paar slokken water.`;
}

// Na een lange loop: vraag hoe het ging.
export function reminderHtml(today = todayISO()) {
  const a = store.all('act').filter((x) => isLong(x) && x.distanceKm >= 18 && x.date >= START && x.date >= addDays(today, -2) && x.date <= today && !x.fuel).sort((x, y) => y.date.localeCompare(x.date))[0];
  if (!a) return '';
  return `<section class="card"><h2>Gels en drinken</h2><p>Wat nam je op je loop van ${fmtKm(a.distanceKm, 0)} km, en hoe reageerde je maag? Je wedstrijdplan rekent ermee.</p>
    <button class="btn btn-secondary" data-act="fuel-edit" data-id="${esc(a.id)}">Invullen</button></section>`;
}

const line = (a) => `${a.fuel.gels} gel${a.fuel.gels === 1 ? '' : 's'} · ${a.fuel.ml ? a.fuel.ml + ' ml · ' : ''}${Math.round(carbsPerHour(a) || 0)} g koolhydraten per uur`;

export function detailHtml(a) {
  if (!isLong(a) && !a.fuel) return '';
  if (!a.fuel) return `<section class="card"><div class="card-head"><h2>Gels en drinken</h2><button class="btn btn-secondary btn-small" data-act="fuel-edit" data-id="${esc(a.id)}">Invullen</button></div><p class="muted">Nog niets ingevuld voor deze loop.</p></section>`;
  return `<section class="card"><div class="card-head"><h2>Gels en drinken</h2><button class="btn btn-secondary btn-small" data-act="fuel-edit" data-id="${esc(a.id)}">Aanpassen</button></div>
    <p>${esc(line(a))}</p><p>Maag: <span class="badge b-${MAAG_CODE[a.fuel.maag] || 'now'}">${esc(MAAG[a.fuel.maag] || 'niet ingevuld')}</span>${a.fuel.note ? ` · <i>${esc(a.fuel.note)}</i>` : ''}</p></section>`;
}

export function historyHtml() {
  const p = practice();
  const head = `<h2>Geoefend met gels en drinken</h2>`;
  if (!p.list.length) return `<section class="card">${head}<p class="muted">Nog niets geoefend. Vanaf ${esc(fmtDate(START, { weekday: false }))} vraagt de app er na elke lange loop naar. Eerder beginnen mag: open een lange loop en kies Invullen bij Gels en drinken.</p></section>`;
  return `<section class="card">${head}
    <p>${p.best != null ? `Het meeste dat goed viel: <b>${Math.round(p.best)} g per uur</b>. Voor een marathon is 30 tot 60 g per uur gebruikelijk.` : 'Nog geen loop waarbij gels goed vielen. Probeer een ander merk, of een kleinere hoeveelheid met meer water.'}</p>
    <ul class="checklist">${p.list.slice(0, 8).map((a) => `<li><span>${esc(fmtDate(a.date, { weekday: false }))} · ${fmtKm(a.distanceKm, 0)} km</span><span>${esc(line(a))} · ${esc((MAAG[a.fuel.maag] || '–').toLowerCase())}${a.fuel.note ? ` · <i>${esc(a.fuel.note)}</i>` : ''}</span></li>`).join('')}</ul></section>`;
}

export function openForm(id) {
  const a = store.get(id);
  if (!a) return;
  const f0 = a.fuel || { gels: '', gelG: practice().gelG, ml: '', maag: 'goed', note: '' };
  ui.openSheet(`<h2>Gels en drinken</h2><p class="muted">${esc(fmtDate(a.date))} · ${fmtKm(a.distanceKm, 1)} km</p>
    <form id="fuelForm" novalidate>
      <div class="grid2">
        <label class="field"><span>Aantal gels</span><input name="gels" inputmode="decimal" autocomplete="off" value="${esc(String(f0.gels).replace('.', ','))}" placeholder="0"></label>
        <label class="field"><span>Gram per gel</span><input name="gelG" inputmode="numeric" autocomplete="off" value="${esc(f0.gelG)}"></label>
      </div>
      <p class="hint">Gram koolhydraten staat op de verpakking, meestal 20 tot 40.</p>
      <label class="field"><span>Gedronken (ml, ongeveer)</span><input name="ml" inputmode="numeric" autocomplete="off" value="${esc(f0.ml || '')}" placeholder="bijv. 500"></label>
      <fieldset class="field"><legend>Hoe reageerde je maag?</legend><div class="seg">${Object.entries(MAAG).map(([k, l]) => `<label><input type="radio" name="maag" value="${k}" ${f0.maag === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
      <label class="field"><span>Notitie</span><input type="text" name="note" value="${esc(f0.note || '')}" placeholder="Bijvoorbeeld: merk, smaak, te zoet na 25 km"></label>
      <p class="form-error" id="fuelErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${a.fuel ? '<button class="btn btn-danger" type="button" id="fuelDel">Verwijderen</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#fuelForm', sh), E = f.elements;
    const done = (fuel, msg) => { store.put({ ...store.get(id), fuel }); ui.closeSheet(); ui.toast(msg); ui.rerender(); };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const gels = parseNum(E.gels.value) || 0, gelG = parseNum(E.gelG.value), ml = parseNum(E.ml.value) || 0;
      const err = (m) => { const p = $('#fuelErr', sh); p.textContent = m; p.hidden = false; };
      if (gels < 0 || gels > 20) return err('Controleer het aantal gels.');
      if (!(gelG >= 5 && gelG <= 100)) return err('Vul het aantal gram per gel in, bijvoorbeeld 25.');
      if (ml < 0 || ml > 6000) return err('Vul het drinken in milliliter in, bijvoorbeeld 500.');
      done({ gels, gelG, ml: Math.round(ml), maag: E.maag.value || 'goed', note: E.note.value.trim() }, 'Opgeslagen');
    });
    const del = $('#fuelDel', sh); if (del) del.addEventListener('click', () => done(null, 'Verwijderd'));
  });
}
