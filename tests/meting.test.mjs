// Draaien met: node --test tests/meting.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { leesFit } from '../js/fit.js';
import { controle, schaal, uitStreams } from '../js/meting.js';
import { bouw } from './hulp.mjs';

const kijk = (o) => { const f = leesFit(bouw({ sec: 1200, km: 3.5, ...o })); return { f, c: controle(f.punten, f.pauzes) }; };
const echt = (c) => c.stops.filter((s) => !s.rand);

test('gewone loop: niets te melden', () => {
  const { c } = kijk({ hs: (i) => 120 + Math.min(25, Math.floor(i / 8)) });
  assert.equal(c.ontbreekt, 0); assert.equal(c.uitschieters.length, 0); assert.equal(c.stops.length, 0);
  assert.equal(c.teVeel, false); assert.equal(c.geenHs, false);
});
test('ontbrekende hartslag wordt geteld en niet ingevuld', () => {
  const { f, c } = kijk({ hs: (i) => (i >= 300 && i < 345 ? null : 140) });
  assert.equal(c.ontbreekt, 45); assert.equal(c.teVeel, false);
  assert.ok(Number.isNaN(f.punten.hs[320])); assert.equal(c.hsOk[320], 0); assert.equal(c.hsOk[299], 1);
});
test('korte uitschieter wordt gevonden met plek en waarde', () => {
  const { c } = kijk({ hs: (i) => (i >= 600 && i < 608 ? 185 : 140) });
  assert.deepEqual(c.uitschieters, [{ van: 600, tot: 608, hs: 185, normaal: 140 }]);
  assert.equal(c.raar, 8); assert.equal(c.hsOk[604], 0); assert.equal(c.hsOk[608], 1);
});
test('uitschieter naar beneden ook', () => assert.equal(kijk({ hs: (i) => (i >= 600 && i < 605 ? 80 : 140) }).c.uitschieters[0].hs, 80));
test('snelle stijging bij een interval is geen uitschieter', () => {
  const { c } = kijk({ hs: (i) => { const k = i % 300; return Math.round(k < 45 ? 130 + k * 0.8 : k < 180 ? 166 : Math.max(130, 166 - (k - 180) * 0.6)); } });
  assert.equal(c.uitschieters.length, 0);
});
test('meer dan 10% weg is te veel', () => {
  assert.equal(kijk({ hs: (i) => (i < 110 ? null : 140) }).c.teVeel, false);
  assert.equal(kijk({ hs: (i) => (i < 130 ? null : 140) }).c.teVeel, true);
});
test('loop zonder hartslag', () => assert.equal(kijk({ hs: () => null }).c.geenHs, true));
test('stilstaan, pauzeknop en gat in de opname zijn stops', () => {
  const { c } = kijk({ extra: (i) => ({ ...(i >= 200 && i < 230 ? { snelheid: 0 } : {}), ...(i > 500 && i < 540 ? { weg: true } : {}) }), stops: [[800, 860]] });
  assert.deepEqual(echt(c).map((s) => [s.van, s.tot]), [[200, 230], [500, 540], [800, 860]]);
  assert.equal(c.inStop[210], 1); assert.equal(c.inStop[230], 0);
});
test('pauzeknop en gat op dezelfde plek zijn samen één stop', () => {
  assert.equal(echt(kijk({ extra: (i) => (i > 500 && i < 540 ? { weg: true } : {}), stops: [[501, 540]] }).c).length, 1);
});
test('even inhouden is geen stop, en stilstaan bij het starten ook niet', () => {
  assert.equal(echt(kijk({ extra: (i) => (i >= 200 && i < 206 ? { snelheid: 0 } : {}) }).c).length, 0);
  assert.equal(echt(kijk({ extra: (i) => (i < 20 ? { snelheid: 0 } : {}) }).c).length, 0);
});
test('hartslag die tijdens een stop ontbreekt telt niet als gemis', () => {
  assert.equal(kijk({ hs: (i) => (i >= 200 && i < 230 ? null : 140), extra: (i) => (i >= 200 && i < 230 ? { snelheid: 0 } : {}) }).c.ontbreekt, 0);
});
test('loopband rekent om naar de overgenomen afstand, buiten niet', () => {
  const s = schaal({ indoor: true, distanceKm: 10.3 }, { puntenM: 9456, binnen: true });
  assert.equal(s.f.toFixed(4), '1.0893'); assert.equal(s.raar, false);
  assert.equal(schaal({ indoor: false, distanceKm: 10.3 }, { puntenM: 9456 }).f, 1);
  assert.equal(schaal({ indoor: true, distanceKm: 10.3 }, { puntenM: 5000 }).raar, true);
});
test('meetpunten uit Intervals.icu krijgen dezelfde vorm', () => {
  const act = { id: 'a', date: '2026-11-08', time: '10:00', distanceKm: 3, indoor: true, durationSec: 1000 };
  const time = Array.from({ length: 1000 }, (_, i) => i + 5);
  const m = uitStreams(act, 'icu-i1', { time, distance: time.map((x) => (x - 5) * 2.8), hr: time.map((_, i) => (i === 50 ? null : i === 51 ? 0 : 140)), speed: time.map(() => 2.8), alt: null, cad: null });
  assert.equal(m.punten.t[0], 0); assert.equal(m.id, 'icu-i1');
  assert.equal(controle(m.punten, m.pauzes).ontbreekt, 2);
  assert.ok(Number.isNaN(m.punten.hoogte[3]));
  assert.equal(uitStreams(act, 'icu-i1', { time: null }), null);
});
