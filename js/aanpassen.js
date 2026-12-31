// Schema dat meebeweegt: na ziekte, een gemiste week, veel te veel kilometers of een mislukte test doet de app een voorstel. Jij beslist.
import * as store from './store.js';
import * as plan from './plan.js';
import { checks, warning } from './check.js';
import { planFor, delen } from './vergelijk.js';
import { metTypes } from './garmin.js';
import { todayISO, addDays, mondayOf, daysBetween, fmtDate, fmtKm, esc } from './util.js';

const RUST = 'Rustig ≤145 bpm';
const half = (v) => Math.round(v * 2) / 2;
const LOST = ['ziek', 'gemist'];
const FIELDS = ['status', 'woT', 'wo', 'vrT', 'dov', 'langT', 'lang', 'gym', 'focus', 'dovDag', 'langDag', 'dagen'];
const VOLUIT = /voluit/i;

const longestIn = (acts, from, to) => acts.filter((a) => a.category === 'run' && a.date >= from && a.date <= to).reduce((m, a) => Math.max(m, a.distanceKm || 0), 0);

// Lange duurloop inkorten; bij minder dan 85% van het plan wordt het gewoon een rustige loop.
function capLong(w, max) {
  if (!w.lang || plan.raceIn(w) || w.lang <= max + 0.5) return w;
  const km = half(Math.max(8, max));
  const test = /voluit/i.test(w.langT || '');
  if (test && km >= 22) return { ...w, lang: km }; // halve marathon-test past er nog in
  const easy = km < w.lang * 0.85 || /halve|voluit|2×/i.test(w.langT || '');
  return { ...w, lang: km, langT: easy ? RUST : w.langT };
}
// Een week rustig terugkomen: geen tempo, minder kilometers.
function easeWeek(w, f, today) {
  if (plan.raceIn(w)) return w;
  const n = { ...w };
  if (addDays(w.start, plan.dagen(w).wo) >= today && w.wo) { n.wo = half(Math.max(5, w.wo * f)); n.woT = RUST; }
  if (addDays(w.start, plan.dagen(w).vr) >= today && w.dov) { n.dov = half(Math.max(4, w.dov * f)); n.vrT = RUST; }
  return n;
}
// Een lichtere week na veel te veel kilometers. Een test blijft staan.
function lichter(w, today) {
  const n = { ...w };
  if (addDays(w.start, plan.dagen(w).wo) >= today && w.wo && !VOLUIT.test(w.woT || '')) { n.wo = half(Math.max(5, w.wo * 0.8)); n.woT = RUST; }
  if (addDays(w.start, plan.dagen(w).vr) >= today && w.dov) { n.dov = half(Math.max(4, w.dov * 0.8)); n.vrT = RUST; }
  if (addDays(w.start, 5) >= today && w.lang >= 14 && !VOLUIT.test(w.langT || '')) n.lang = half(w.lang * 0.85);
  return n;
}
function diff(before, after) {
  const ch = {};
  for (const k of FIELDS) if ((before[k] ?? null) !== (after[k] ?? null)) ch[k] = after[k];
  return Object.keys(ch).length ? { id: before.id, start: before.start, before: Object.fromEntries(Object.keys(ch).map((k) => [k, before[k] ?? null])), after: ch } : null;
}

// Rekent uit hoe de weken na de uitval eruitzien.
function comeback(weeks, i, n, base, today) {
  const next = weeks.slice(i, i + n + 4).filter((w) => w.fase !== 'Rotterdam');
  const factors = n >= 2 ? [0.6, 0.8] : [0.7];
  const share = n >= 3 ? 0.5 : n === 2 ? 0.65 : 0.75;
  const out = [];
  let top = 0, test = null; // top = langste loop sinds de terugkomst (een herstelweek telt niet als stap terug)
  next.forEach((w, k) => {
    let c = w;
    if (k < factors.length) {
      c = easeWeek(w, factors[k], today);
      if (/voluit/i.test(c.langT || '')) c = { ...c, langT: RUST };
      c = capLong(c, Math.min(w.lang * (factors[k] + 0.1), k === 0 ? base * share : Math.max(top * 1.15, top + 3)));
    } else {
      c = capLong(w, Math.max(top * 1.15, top + 3));
      if (test && top >= 19 && w.fase !== 'Taper' && !plan.raceIn(w)) { c = { ...c, ...test }; test = null; }
    }
    if (/voluit/i.test(w.langT || '') && !/voluit/i.test(c.langT || '')) test = { langT: w.langT, lang: 25 }; // test schuift door
    if (!plan.raceIn(w)) top = Math.max(top, c.lang || 0);
    const d = diff(w, c); if (d) out.push(d);
  });
  return out;
}

