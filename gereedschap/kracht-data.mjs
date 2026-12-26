// Zet de 3D-bestanden van de krachtoefeningen klaar in kracht/ (alleen wat de selectie nodig heeft).
// Gebruik: node gereedschap/kracht-data.mjs <map van talktofit-3d-exercises>
// De speler js/kracht-speler.js is web/src/player/index.ts uit dezelfde map, met three.js gebundeld door esbuild (--bundle --minify --format=esm).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const bron = join(process.argv[2], 'data');
const doel = join(app, 'kracht');
const { OEFENINGEN } = await import(pathToFileURL(join(app, 'js', 'oefeningen.js')).href);
const catalogus = new Map(JSON.parse(readFileSync(join(bron, 'catalog.json'), 'utf8')).map((e) => [e.id, e]));
const nodig = new Set(['skins/male.jpg', 'equipment/gym3d-LICENSE.txt']);

for (const o of OEFENINGEN) {
  const c = catalogus.get(o.id);
  if (!c) throw new Error('Onbekende oefening: ' + o.id);
  // De spieren en fouten moeten in dezelfde volgorde staan als in het bewegingsbestand.
  const klopt = o.spieren.length === c.muscles.length && c.muscles.every((m, i) => m.name === o.spieren[i][0] && m.share === o.spieren[i][1])
    && o.fouten.length === c.mistakes.length && c.mistakes.every((m, i) => m.id === o.fouten[i][0] && m.region === o.fouten[i][1]);
  if (!klopt) throw new Error('Spieren of fouten kloppen niet: ' + o.id);
  const clip = `clips/${o.id}-male.bin`;
  nodig.add(clip);
  const buf = readFileSync(join(bron, clip));
  const h = JSON.parse(buf.subarray(8, buf.readUInt32LE(4)).toString('utf8'));
  nodig.add(`rigs/${h.rig}.bin`).add(`rigs/${h.rig}.json`);
  for (const n of [h.prop, h.stationary, ...(h.pieces || []).map((p) => p[0]), ...(h.rigid || [])]) {
    if (n) nodig.add(`equipment/${n}.bin`).add(`equipment/${n}.json`);
  }
}

rmSync(doel, { recursive: true, force: true });
let totaal = 0;
for (const f of nodig) {
  mkdirSync(dirname(join(doel, f)), { recursive: true });
  copyFileSync(join(bron, f), join(doel, f));
  totaal += statSync(join(doel, f)).size;
}
copyFileSync(join(process.argv[2], 'LICENSE'), join(doel, 'LICENSE.txt'));
writeFileSync(join(doel, 'BRON.txt'), 'Oefeningen, model en speler: https://github.com/cihataykas/talktofit-3d-exercises (MIT, zie LICENSE.txt)\nFitnessapparaten: https://github.com/devteamdrew/gym3d (MIT, zie equipment/gym3d-LICENSE.txt)\n3D-weergave: three.js (MIT)\n');
// Lijst voor 'offline bewaren' in de app.
writeFileSync(join(doel, 'bestanden.json'), JSON.stringify({ bytes: totaal, bestanden: [...nodig].filter((f) => !f.endsWith('.txt')).sort() }));
console.log(`${OEFENINGEN.length} oefeningen, ${nodig.size} bestanden, ${(totaal / 1e6).toFixed(1)} MB`);
