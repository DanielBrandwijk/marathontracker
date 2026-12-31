// Draaien met: node --test tests/logica.test.mjs   (alle gegevens zijn verzonnen)
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis;
globalThis.document = { querySelector: () => null, addEventListener() {}, getElementById: () => null };
globalThis.location = { hash: '', href: 'http://x/', search: '' };
const m = (p) => import(`../js/${p}.js`);
const store = await m('store'), plan = await m('plan'), check = await m('check'), aan = await m('aanpassen'), coach = await m('coach');
const { prognose, trainingsZin } = await m('prognose'), { delen, compare } = await m('vergelijk'), { runType, metTypes } = await m('garmin'), { oordeel } = await m('terugblik');
const { addDays } = await m('util'), backup = await m('loopbackup'), schoenen = await m('schoenen');

let nr = 0;
const c = (date, ...complaints) => ({ id: 'check-' + date, kind: 'check', date, complaints });
const loop = (date, km, o = {}) => ({ id: 'l' + (++nr), kind: 'act', category: 'run', type: 'Rustige duurloop', date, time: '10:00', distanceKm: km, durationSec: Math.round(km * 390), avgHr: 140, ...o });
/** Begin opnieuw met alleen het schema en deze gegevens. */
function begin(...recs) {
  store.putMany(store.allRaw().map((r) => ({ ...r, deleted: true })));
  store.putMany([...plan.defaultWeeks(), ...recs.flat()]);
}
const week = (start) => plan.weeks().find((w) => w.start === start);
const beoordeel = (start, acts, today) => plan.evaluate(week(start), plan.stats(plan.actsInWeek(acts, start)), today);
/** Een week precies volgens het schema. */
const netjes = (start) => { const w = plan.defaultFor(start); return [loop(addDays(start, 2), w.wo, { type: 'Interval', ...(/voluit/.test(w.woT) ? { test: { km: 10, sec: 3120 } } : {}) }), loop(addDays(start, 4), w.dov), loop(addDays(start, 6), w.lang, { type: 'Lange duurloop' })]; };
const totEnMet = (tot) => plan.defaultWeeks().filter((w) => w.start <= tot).flatMap((w) => netjes(w.start));

test('week: op koers, te veel, bijna en achter', () => {
  begin();
  const s = '2026-12-07'; // 11 + 8 + 23 = 42 km
  assert.equal(beoordeel(s, netjes(s), '2026-12-20').label, 'Op koers');
  assert.equal(beoordeel(s, [loop('2026-12-09', 11), loop('2026-12-11', 8), loop('2026-12-13', 28)], '2026-12-20').label, 'Te veel');
  assert.equal(beoordeel(s, [loop('2026-12-09', 15), loop('2026-12-11', 14), loop('2026-12-13', 23)], '2026-12-20').label, 'Te veel');
  assert.equal(beoordeel(s, [loop('2026-12-09', 11), loop('2026-12-13', 20)], '2026-12-20').label, 'Bijna');
  assert.equal(beoordeel(s, [loop('2026-12-13', 20)], '2026-12-20').label, 'Achter');
});
test('week: een klein beetje meer is geen probleem, en lopende weken krijgen geen oordeel', () => {
  begin();
  assert.equal(beoordeel('2026-12-07', [loop('2026-12-09', 12), loop('2026-12-11', 9), loop('2026-12-13', 25)], '2026-12-20').label, 'Op koers');
  const nu = beoordeel('2026-12-07', [loop('2026-12-13', 40)], '2026-12-13');
  assert.equal(nu.label, 'Deze week'); assert.ok(nu.over);
});
test('weekoordeel en label zeggen hetzelfde', () => {
  begin();
  const w = week('2026-12-07'), st = plan.stats([loop('2026-12-09', 11), loop('2026-12-11', 8), loop('2026-12-13', 28)]);
  assert.match(oordeel(w, st, st.km / plan.target(w)), /blessures/);
});

test('voorstel na te veel kilometers: volgende week lichter, terugdraaien kan', () => {
  begin(totEnMet('2026-11-30'), [loop('2026-12-09', 11, { type: 'Interval' }), loop('2026-12-11', 8), loop('2026-12-13', 32)]);
  const p = aan.proposal('2026-12-14');
  assert.equal(p.key, 'teveel-2026-12-07');
  assert.equal(p.changes.length, 1); assert.equal(p.changes[0].start, '2026-12-14');
  assert.ok(p.changes[0].after.lang < 25); assert.match(p.changes[0].after.woT, /Rustig/);
});
test('geen voorstel als er al een herstelweek staat of alles volgens plan ging', () => {
  begin(totEnMet('2026-12-07'), [loop('2026-12-16', 10, { type: 'Interval' }), loop('2026-12-18', 9), loop('2026-12-20', 32)]);
  assert.equal(aan.proposal('2026-12-21'), null);
  begin(totEnMet('2026-12-07'));
  assert.equal(aan.proposal('2026-12-14'), null);
});

