// Draaien met: node --test tests/loopanalyse.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { uitpakken, leesFit } from '../js/fit.js';
import { koppel } from '../js/koppelfit.js';
import { bouw, zip } from './hulp.mjs';

const loop = (o = {}) => ({ id: 'a', kind: 'act', category: 'run', date: '2026-11-08', time: '10:00', distanceKm: 10, ...o });
const een = (f, acts, b) => koppel([f], acts, b)[0];

test('leest start, zone, afstand en meetpunten', () => {
  const f = leesFit(bouw());
  assert.equal(f.date + ' ' + f.time, '2026-11-08 10:00');
  assert.equal(f.afstandM, 10000); assert.equal(f.binnen, false); assert.equal(f.duur, 60);
  assert.equal(f.punten.t.length, 61); assert.equal(f.punten.hs[5], 140); assert.equal(f.punten.cad[5], 85.5);
});
test('zomertijd komt uit het bestand', () => assert.equal(leesFit(bouw({ start: '2026-09-06T22:30:00Z', zone: 2 })).date, '2026-09-07'));
test('leest de andere bytevolgorde en extra velden van apps', () => {
  assert.equal(leesFit(bouw({ bigEndian: true })).afstandM, 10000);
  assert.equal(leesFit(bouw({ ontwikkelaar: true })).punten.hs[60], 140);
});
test('ontbrekende hartslag blijft leeg en wordt niet ingevuld', () => {
  const f = leesFit(bouw({ hs: (i) => (i >= 20 && i < 30 ? null : 140) }));
  assert.equal([...f.punten.hs].filter(Number.isNaN).length, 10);
  assert.ok(Number.isNaN(f.punten.temp[0]));
});
test('stops worden onthouden', () => assert.deepEqual(leesFit(bouw({ stops: [[20, 35]] })).pauzes, [[20, 35]]));
test('loopband: afstand van het bestand en van de meetpunten apart', () => {
  const f = leesFit(bouw({ sub: 1, km: 10.3, extra: (i) => ({ afstand: 15760 * i }) }));
  assert.equal(f.binnen, true); assert.equal(f.afstandM, 10300); assert.equal(f.puntenM, 9456);
});
test('beschadigd, afgebroken of ander bestand geeft een duidelijke fout', async () => {
  const b = bouw(); b[200] ^= 1;
  assert.throws(() => leesFit(b), /beschadigd/);
  assert.throws(() => leesFit(bouw().slice(0, 300)), /niet compleet/);
  assert.throws(() => leesFit(bouw({ soort: 6 })), /geen training/);
  await assert.rejects(uitpakken('a.csv', new TextEncoder().encode('Datum;Afstand;Tijd')), /geen FIT-bestand/);
});
test('zip met twee lopen, ingepakt en niet ingepakt', async () => {
  for (const inpakken of [true, false]) {
    const z = zip([['1.fit', bouw()], ['lees.txt', new Uint8Array(5)], ['2.FIT', bouw({ km: 5 })]], { inpakken });
    const d = await uitpakken('x.zip', z);
    assert.deepEqual(d.map((x) => leesFit(x.bytes).afstandM), [10000, 5000]);
  }
  await assert.rejects(uitpakken('x.zip', zip([['a.txt', new Uint8Array(3)]])), /geen FIT-bestand in/);
});

test('koppelt op datum, tijd en afstand', () => assert.equal(een(leesFit(bouw()), [loop()]).act.id, 'a'));
test('twee lopen op één dag gaan naar de juiste', () => {
  const acts = [loop({ id: 'x', time: '12:24', distanceKm: 6.91 }), loop({ id: 'y', time: '13:07', distanceKm: 5.6 })];
  const f = [leesFit(bouw({ start: '2026-11-08T12:07:10Z', km: 5.6 })), leesFit(bouw({ start: '2026-11-08T11:24:50Z', km: 6.91 }))];
  assert.deepEqual(koppel(f, acts).map((r) => r.act.id), ['y', 'x']);
});
test('twijfel wordt nooit vanzelf gekoppeld', () => {
  const f = leesFit(bouw());
  assert.match(een(f, [loop({ distanceKm: 12 })]).reden, /afstand is anders/);
  assert.match(een(f, [loop({ time: '' })]).reden, /starttijd ontbreekt/);
  assert.match(een(f, [loop({ time: '18:00', distanceKm: 5 })]).reden, /passen niet/);
  const leeg = een(f, []);
  assert.equal(leeg.status, 'kies'); assert.equal(leeg.opties.length, 0);
});
test('hetzelfde bestand twee keer geeft geen dubbele', () => {
  const f = leesFit(bouw());
  assert.deepEqual(koppel([f, f], [loop()]).map((r) => r.status), ['gekoppeld', 'dubbel']);
  assert.equal(een(f, [loop()], [{ id: f.id, actId: 'a' }]).status, 'al');
  assert.equal(een(f, [loop()], [{ id: 'fit-ander', actId: 'a' }]).status, 'bezet');
});
test('na het wissen van een loop kan het bestand opnieuw gekoppeld worden', () => {
  const f = leesFit(bouw());
  assert.equal(een(f, [loop({ deleted: true }), loop({ id: 'b' })], [{ id: f.id, actId: 'a' }]).act.id, 'b');
});
test('te oud, te kort en geen hardlopen worden overgeslagen', () => {
  assert.equal(een(leesFit(bouw({ start: '2026-07-31T09:00:00Z', zone: 2 })), [loop()]).status, 'oud');
  assert.equal(een(leesFit(bouw({ start: '2026-07-31T22:30:00Z', zone: 2 })), []).status, 'kies');
  assert.equal(een(leesFit(bouw({ km: 1.99 })), [loop()]).status, 'kort');
  assert.equal(een(leesFit(bouw({ sport: 2 })), [loop()]).status, 'geenloop');
});
test('koppelen verandert niets aan de lopen', () => {
  const acts = [loop(), loop({ id: 'b', time: '' })], voor = JSON.stringify(acts);
  koppel([leesFit(bouw())], acts);
  assert.equal(JSON.stringify(acts), voor);
});
