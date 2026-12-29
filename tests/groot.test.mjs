// Draaien met: node --test tests/groot.test.mjs   (alle gegevens zijn verzonnen)
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis;
globalThis.document = { querySelector: () => null, addEventListener() {}, getElementById: () => null };
globalThis.location = { hash: '', href: 'http://x/', search: '' };
const store = await import('../js/store.js'), plan = await import('../js/plan.js'), G = await import('../js/groot.js');
store.putMany(plan.defaultWeeks());
const loop = (id, date, km, hr = 140) => ({ id, kind: 'act', category: 'run', type: '<b>Rustige duurloop', date, time: '10:00', distanceKm: km, durationSec: km * 380, avgHr: hr });
const acts = [loop('a', '2026-10-13', 8), loop('b', '2026-12-05', 21, null), loop('c', '2026-12-09', 11), { id: 'g', category: 'gym', type: 'Kracht', date: '2026-12-07', durationSec: 3000 }, loop('later', '2026-12-30', 5)];

test('weken lopen door zonder gaten, toekomst telt niet mee', () => {
  const d = G.gegevens('2026-12-10', acts);
  assert.equal(d.weken[0].start, '2026-10-12'); assert.equal(d.weken.at(-1).start, '2026-12-07'); assert.equal(d.weken.length, 9);
  assert.deepEqual(d.lopen.map((x) => [x.id, x.recent]), [['a', false], ['b', true], ['c', true]]);
  assert.ok(d.weken.at(-1).doel > 0); assert.equal(d.weken.at(-1).st.km, 11);
});
test('assen en kleurstappen', () => {
  assert.deepEqual(G.as(0, 43, [5, 10, 20]), [0, 50, 10]); const [lo, hi] = G.as(140, 140, [5, 10]); assert.ok(lo < 140 && hi > 140);
  assert.deepEqual([0, 5, 8, 14, 21, 42].map(G.stap), [0, 1, 2, 3, 4, 4]);
});
test('grafieken: geldige getallen, veilige tekst, lopen zonder hartslag vallen alleen daar weg', () => {
  const d = G.gegevens('2026-12-10', acts);
  const tel = (h) => (h.match(/g-stip/g) || []).length;
  assert.equal(tel(G.lopenSvg(d, 'tempo', 600)), 3); assert.equal(tel(G.lopenSvg(d, 'hartslag', 600)), 2);
  for (const h of [G.lopenSvg(d, 'tempo', 600), G.lopenSvg(d, 'groei', 300), G.kalenderSvg(d, '2026-12-10', 500)]) assert.ok(!/NaN|undefined|Infinity|<b>/.test(h));
  assert.match(G.kalenderSvg(d, '2026-12-10', 500), /11 km gelopen/);
});
test('conditie: eigen opslag en herstelcijfers samen, per dag één punt', () => {
  mem['marathontracker.conditie'] = JSON.stringify({ days: [{ date: '2026-12-08', ctl: 40, atl: 50 }, { date: '2026-12-09', ctl: null, atl: 3 }] });
  mem['marathontracker.wellness'] = JSON.stringify({ days: [{ date: '2026-12-08', ctl: 41, atl: 50, hrv: 1 }, { date: '2026-12-10', ctl: 42, atl: 42 }] });
  const c = G.conditie('2026-10-12', '2026-12-10');
  assert.deepEqual(c, [{ date: '2026-12-08', ctl: 41, atl: 50 }, { date: '2026-12-10', ctl: 42, atl: 42 }]);
  assert.ok(!/NaN/.test(G.conditieSvg(c, 500))); assert.match(G.vormZin(-40), /rust/); assert.match(G.vormZin(12), /uitgerust/);
});
