// Doeltijd: na de halve-marathontest doet de app een voorstel. Het marathontempo volgt overal.
import * as store from './store.js';
import * as plan from './plan.js';
import { riegel } from './prognose.js';
import { halveTijd, isTest } from './test.js';
import { todayISO, addDays, fmtDur, fmtPace } from './util.js';

const goal = () => (store.get('settings') || {}).goalSec || 4 * 3600;
const up5 = (sec) => Math.ceil(sec / 300) * 300;
const VANAF = '2027-01-01';

/** Zet een nieuwe doeltijd: instellingen, de komende weken en het wedstrijdplan gaan mee. */
export function zet(sec) {
  const s = store.get('settings') || { id: 'settings', kind: 'settings' }, today = todayISO();
  const recs = [{ ...s, goalSec: sec, doelen: (s.doelen || []).some((x) => x.tot === today) ? s.doelen : [...(s.doelen || []), { tot: today, sec: goal() }] }];
  for (const w of plan.weeks()) {
    if (plan.weekEnd(w) < today) continue;
    const n = { ...w, woT: plan.metTempo(w.woT, sec), langT: plan.metTempo(w.langT, sec) };
    if (n.woT !== w.woT || n.langT !== w.langT) recs.push(n);
  }
  const race = store.get('race-' + plan.MARATHON.date);
  if (race && (race.a || race.b)) recs.push({ ...race, a: null, b: null });
  store.putMany(recs);
}

// Zelfde regel als in het schema: onder 1:55 is sub-4 realistisch, daarboven 4:10 of langzamer.
export function voorstel(hm, nu = goal()) {
  const t = riegel(hm, 21.1);
  if (t <= nu && nu <= 4 * 3600) return nu;
  return t <= 4 * 3600 ? 4 * 3600 : Math.max(4 * 3600 + 600, up5(t));
}

function open(today) {
  if (today < VANAF || today > addDays(plan.MARATHON.date, -8)) return null;
  const all = store.all('act');
  const a = all.filter((x) => x.category === 'run' && x.date >= VANAF && x.date <= today && x.date >= addDays(today, -28) && halveTijd(x) && isTest(x, all))
    .sort((x, y) => y.date.localeCompare(x.date))[0];
  return a && !store.get('doelkeuze-' + a.id) ? a : null;
}

export function cardHtml(today = todayISO()) {
  const a = open(today);
  if (!a) return '';
  const hm = halveTijd(a), nu = goal(), v = voorstel(hm, nu);
  const kort = (s) => fmtDur(s).replace(/:00$/, '');
  const knop = (s, l, c) => `<button class="btn btn-${c}" type="button" data-act="doel-kies" data-v="${s}">${l}</button>`;
  if (v === nu) return `<section class="card adjust"><h2>Je doel van ${kort(nu)} past bij je test</h2><p>Je liep de halve marathon in <b>${fmtDur(hm)}</b>. Je schema blijft zoals het is.</p><div class="inline-btns">${knop(nu, 'Oké', 'primary')}</div></section>`;
  const tempo = Math.floor((v - 1) / 42.195) - 1;
  return `<section class="card adjust"><h2>Voorstel: doeltijd ${kort(v)}</h2><p>Je liep de halve marathon in <b>${fmtDur(hm)}</b>. Daar hoort een marathon van ongeveer ${kort(v)} bij; je doel is nu ${kort(nu)}.</p>
    <p>Neem je dit over, dan wordt je marathontempo <b>${fmtPace(tempo)}/km</b> in je schema, op je horloge en in je wedstrijdplan.</p>
    <div class="inline-btns">${knop(v, `Neem ${kort(v)}`, 'primary')}${knop(nu, `Houd ${kort(nu)}`, 'secondary')}</div><p class="muted small">Later veranderen kan bij Meer → Instellingen.</p></section>`;
}
export function kies(sec) {
  const a = open(todayISO());
  if (a) store.put({ id: 'doelkeuze-' + a.id, kind: 'doelkeuze', date: todayISO(), sec });
  if (sec !== goal()) zet(sec);
}