// Teruggedraaid is geen keuze: dan komt het voorstel terug, tot je "Laat zo" kiest.
const decided = (key) => { const r = store.get('adjust-' + key); return r && !r.undone; };

// ---------- testen die niet lukten ----------
/** Stond er in deze week een test die niet gelukt is? Geeft de test, of null. */
export function testGemist(w, acts, today = todayISO()) {
  if ((w.status || 'normaal') !== 'normaal' || plan.raceIn(w)) return null;
  const t = plan.testIn(w), date = t && addDays(w.start, t.off);
  if (!t || date >= today) return null;
  const min = t.testKm * 0.97;
  const lukte = acts.some((a) => a.category === 'run' && a.date >= w.start && ((a.testKm >= min) || (a.test && a.test.km >= min)
    || (a.date <= plan.weekEnd(w) && a.test === undefined && a.distanceKm >= min && (a.type === 'Wedstrijd' || (planFor(a, acts) || {}).slot === t.slot))));
  return lukte ? null : { ...t, date, naam: t.testKm > 21 ? 'de halve marathon' : `${t.testKm} km` };
}
export function testZin(w, acts, today = todayISO()) {
  const t = testGemist(w, acts, today);
  return t ? `De test van ${t.naam} is niet gelukt: de app vindt geen stuk van die lengte.` : '';
}
// Op welke dagen kan de test deze week nog? Niet op de dag van de andere zware loop, en niet als je die dag al liep.
function testDagen(x, slot, acts, today) {
  const d = plan.dagen(x), ander = slot === 'lang' ? 'wo' : 'lang';
  return [0, 1, 2, 3, 4, 5, 6].filter((o) => addDays(x.start, o) >= today && o !== d[ander] && !acts.some((a) => a.category === 'run' && a.date === addDays(x.start, o)));
}
// Is de training die plaats maakt voor de test al gelopen, dan past de test er niet meer bij.
const alGelopen = (x, slot, acts) => acts.some((a) => a.category === 'run' && a.distanceKm >= 3 && a.date === addDays(x.start, plan.dagen(x)[slot]));
let keuzeDag = null; // de dag die je op de kaart hebt gekozen (datum)
export const kiesDag = (date) => { keuzeDag = date; };

function testVoorstel(weeks, acts, today) {
  for (const w of weeks) {
    const t = testGemist(w, acts, today), key = 'test-' + w.start;
    if (!t || daysBetween(t.date, today) > 42 || decided(key)) continue;
    // Eerste week waar de test in past: niet vlak voor een andere test en niet in een week die net lichter is gemaakt.
    const nieuw = weeks.find((x) => {
      const kan = testDagen(x, t.slot, acts, today), d = kan.length ? addDays(x.start, kan[0]) : '';
      if (!d || alGelopen(x, t.slot, acts) || daysBetween(today, d) > 14 || (x.status || 'normaal') !== 'normaal' || plan.raceIn(x) || ['Taper', 'Race', 'Rotterdam'].includes(x.fase) || plan.testIn(x)) return false;
      const volgende = plan.volgendeTest(d);
      return !(volgende && daysBetween(d, volgende.date) < 14) && !store.all('adjust').some((r) => r.yes && !r.undone && r.changes.some((c) => c.start === x.start));
    });
    if (!nieuw) continue;
    const kan = testDagen(nieuw, t.slot, acts, today), gewoon = plan.dagen(nieuw)[t.slot];
    const off = kan.find((o) => addDays(nieuw.start, o) === keuzeDag) ?? (kan.includes(gewoon) ? gewoon : kan[0]);
    const vanaf = Math.max(0, daysBetween(nieuw.start, today)), dagKeus = plan.dagenTekst(nieuw, plan.verplaats(plan.dagen(nieuw), t.slot, off, vanaf));
    const dag = fmtDate(addDays(nieuw.start, off)), l = acts.filter((a) => a.category === 'run' && a.date === t.date), n = l.length ? delen(l[0], acts).length : 0;
    // De lange loop wordt evenveel korter als de test langer is: zo blijft de week even zwaar.
    const korter = t.slot === 'wo' && nieuw.lang >= 14 && !VOLUIT.test(nieuw.langT || '') ? Math.max(0, w.wo - nieuw.wo) : 0;
    const change = diff(nieuw, { ...nieuw, dagen: dagKeus, ...(t.slot === 'wo' ? { woT: w.woT, wo: w.wo, ...(korter ? { lang: nieuw.lang - korter } : {}) } : { langT: w.langT, lang: w.lang }) });
    if (!change) continue;
    return { key, title: `Test van ${t.naam} niet gelukt`, why: `Op ${fmtDate(t.date, { weekday: false })} stond er een test. De app vindt die dag geen stuk van ${fmtKm(t.testKm)} km achter elkaar.${n > 1 ? ` Je horloge sloeg de training op in ${n} delen.` : ''} Met een test weet je of je doeltijd past. Je kunt hem alsnog lopen. Kies zelf de dag.${korter ? ` Je lange loop wordt die week ${fmtKm(korter)} km korter, zodat de week niet zwaarder wordt.` : ''}`,
      note: 'Loop de afstand aan één stuk en sla de training pas op na het uitlopen.', yes: `Zet op ${dag}`, dagen: kan.map((o) => addDays(nieuw.start, o)), dag: addDays(nieuw.start, off), changes: [change] };
  }
  return null;
}