const inDelen = () => [...totEnMet('2026-11-23'), loop('2026-12-02', 0.4, { type: 'Interval', time: '18:00', durationSec: 160 }), loop('2026-12-02', 5.6, { type: 'Interval', time: '18:05', durationSec: 1900 }), loop('2026-12-02', 6.9, { type: 'Interval', time: '18:40', durationSec: 2500 }), loop('2026-12-04', 6), loop('2026-12-06', 16, { type: 'Lange duurloop' })];
test('een test in losse delen telt niet; de app stelt een nieuwe dag voor', () => {
  begin(inDelen());
  const acts = store.all('act'), a = acts.find((x) => x.distanceKm === 6.9);
  assert.equal(delen(a, acts).length, 3);
  assert.equal(compare(a, null, acts).label, 'Gelopen');
  assert.ok(aan.testGemist(week('2026-11-30'), acts, '2026-12-08'));
  const p = aan.proposal('2026-12-08');
  assert.equal(p.key, 'test-2026-11-30'); assert.match(p.changes[0].after.woT, /10 km voluit/); assert.equal(p.changes[0].start, '2026-12-07');
  assert.match(p.why, /3 delen/);
  const w = week('2026-12-07'), n = p.changes[0].after;
  assert.equal(n.wo + (n.lang ?? w.lang), w.wo + w.lang); // even zwaar als eerst
});
test('na terugdraaien komt het voorstel terug, na "Laat zo" niet', () => {
  const echt = Date, nu = new Date(2026, 11, 8, 12).getTime();
  globalThis.Date = class extends echt { constructor(...a) { super(...(a.length ? a : [nu])); } static now() { return nu; } };
  try {
    begin(inDelen());
    aan.decide(true); assert.match(week('2026-12-07').woT, /voluit/); assert.equal(aan.proposal(), null);
    assert.ok(aan.undo()); assert.doesNotMatch(week('2026-12-07').woT, /voluit/);
    assert.equal(aan.proposal().key, 'test-2026-11-30');
    aan.decide(true); assert.match(week('2026-12-07').woT, /voluit/); aan.undo();
    aan.decide(false); assert.equal(aan.proposal(), null);
  } finally { globalThis.Date = echt; }
});
test('met een klacht stelt de app geen test voor', () => {
  begin(inDelen(), c('2026-12-08', 'knie'));
  assert.equal(aan.proposal('2026-12-08'), null);
  const veel = [totEnMet('2026-12-14'), [loop('2026-12-23', 9), loop('2026-12-27', 34)]];
  begin(...veel); assert.equal(aan.proposal('2026-12-28').key, 'teveel-2026-12-21');
  begin(...veel, c('2026-12-28', 'borst')); assert.equal(aan.proposal('2026-12-28'), null);
});
test('een gelukte test geeft geen melding', () => {
  begin(totEnMet('2026-11-30'));
  assert.equal(aan.testGemist(week('2026-11-30'), store.all('act'), '2026-12-08'), null);
});
test('geen nieuwe testdag vlak voor de volgende test', () => {
  begin(inDelen(), netjes('2026-12-07'), netjes('2026-12-14'), netjes('2026-12-21'));
  const p = aan.proposal('2027-01-04');
  assert.ok(!p || p.key !== 'test-2026-11-30');
});

test('schema terugzetten kan worden teruggedraaid', () => {
  begin();
  const w = plan.weeks().at(-1), vandaag = addDays(w.start, 1);
  assert.equal(aan.herstel(vandaag), 0);
  store.put({ ...w, lang: 3, focus: 'eigen notitie' });
  assert.equal(aan.herstel(vandaag), 1);
  assert.equal(store.get(w.id).lang, plan.defaultFor(w.start).lang);
  assert.ok(aan.undo());
  assert.equal(store.get(w.id).lang, 3); assert.equal(store.get(w.id).focus, 'eigen notitie');
});

