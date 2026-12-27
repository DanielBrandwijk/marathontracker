// Draaien met: node --test tests/drift.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { leesFit } from '../js/fit.js';
import { meet, oordeel, verloop, driftVan } from '../js/drift.js';
import { bouw } from './hulp.mjs';

// tempo(i) in seconden per km; bouwt daar de afstand bij.
function loop({ sec = 4800, tempo = () => 380, hs = () => 140, extra = () => ({}), ...o } = {}) {
  const af = [0]; for (let i = 1; i <= sec; i++) af[i] = af[i - 1] + 1000 / tempo(i - 1);
  const f = leesFit(bouw({ sec, km: af[sec] / 1000, hs, ...o, extra: (i) => ({ afstand: Math.round(af[i] * 100), snelheid: Math.round(1e6 / tempo(i)), ...extra(i) }) }));
  return { f, c: meet(f.punten, f.pauzes) };
}
const act = { type: 'Lange duurloop' };
const helft = 600 + 4200 / 2;

test('gelijk tempo, hartslag van 140 naar 147 is 5,0% drift', () => {
  assert.equal(driftVan({ v: 3, hs: 140 }, { v: 3, hs: 147 }).toFixed(1), '5.0');
  const { c } = loop({ hs: (i) => (i < helft ? 140 : 147) }), o = oordeel(act, c);
  assert.equal(o.kan, true); assert.equal(o.drift.toFixed(1), '5.0'); assert.equal(Math.round(o.tempo), 380);
});
test('geen verandering is 0%', () => assert.equal(Math.abs(oordeel(act, loop().c).drift).toFixed(1), '0.0'));
test('de eerste 10 minuten tellen niet mee', () => {
  const { c } = loop({ hs: (i) => (i < 600 ? 90 + Math.floor(i / 12) : 140), tempo: (i) => (i < 600 ? 480 : 380) });
  assert.equal(Math.abs(oordeel(act, c).drift).toFixed(1), '0.0');
});
test('stops tellen niet mee', () => {
  const stil = (i) => i >= 1500 && i < 1680;
  const { c } = loop({ sec: 5000, tempo: (i) => (stil(i) ? 1e7 : 380), hs: (i) => (stil(i) ? 100 : 140) }), o = oordeel(act, c);
  assert.equal(o.kan, true); assert.ok(Math.abs(o.drift) < 0.1, String(o.drift)); assert.equal(Math.round(o.tempo), 380);
});
test('een stop telt niet mee voor de 60 minuten', () => {
  const { c } = loop({ sec: 3700, tempo: (i) => (i >= 1500 && i < 1700 ? 1e7 : 380) });
  assert.equal(oordeel(act, c).code, 'kort');
  assert.equal(oordeel(act, loop({ sec: 3600 }).c).kan, true);
});
test('korte uitschieters veranderen de drift niet', () => {
  const { c } = loop({ hs: (i) => (i >= 4000 && i < 4012 ? 200 : 140) });
  assert.equal(Math.abs(oordeel(act, c).drift).toFixed(2), '0.00');
});
test('intervallen en een blok marathontempo vallen af met uitleg', () => {
  const lang = loop({ tempo: (i) => (i > 900 && i % 360 < 180 ? 300 : 400) });
  const kort = loop({ tempo: (i) => (i > 900 && i % 120 < 60 ? 310 : 400) });
  const blok = loop({ sec: 5400, tempo: (i) => (i > 3000 && i < 4800 ? 341 : 390) });
  for (const x of [lang, kort, blok]) { const o = oordeel(act, x.c); assert.equal(o.code, 'wissel'); assert.match(o.reden, /tempo wisselde/); }
});
test('kleine schommelingen in het tempo mogen', () => assert.equal(oordeel(act, loop({ tempo: (i) => 380 + 12 * Math.sin(i / 90) }).c).kan, true));
test('te snel valt af, en de grens is aan te passen', () => {
  const { c } = loop({ tempo: () => 346 });
  assert.equal(oordeel(act, c).code, 'snel'); assert.equal(oordeel(act, c, 1, 340).kan, true);
});
test('zonder of met te weinig hartslag komt er geen getal', () => {
  assert.equal(oordeel(act, loop({ hs: () => null }).c).code, 'hs');
  assert.equal(oordeel(act, loop({ hs: (i) => (i > 3000 && i < 3700 ? null : 140) }).c).code, 'hs');
  // Onder de 10% van de hele loop, maar te veel van één helft.
  assert.equal(oordeel(act, loop({ hs: (i) => (i > 3000 && i < 3470 ? null : 140) }).c).code, 'hs');
});
test('loopband: omrekenen verandert het tempo, niet de drift', () => {
  const { c } = loop({ tempo: () => 400, hs: (i) => (i < helft ? 140 : 147) });
  assert.equal(oordeel(act, c, 1.1).drift, oordeel(act, c).drift);
  assert.equal(Math.round(oordeel(act, c, 1.1).tempo), 364);
  assert.equal(oordeel(act, c, 1.2).code, 'snel');
});
test('verloop geeft meters per hartslag', () => {
  const v = verloop(loop({ tempo: () => 360 }).f.punten, []);
  assert.equal(v.length, 40); assert.equal(v[10].slag.toFixed(2), (1000 / 360 * 60 / 140).toFixed(2));
});