// Het voorstel van dit moment, of null. { key, title, why, note, changes[] }
export function proposal(today = todayISO()) {
  const klacht = warning(today);
  if (klacht && klacht.level === 'bad') return null; // eerst laten nakijken
  const weeks = plan.weeks();
  const i = weeks.findIndex((w) => today >= w.start && today <= plan.weekEnd(w));
  if (i < 0) return null;
  const cur = weeks[i], prev = weeks[i - 1];
  const acts = store.all('act').filter((a) => a.date <= today);
  if (acts.filter((a) => a.category === 'run' && a.date >= addDays(today, -60)).length < 5) return null; // nog niet gesynchroniseerd
  const isLost = (w) => w && LOST.includes(w.status);
  const race = plan.raceIn(cur);

  // 1. Ziek gemeld bij Bijzonderheden, maar de week staat nog op normaal.
  if (!race && (cur.status || 'normaal') === 'normaal') {
    const sick = checks().find((c) => c.date <= today && !c.voorbij && daysBetween(c.date, today) <= 1 && (c.complaints || []).includes('ziek'));
    const key = 'ziek-' + cur.start;
    if (sick && !decided(key)) {
      return { key, title: 'Je bent ziek: week op pauze?', why: 'Je gaf aan dat je verkouden of ziek bent. Zet deze week op Ziek. De geplande lopen vervallen dan en de week telt niet mee.',
        note: 'Daarna krijg je een voorstel om rustig terug te komen.', yes: 'Zet op Ziek', changes: [diff(cur, { ...cur, status: 'ziek' })] };
    }
  }

  // 2. Deze of de vorige week was ziek of gemist: rustig terugkomen.
  const li = isLost(cur) ? i : isLost(prev) ? i - 1 : -1;
  if (li >= 0) {
    let n = 1; while (isLost(weeks[li - n])) n++;
    const key = 'terug-' + weeks[li].start;
    if (!decided(key)) {
      const s = weeks[li - n + 1].start;
      const base = longestIn(acts, addDays(s, -28), addDays(s, -1)) || 20;
      const changes = comeback(weeks, li + 1, n, base, today);
      if (changes.length) {
        const toRace = daysBetween(plan.weekEnd(weeks[li]), plan.MARATHON.date);
        return { key, title: 'Voorstel: rustig terugkomen', why: `${n > 1 ? n + ' weken' : 'Eén week'} ${weeks[li].status === 'ziek' ? 'ziek' : 'gemist'}. Je raakt je conditie niet zomaar kwijt, maar je spieren en pezen hebben even nodig. Eerst ${n > 1 ? 'twee weken' : 'een week'} zonder tempo, daarna bouwt de lange loop stap voor stap weer op.`,
          note: (li === i ? 'Ben je maandag nog niet beter, zet dan ook die week op Ziek. ' : '') + (toRace > 0 && toRace < 42 ? 'De marathon is dichtbij: bekijk ook je doeltijd in het wedstrijdplan.' : 'Haal gemiste kilometers niet in.'), changes };
      }
    }
    return null;
  }

  // 3. Vorige week bijna niets gelopen, of de lange duurloop gemist.
  if (prev && !race && !plan.raceIn(prev) && prev.fase !== 'Rotterdam' && (prev.status || 'normaal') === 'normaal') {
    const st = plan.stats(plan.actsInWeek(acts, prev.start)), t = plan.target(prev);
    const low = 'gemist-' + prev.start, lng = 'lang-' + prev.start;
    if (t && st.km < t * 0.5 && !decided(low)) {
      const base = longestIn(acts, addDays(prev.start, -28), addDays(prev.start, 6)) || 20;
      const changes = [diff(prev, { ...prev, status: 'gemist' }), ...comeback(weeks, i, 1, base, today)].filter(Boolean);
      return { key: low, title: 'Vorige week gemist?', why: `Je liep ${fmtKm(st.km)} van de ${fmtKm(t)} km. Kwam dat door drukte of je lijf, dan kun je het schema iets lichter laten beginnen. Staan nog niet al je trainingen in de app, haal die dan eerst op.`,
        note: 'Haal gemiste kilometers niet in.', changes };
    }
    if (prev.lang >= 18 && st.longest < prev.lang * 0.6 && st.km >= t * 0.5 && !decided(lng) && !decided(low)) {
      const base = longestIn(acts, addDays(prev.start, -21), addDays(prev.start, 6)) || 16;
      const changes = [];
      let p = base;
      for (const w of weeks.slice(i, i + 4)) { if (plan.raceIn(w) || w.fase === 'Rotterdam') break; const c = capLong(w, Math.max(p * 1.15, p + 3)); p = Math.max(p, c.lang); const d = diff(w, c); if (d) changes.push(d); }
      if (changes.length) return { key: lng, title: 'Lange loop gemist', why: `Vorige week stond er ${fmtKm(prev.lang)} km, je langste was ${fmtKm(st.longest)} km. De sprong naar deze week wordt dan te groot.`, note: 'De app verdeelt de opbouw opnieuw, met hooguit 15% of 3 km erbij per week.', changes };
    }

    // 4. Vorige week veel meer gelopen dan gepland. Is deze week al lichter (herstelweek), dan is dat genoeg.
    const over = plan.teVeel(prev, st), veel = 'teveel-' + prev.start;
    if (over && !decided(veel) && (cur.status || 'normaal') === 'normaal' && plan.target(cur) > t * 0.85) {
      const d = diff(cur, lichter(cur, today));
      if (d) return { key: veel, title: 'Voorstel: deze week iets lichter', why: `Vorige week liep je ${fmtKm(st.km)} km. Er stond ${fmtKm(t)} km.${over.lang ? ` Je lange loop was ${fmtKm(over.lang)} km langer dan gepland.` : ''} Met een lichtere week krijgen je spieren en pezen tijd om bij te komen.`,
        note: 'Stop bij de volgende lange loop op de geplande afstand.', changes: [d] };
    }
  }

  // 5. Een test uit het schema is niet gelukt.
  // Bij een klacht nu geen test voorstellen.
  return klacht ? null : testVoorstel(weeks, acts, today);
}