test('prognose: een trainingsloop krijgt geen oordeel, een test wel', () => {
  begin();
  const training = loop('2026-12-20', 25), t = loop('2026-12-16', 14, { test: { km: 10, sec: 3120 } });
  assert.equal(prognose([training], '2026-12-27').recent.voluit, false);
  const p = prognose([training, t], '2026-12-27');
  assert.equal(p.recent.voluit, true); assert.equal(p.recent.km, 10);
  assert.match(trainingsZin('2026-12-27'), /halve marathon-test op 17 jan/);
  assert.doesNotMatch(trainingsZin('2027-02-01'), /test op/);
});

const plandag = { t: 'Rustig ≤145 bpm · 9 km', run: true };
test('oranje klacht: het advies blijft staan en past zich aan', () => {
  begin(c('2026-12-22', 'knie'));
  assert.equal(check.warning('2026-12-23').level, 'warn');
  const a = coach.advice(plandag, '2026-12-23');
  assert.match(a.text, /knie/); assert.doesNotMatch(a.text, /melding hierboven/);
  assert.equal(check.warning('2026-12-26'), null);
});
test('een slechte nacht telt één dag, en je kunt een klacht afsluiten', () => {
  begin(c('2026-12-22', 'slaap'));
  assert.ok(check.warning('2026-12-22')); assert.equal(check.warning('2026-12-23'), null);
  begin(c('2026-12-22', 'kuit'));
  check.voorbij('2026-12-23');
  assert.equal(check.warning('2026-12-23'), null);
});
test('pijn op de borst blijft staan tot het is nagekeken', () => {
  begin(c('2026-12-22', 'borst'));
  assert.equal(check.warning('2027-01-10').level, 'bad');
  assert.match(coach.advice(plandag, '2027-01-10').text, /melding hierboven/);
  store.put({ ...store.get('check-2026-12-22'), nagekeken: '2027-01-09' });
  assert.equal(check.warning('2027-01-10'), null);
});
test('ziek melden geeft het voorstel om de week op pauze te zetten', () => {
  begin(totEnMet('2026-12-14'), c('2026-12-22', 'ziek'));
  assert.equal(aan.proposal('2026-12-22').key, 'ziek-2026-12-21');
  assert.equal(coach.advice(plandag, '2026-12-22').title, 'Eerst beter worden');
});

test('rustgrens: twee slagen erboven is geen fout, en de grens is instelbaar', () => {
  begin();
  const st = (hr) => check.hrStand(loop('2026-12-11', 8, { avgHr: hr }));
  assert.deepEqual([144, 145, 147, 148].map(st), ['ok', 'net', 'net', 'hoog']);
  store.put({ id: 'settings', kind: 'settings', easyHr: 150 });
  assert.deepEqual([149, 152, 153].map(st), ['ok', 'net', 'hoog']);
  assert.equal(plan.toon('Rustig ≤145 bpm'), 'Rustig ≤150 bpm'); assert.equal(plan.bewaarTekst('Rustig ≤150 bpm'), 'Rustig ≤145 bpm');
});
test('vaste loopdagen gelden voor elke week, behalve waar je iets anders koos', () => {
  begin({ id: 'settings', kind: 'settings', dovDag: 'do', langDag: 'zo' });
  const w = week('2026-12-07');
  assert.deepEqual(plan.runSlots(w).map((s) => s.off), [2, 3, 6]);
  assert.deepEqual(plan.runSlots({ ...w, dovDag: 'vr', langDag: 'za' }).map((s) => s.off), [2, 4, 5]);
  assert.equal(plan.dayPlan({ ...w, langDag: '' }, {}, []).at(-1).d, 'Za/zo');
});
test('een loop op woensdag is alleen een interval als het schema dat zegt', () => {
  begin();
  assert.equal(runType('2026-12-09', 11), 'Interval');
  store.put({ ...week('2026-12-07'), woT: 'Rustig ≤145 bpm' });
  assert.equal(runType('2026-12-09', 11), 'Rustige duurloop'); assert.equal(runType('2026-12-09', 20), 'Lange duurloop');
});

