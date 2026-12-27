// Draaien met: node --test tests/cadans.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { leesFit } from '../js/fit.js';
import { controle } from '../js/meting.js';
import { staplengte, vakjes, stukken, gemiddelde, perMaand, voeten, GROEPEN } from '../js/cadans.js';
import { vatSamen } from '../js/looptekst.js';
import { maak, lees, plan } from '../js/loopbackup.js';
import { bouw } from './hulp.mjs';

function loop({ sec = 1800, tempo = () => 341, extra = () => ({}), ...o } = {}) {
  const af = [0]; for (let i = 1; i <= sec; i++) af[i] = af[i - 1] + 1000 / tempo(i - 1);
  const f = leesFit(bouw({ sec, km: af[sec] / 1000, ...o, extra: (i) => ({ afstand: Math.round(af[i] * 100), snelheid: Math.round(1e6 / tempo(i)), cad: 85, deel: 0, ...extra(i) }) }));
  return { f, vak: vakjes(f.punten, controle(f.punten, f.pauzes)) };
}

test('5:41 per km bij 170 stappen is ongeveer 1,04 m', () => {
  assert.equal(staplengte(341, 170).toFixed(2), '1.04');
  const g = gemiddelde(stukken(loop().vak, 341));
  assert.equal(Math.round(g.stappen), 170); assert.ok(Math.abs(g.lengte - 1.035) < 0.001);
});
test('één voet wordt keer twee gedaan, twee voeten niet', () => {
  assert.equal(voeten(new Float32Array(100).fill(85)).factor, 2);
  assert.equal(voeten(new Float32Array(100).fill(170)).factor, 1);
  assert.equal(voeten(new Float32Array(100).fill(NaN)).factor, 0);
  assert.equal(Math.round(gemiddelde(stukken(loop({ extra: () => ({ cad: 170 }) }).vak, 341)).stappen), 170);
  assert.equal(gemiddelde(stukken(loop({ extra: () => ({ cad: 84, deel: 64 }) }).vak, 341)).stappen, 169);
});
test('alleen stukken binnen 5 seconden per km worden vergeleken', () => {
  assert.equal(stukken(loop({ tempo: () => 343 }).vak, 341).length, 15);
  assert.equal(stukken(loop({ tempo: () => 344 }).vak, 341).length, 0);
  const t = stukken(loop({ sec: 5400, tempo: (i) => 341 + 9 * Math.sin(i / 200) }).vak, 341).map((s) => s.tempo);
  assert.ok(t.length > 5); assert.ok(Math.max(...t) - Math.min(...t) <= 5);
});
test('een stuk met heel verschillend tempo telt niet, ook al klopt het gemiddelde', () => {
  assert.equal(stukken(loop({ tempo: (i) => (i % 60 < 30 ? 290 : 414) }).vak, 341).length, 0);
});
test('stops zitten nooit in een stuk', () => {
  const s = stukken(loop({ extra: (i) => (i >= 600 && i < 640 ? { snelheid: 0 } : {}) }).vak, 341);
  assert.ok(s.every((x) => x.van + 120 <= 600 || x.van >= 640)); assert.ok(s.length >= 12);
});
test('loopband: tempo en staplengte rekenen met de overgenomen afstand', () => {
  const { vak } = loop({ tempo: () => 375.1 });
  assert.equal(stukken(vak, 341).length, 0);
  assert.ok(Math.abs(gemiddelde(stukken(vak, 341, 1.1)).lengte - 1.035) < 0.002);
});
test('standaardgroepen', () => assert.deepEqual(GROEPEN.map((g) => g.tempo), [390, 360, 341]));
test('verandering per maand, en te weinig stukken geeft geen getal', () => {
  const s = (st, n) => Array.from({ length: n }, () => ({ stappen: st, lengte: staplengte(341, st), tempo: 341 }));
  const m = perMaand([{ date: '2026-10-03', stukken: s(156, 4) }, { date: '2026-11-03', stukken: s(200, 2) }, { date: '2026-12-01', stukken: s(158, 2) }, { date: '2026-12-08', stukken: s(162, 2) }]);
  assert.deepEqual(m.map((x) => [x.maand, x.genoeg, x.n]), [['2026-10', true, 4], ['2026-11', false, 2], ['2026-12', true, 4]]);
  assert.equal(m[2].dStappen, 4); assert.equal(m[2].tegen, '2026-10'); assert.equal(m[2].lopen, 2); assert.equal(m[0].dStappen, undefined);
});