/** Zet deze en de komende weken terug naar het oorspronkelijke schema. Terugdraaien kan. Geeft het aantal veranderde weken. */
export function herstel(today = todayISO()) {
  const changes = plan.weeks().filter((w) => plan.weekEnd(w) >= today).map((w) => { const d = plan.defaultFor(w.start); return d && diff(w, { ...w, dovDag: null, langDag: null, dagen: null, ...d }); }).filter(Boolean);
  if (!changes.length) return 0;
  store.putMany([{ id: 'adjust-herstel-' + Date.now().toString(36), kind: 'adjust', date: today, yes: true, title: 'Schema teruggezet', changes },
    ...changes.map((c) => ({ ...store.get(c.id), ...c.after }))]);
  return changes.length;
}

const LABEL = { woT: 'wo', wo: 'wo', vrT: 'vr', dov: 'vr', langT: 'lang', lang: 'lang' };
// Welke loop gaat naar een andere dag?
function dagWissel(b, a) {
  const van = plan.dagen(b), naar = plan.dagen(a), naam = { wo: 'Tempo of test', vr: 'Rustige loop', lang: 'Lange loop' };
  return plan.LOPEN.filter((k) => van[k] !== naar[k]).map((k) => `<span>${naam[k]}: <s>${plan.DAG[van[k]].toLowerCase()}</s> → <b>${plan.DAG[naar[k]].toLowerCase()}</b></span>`).join('');
}
function changeHtml(c) {
  const w = store.get(c.id) || {};
  const b = { ...w, ...c.before }, a = { ...w, ...c.after };
  if (c.after.status && Object.keys(c.after).length === 1) return `<li><b>Week van ${esc(fmtDate(c.start, { weekday: false }))}</b><span>Status wordt ${esc(plan.STATUS[c.after.status].toLowerCase())}</span></li>`;
  const slots = [...new Set(Object.keys(c.after).map((k) => LABEL[k]).filter(Boolean))];
  const G = { wo: ['Tempo of test', 'woT', 'wo'], vr: ['Rustige loop', 'vrT', 'dov'], lang: ['Lange loop', 'langT', 'lang'] };
  const t = (x, [, tx, km], full) => `${fmtKm(x[km])} km${full ? ' ' + esc(plan.toon((x[tx] || '').replace(/^Rustig ≤145 bpm$/, 'rustig'))) : ''}`;
  return `<li><b>Week van ${esc(fmtDate(c.start, { weekday: false }))}</b>${slots.map((s) => { const full = b[G[s][1]] !== a[G[s][1]]; return `<span>${G[s][0]}: <s>${t(b, G[s], full)}</s> → <b>${t(a, G[s], full)}</b></span>`; }).join('')}${dagWissel(b, a)}</li>`;
}