test('schoenen: kiezen per loop, en oude kilometers blijven bij het oude paar', () => {
  const oud = { id: 's1', kind: 'shoe', name: 'Oud', since: '2026-10-01', isDefault: true }, nieuw = { id: 's2', kind: 'shoe', name: 'Nieuw', since: '2026-12-10', isDefault: true };
  schoenen.init({ toast() {} });
  const l = [loop('2026-12-05', 10), loop('2026-12-12', 8), loop('2026-09-01', 5)];
  begin(oud, l);
  assert.equal(schoenen.legVast(schoenen.defaultShoe(), nieuw.since), 1);
  store.putMany([{ ...oud, isDefault: false }, nieuw]);
  assert.equal(schoenen.kmOf(store.get('s1')), 10); assert.equal(schoenen.kmOf(store.get('s2')), 8);
  schoenen.kies(l[1].id, 's1'); assert.equal(schoenen.kmOf(store.get('s1')), 18); assert.equal(schoenen.naamVan(store.get(l[1].id)), 'Oud');
  schoenen.kies(l[1].id, ''); assert.equal(schoenen.kmOf(store.get('s2')), 8);
  assert.match(schoenen.kiesHtml(store.get(l[2].id)), /Nog niet gekozen/); assert.equal(schoenen.kiesHtml({ category: 'gym' }), '');
  assert.equal((schoenen.lopenHtml().match(/data-schoen/g) || []).length, 3);
});
test('schoenen: geen advies voor een nieuw paar als dat er al is', () => {
  const oud = { id: 's1', kind: 'shoe', name: 'Oud', startKm: 700 }, nieuw = { id: 's2', kind: 'shoe', name: 'Nieuw', startKm: 20, isDefault: true };
  begin(oud); assert.match(schoenen.cardHtml(), /inlopen/); assert.match(schoenen.meldingHtml(), /Oud/);
  begin(oud, nieuw); assert.doesNotMatch(schoenen.cardHtml(), /inlopen/); assert.equal(schoenen.meldingHtml(), '');
});

test('één back-up met trainingen en meetpunten, en oude bestanden blijven leesbaar', async () => {
  const data = { versie: 2, records: [{ id: 'a', kind: 'act' }], loopanalyse: backup.gegevens([], { temps: { a: 12 }, grens: 355, groepen: { rustig: 400 } }) };
  const terug = await backup.uitpakken(await backup.inpakken(data));
  assert.equal(terug.records[0].id, 'a'); assert.equal(backup.isLoopanalyse(terug), false); assert.equal(backup.isLoopanalyse(terug.loopanalyse), true);
  assert.deepEqual(backup.controleer(terug.loopanalyse).instellingen, { temps: { a: 12 }, grens: 355, groepen: { rustig: 400 } });
  assert.equal((await backup.uitpakken(new TextEncoder().encode('{"records":[]}'))).records.length, 0);
});

