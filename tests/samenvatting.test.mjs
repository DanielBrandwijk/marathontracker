// Draaien met: node --test tests/samenvatting.test.mjs   (alle gegevens zijn verzonnen)
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis;
globalThis.document = { querySelector: () => null, addEventListener() {}, getElementById: () => null };
globalThis.location = { hash: '', href: 'http://x/', search: '' };
const store = await import('../js/store.js'), plan = await import('../js/plan.js'), { maak, lokaleOuder } = await import('../js/samenvatting.js');

test('alleen een pagina op deze computer krijgt de samenvatting', () => {
  const w = (o) => { const x = { location: { ancestorOrigins: o ? [o] : [] } }; x.top = o ? {} : x; return x; };
  assert.equal(lokaleOuder(w('http://127.0.0.1:8260')), 'http://127.0.0.1:8260');
  for (const o of ['https://voorbeeld.nl', 'http://127.0.0.1.voorbeeld.nl:80', 'null', null]) assert.equal(lokaleOuder(w(o)), null);
});
test('samenvatting: week, weken en laatste lopen, zonder gezondheid', () => {
  store.putMany([...plan.defaultWeeks(), { id: 'm', kind: 'migraine', date: '2026-12-08', zwaarte: 3 }]);
  const acts = [{ id: 'a', category: 'run', type: 'Rustige duurloop', date: '2026-12-09', distanceKm: 11.04, durationSec: 4000, avgHr: 171, note: 'geheim' }, { id: 'g', category: 'gym', date: '2026-12-07', durationSec: 3000 }];
  const s = maak('2026-12-10', acts, (d) => ({ t: 'dag ' + d, hr: '150' }));
  assert.equal(s.week.km, 11); assert.equal(s.week.gym, 1); assert.equal(s.weken.at(-1).km, 11); assert.equal(s.vandaag.t, 'dag 2026-12-10'); assert.equal(s.morgen.t, 'dag 2026-12-11');
  assert.equal(s.races[0].dagen, 100); assert.equal(s.laatste.length, 1); assert.ok(s.prognose.sec > 0);
  assert.ok(!/171|geheim|migraine|"hr"|kilo|gewicht|BMI/i.test(JSON.stringify(s)));
});
test('groot overzicht: hele schema, dagen en trends', () => {
  const loop = (id, date, km, type = 'Rustige duurloop') => ({ id, kind: 'act', category: 'run', type, date, distanceKm: km, durationSec: km * 380, avgHr: 171 });
  const acts = [loop('a', '2026-10-13', 8), loop('b', '2026-12-05', 21.1), loop('c', '2026-12-09', 11, 'Wedstrijd'), { id: 'g', category: 'gym', date: '2026-12-09', durationSec: 3000 }, loop('straks', '2026-12-30', 5)];
  const g = maak('2026-12-10', acts, () => null).groot;
  assert.equal(g.schema.length, 26); assert.equal(g.schema.at(-1).race, 'Marathon Rotterdam'); assert.equal(g.schema.find((w) => w.start === '2026-12-07').km, 11); assert.equal(g.schema.at(-1).km, 0);
  assert.deepEqual(g.dagen.at(-1), { datum: '2026-12-09', km: 11, gym: true }); assert.equal(g.lopen, 3); assert.equal(g.langste, 21.1);
  assert.deepEqual(g.rustig.map((x) => x.tempo), [380, 380]); assert.deepEqual(g.prognoses.map((x) => x.voluit), [false, true]); assert.equal(g.laatste[0].datum, '2026-12-09');
  assert.equal(g.komend[0].start, '2026-12-14'); assert.ok(g.test.datum > '2026-12-10'); assert.ok(!/NaN|null,/.test(JSON.stringify(g)));
});