let shown = null;
export function cardHtml(today = todayISO()) {
  const p = shown = proposal(today);
  if (!p) return '';
  return `<section class="card adjust"><h2>${esc(p.title)}</h2><p>${esc(p.why)}</p>
    ${p.dagen ? `<label class="field"><span>Dag van de test</span><select name="testdag">${p.dagen.map((d) => `<option value="${d}"${d === p.dag ? ' selected' : ''}>${esc(d === today ? 'Vandaag, ' + fmtDate(d) : fmtDate(d))}</option>`).join('')}</select></label>` : ''}
    <ul class="adjlist">${p.changes.map(changeHtml).join('')}</ul>
    ${p.note ? `<p class="muted">${esc(p.note)}</p>` : ''}
    <div class="inline-btns"><button class="btn btn-primary" data-act="adj-yes">${esc(p.yes || 'Schema aanpassen')}</button><button class="btn btn-secondary" data-act="adj-no">Laat zo</button></div></section>`;
}
export function decide(yes) {
  const p = shown || proposal();
  if (!p) return false;
  const recs = [{ id: 'adjust-' + p.key, kind: 'adjust', date: todayISO(), yes, title: p.title, changes: yes ? p.changes : [] }];
  if (yes) for (const c of p.changes) { const w = store.get(c.id); if (w) recs.push({ ...w, ...c.after }); }
  metTypes(() => store.putMany(recs));
  shown = null;
  return true;
}
// De laatste aanpassing terugdraaien (zolang hij nog in de toekomst werkt).
const last = () => store.all('adjust').filter((r) => r.yes && r.changes.length && !r.undone && r.changes.some((c) => addDays(c.start, 6) >= todayISO())).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
export function undoHtml() {
  const r = last();
  return r ? `<p class="adjundo">Schema aangepast op ${esc(fmtDate(r.date, { weekday: false }))}. <button class="linkbtn" type="button" data-act="adj-undo">Terugdraaien</button></p>` : '';
}
export function undo() {
  const r = last();
  if (!r) return false;
  const recs = [{ ...r, undone: true }];
  for (const c of r.changes) {
    const w = store.get(c.id); if (!w) continue;
    // Alleen wat sindsdien niet door jou zelf is veranderd.
    const back = Object.fromEntries(Object.keys(c.after).filter((k) => (w[k] ?? null) === (c.after[k] ?? null)).map((k) => [k, c.before[k]]));
    recs.push({ ...w, ...back });
  }
  metTypes(() => store.putMany(recs));
  return true;
}