// ---------- zelf dagen kiezen ----------
test('dagen omwisselen: twee lopen ruilen, en het vaste ritme bewaart niets', () => {
  begin();
  const w = week('2026-12-28'), d = plan.verplaats(plan.dagen(w), 'wo', 4);
  assert.deepEqual([d.wo, d.vr, d.lang], [4, 2, 6]);
  assert.equal(plan.dagenTekst(w, d), 'wo4 vr2'); assert.equal(plan.dagenTekst(w, plan.basisDagen(w)), null);
  const n = { ...w, dagen: 'wo4 vr2' }, rij = plan.dayPlan(n, {}, []);
  assert.match(rij.find((r) => r.d === 'Vr').t, /tempo/); assert.match(rij.find((r) => r.d === 'Wo').t, /^Rustig/);
  assert.match(rij.find((r) => r.d === 'Do').t, /^Sportschool/); assert.equal(rij.at(-1).d, 'Za/zo');
});
test('de gelopen training hoort bij de zelf gekozen dag', async () => {
  const { planFor } = await m('vergelijk'), { events } = await m('workouts');
  const di = loop('2026-12-29', 15), test10 = loop('2026-12-31', 14);
  begin(di, test10);
  store.put({ ...week('2026-12-28'), woT: 'Test: 10 km voluit (2 km in- en uitlopen)', wo: 14, dagen: 'wo3' });
  assert.equal(planFor(test10).slot, 'wo'); assert.equal(planFor(di), null);
  assert.equal(runType('2026-12-31', 14), 'Interval'); assert.equal(runType('2026-12-30', 8), 'Rustige duurloop');
  // De rustige loop van vrijdag blijft op het horloge staan.
  assert.ok(events('2026-12-31').some((e) => e.date === '2027-01-01'));
  assert.equal(aan.testGemist(week('2026-12-28'), store.all('act'), '2027-01-02'), null);
});
test('gemiste test: vandaag kan, en je kiest zelf een andere dag', () => {
  begin(inDelen(), netjes('2026-12-07'), netjes('2026-12-14'), netjes('2026-12-21'), loop('2026-12-29', 15));
  let p = aan.proposal('2026-12-31');
  assert.equal(p.key, 'test-2026-11-30'); assert.equal(p.dag, '2026-12-31');
  assert.deepEqual(p.dagen, ['2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(p.changes[0].after.dagen, 'wo3');
  aan.kiesDag('2027-01-01'); p = aan.proposal('2026-12-31');
  assert.equal(p.changes[0].after.dagen, 'wo4 vr3'); // de rustige loop schuift naar vandaag
  aan.kiesDag(null);
  assert.equal(aan.proposal('2026-12-28').dag, '2026-12-30'); // gewoon: woensdag
});

test('type van een loop verandert mee als je dagen omwisselt, een eigen keuze blijft', () => {
  const zelf = loop('2026-12-29', 12, { source: 'garmin', type: 'Herstelloop' }), do12 = loop('2026-12-31', 12, { source: 'garmin' });
  begin(do12, zelf);
  const zet = (dagen) => metTypes(() => store.put({ ...week('2026-12-28'), dagen }));
  zet('wo3'); assert.equal(store.get(do12.id).type, 'Interval'); assert.equal(store.get(zelf.id).type, 'Herstelloop');
  zet(null); assert.equal(store.get(do12.id).type, 'Rustige duurloop');
});
test('zelf aangeven dat een loop een test was, zonder het schema te wijzigen', async () => {
  const { zetTest, welkeTest, isTest } = await m('test'), { planFor } = await m('vergelijk');
  const a = loop('2026-12-31', 12.03, { durationSec: 3740, avgHr: 152, source: 'garmin' });
  begin(inDelen(), netjes('2026-12-07'), netjes('2026-12-14'), netjes('2026-12-21'), a);
  assert.equal(welkeTest(a), 0);
  zetTest(a.id, 10);
  const t = store.get(a.id);
  assert.equal(t.type, 'Tempoloop'); assert.equal(check.hrStand(t), null); assert.equal(planFor(t).segs[0].km, 10); assert.ok(isTest(t));
  assert.equal(aan.testGemist(week('2026-11-30'), store.all('act'), '2027-01-01'), null); // de gemiste test is ingehaald
  assert.ok(prognose(store.all('act'), '2026-12-31').list.at(-1).voluit);
  zetTest(a.id, 0);
  assert.equal(store.get(a.id).type, 'Rustige duurloop'); assert.equal(isTest(store.get(a.id)), false);
});

// ---------- training kiezen uit voorbeelden ----------
test('voorbeelden: elke training is te lopen, past in de kilometers en komt op het horloge', async () => {
  const { keuzes, minKm } = await m('voorbeelden'), { build, P } = await m('workouts');
  begin();
  for (const w of plan.weeks()) for (const slot of ['wo', 'vr', 'lang']) {
    if (slot === 'lang' && plan.raceIn(w)) continue;
    const k = keuzes(w, slot);
    assert.equal(k.voorstel[0], k.nu); assert.ok(k.voorstel.length <= 5);
    for (const x of k.groepen.flatMap((g) => g[1])) {
      const b = build(x.t, x.km), som = b.segs.reduce((s, y) => s + (y.km || y.sec / P[y.z].s), 0);
      assert.ok(Math.abs(som - x.km) <= 1.1, `${w.start} ${slot} ${x.t}: ${som} van ${x.km}`); assert.ok(minKm(x.t) <= x.km, x.t);
      if (!/^Rustig( ≤| \+)/.test(x.t)) assert.ok(b.segs.some((y) => ['DR', 'IV', 'MT', 'MAX'].includes(y.z)), x.t);
    }
  }
});
test('voorbeelden: rust, kilometers in de tekst en terug naar het schema', async () => {
  const { keuzes, metKm, wijziging } = await m('voorbeelden'), { events } = await m('workouts');
  begin();
  assert.equal(metKm('12 km waarvan 8 km marathontempo', 14), '14 km waarvan 8 km marathontempo');
  assert.deepEqual(wijziging('vr', 'Rust', 9), { vrT: 'Rust', dov: 0 });
  for (const slot of ['wo', 'vr', 'lang']) {
    const w = week('2027-01-04');
    store.put({ ...w, ...wijziging(slot, 'Rust', 0) });
    for (const dagen of [null, 'ma1']) {
      store.put({ ...week('2027-01-04'), dagen });
      const r = plan.dayPlan(week('2027-01-04'), {}, []).find((x) => x.slot === slot);
      assert.equal(r.t, 'Rust', slot + dagen); assert.ok(!r.lang);
    }
    assert.equal(events('2027-01-04').filter((e) => e.date <= '2027-01-10').length, 2);
    const terug = keuzes(week('2027-01-04'), slot).voorstel.find((x) => x.label === 'Uit je schema');
    store.put({ ...week('2027-01-04'), dagen: null, ...wijziging(slot, terug.t, terug.km) });
    assert.equal(plan.target(week('2027-01-04')), 50);
  }
});