const c = { stops: [], ontbreekt: 0, raar: 0, totaal: 5000, maten: { helften: [{ stijging: 10 }, { stijging: 12 }] } };
test('één zin per loop, met zekerheid die nooit hoog is', () => {
  const kan = { kan: true, drift: 6 };
  let r = vatSamen({ oordeel: kan, controle: c, anderen: [2, 3, 2, 3, 2] });
  assert.match(r.zin, /\+6%, hoger dan je gemiddelde van \+2,4%/); assert.equal(r.zeker, 'redelijk');
  assert.match(vatSamen({ oordeel: kan, controle: c, anderen: [5, 5, 5, 5, 6] }).zin, /ongeveer gelijk/);
  r = vatSamen({ oordeel: kan, controle: c, anderen: [2] });
  assert.match(r.zin, /te weinig andere/); assert.equal(r.zeker, 'laag');
  r = vatSamen({ oordeel: kan, controle: { ...c, stops: [{ van: 1000, tot: 1400 }] }, anderen: [2, 3, 2, 3, 2] });
  assert.equal(r.zeker, 'laag'); assert.match(r.reden, /stil/);
  r = vatSamen({ oordeel: { kan: false, code: 'kort' }, controle: c, cadans: { groep: 'marathon', stappen: 163, n: 6, anderen: [158, 157, 159] } });
  assert.match(r.zin, /^Op marathontempo zette je 163 stappen per minuut, meer dan je gemiddelde van 158/);
  assert.match(vatSamen({ oordeel: { kan: false, code: 'wissel' }, controle: c }).zin, /wisselde sterk/);
  for (const o of [kan, { kan: false, code: 'hs' }]) assert.equal((vatSamen({ oordeel: o, controle: c }).zin.match(/\.(\s|$)/g) || []).length, 1);
});

test('back-up: opslaan en terugzetten geeft precies dezelfde meetpunten', async () => {
  const { f } = loop({ hs: (i) => (i > 100 && i < 120 ? null : 140) });
  const b = await maak([{ ...f, actId: 'a', bron: 'fit' }], { temps: { a: 17.5, b: 900 }, grens: 350, groepen: { rustig: 390, duur: 360, marathon: 341 } });
  const r = await lees(b);
  assert.deepEqual(r.lopen[0].punten, f.punten); assert.equal(r.lopen[0].actId, 'a');
  assert.deepEqual(r.instellingen, { temps: { a: 17.5 }, grens: 350, groepen: { rustig: 390, duur: 360, marathon: 341 } });
  await assert.rejects(lees(new TextEncoder().encode('{"records":[]}')), /geen back-up/);
  await assert.rejects(lees(b.slice(0, 500)), /geen back-up/);
});
test('terugzetten overschrijft geen Garmin-bestand en geen loop die er niet is', () => {
  const l = (actId, bron) => ({ id: bron + actId, actId, bron });
  const r = plan([l('a', 'fit'), l('b', 'fit'), l('c', 'icu'), l('d', 'fit'), l('e', 'icu')], [l('a', 'fit'), l('b', 'icu'), l('c', 'icu')], (id) => id !== 'd');
  assert.deepEqual(r.terug.map((x) => x.actId), ['b', 'e']); assert.equal(r.al, 2); assert.equal(r.zonder, 1);
});
test('de loopanalyse schrijft nergens in lopen, schema of prognose', () => {
  for (const f of ['loopanalyse', 'meethaal', 'koppelfit', 'loopopslag', 'meting', 'drift', 'cadans', 'looptekst', 'loopbackup', 'fit']) {
    const s = fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /store\.(put|putMany|remove|seed|merge\w+|clearDirty|setMeta)\b/, f);
  }
});
