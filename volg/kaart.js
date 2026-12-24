// Kaart (MapLibre met OpenFreeMap) en het bewaren van kaartstukjes voor offline gebruik.
/* global maplibregl */
const STIJL = 'https://tiles.openfreemap.org/styles/liberty';
const TEGELS = 'https://tiles.openfreemap.org/planet';
const LA = 'hardlopen-kaart';
const KLEUR = { route: '#FF6B1A', rand: '#0B1F3A' };

const lade = () => (self.caches ? caches.open(LA) : Promise.resolve(null));
// De tegels hebben een versiedatum in het adres; die laten we weg, zodat een bewaard stuk blijft werken.
const sleutel = (u) => u.replace(/\/planet\/[^/]+\/(\d+\/\d+\/\d+)/, '/planet/$1');
const vast = (u) => /\/(fonts|sprites|styles|natural_earth)\//.test(u);

async function haal(u, signaal, bewaar) {
  const la = await lade().catch(() => null);
  const k = sleutel(u);
  const er = la && await la.match(k);
  if (er) return er;
  const r = await fetch(u, { signal: signaal });
  if (!r.ok) throw new Error('Kaart: ' + r.status);
  if (la && (bewaar || vast(u))) await la.put(k, r.clone()).catch(() => {});
  return r;
}
let klaar = false;
function protocol() {
  if (klaar) return; klaar = true;
  maplibregl.addProtocol('bw', async (p, ctl) => {
    const r = await haal(p.url.replace(/^bw:\/\//, 'https://'), ctl.signal);
    return { data: p.type === 'json' ? await r.json() : await r.arrayBuffer() };
  });
}
/** Eerst het netwerk, zonder verbinding de bewaarde versie. */
async function json(u) {
  const la = await lade().catch(() => null);
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!r.ok) throw new Error(r.status);
    if (la) await la.put(u, r.clone()).catch(() => {});
    return await r.json();
  } catch (e) {
    const er = la && await la.match(u);
    if (er) return er.json();
    throw new Error('De kaart kan niet laden zonder internet.');
  }
}
const bw = (u) => u.replace(/^https:\/\//, 'bw://');
async function stijl() {
  const [s, t] = await Promise.all([json(STIJL), json(TEGELS)]);
  for (const b of Object.values(s.sources)) {
    if (b.url === TEGELS) { delete b.url; b.tiles = t.tiles.map(bw); b.minzoom = t.minzoom; b.maxzoom = t.maxzoom; b.attribution = t.attribution; }
    else if (b.tiles) b.tiles = b.tiles.map(bw);
  }
  s.glyphs = bw(s.glyphs); s.sprite = bw(s.sprite);
  return s;
}

const leeg = { type: 'FeatureCollection', features: [] };
export async function maakKaart(el, { centrum = [51.87, 4.93], zoom = 10 } = {}) {
  protocol();
  const map = new maplibregl.Map({ container: el, style: await stijl(), center: [centrum[1], centrum[0]], zoom,
    attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  await new Promise((ok, fout) => { map.once('load', ok); setTimeout(() => (map.isStyleLoaded() ? ok() : fout(new Error('De kaart laadt niet.'))), 20000); });
  // Attributie ingeklapt beginnen (blijft bereikbaar via het i-knopje).
  el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  return map;
}
/** stukken: lijst van lijnen, elke lijn [[lat, lon], ...]. */
export function lijn(map, id, stukken, { kleur = KLEUR.route, breedte = 5, rand = true, streep = null } = {}) {
  const data = { type: 'FeatureCollection', features: stukken.filter((s) => s.length > 1).map((s) => ({
    type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: s.map((q) => [q[1], q[0]]) } })) };
  if (map.getSource(id)) { map.getSource(id).setData(data); return; }
  map.addSource(id, { type: 'geojson', data });
  const layout = { 'line-join': 'round', 'line-cap': 'round' };
  if (rand) map.addLayer({ id: id + '-rand', type: 'line', source: id, layout, paint: { 'line-color': KLEUR.rand, 'line-width': breedte + 3, 'line-opacity': 0.85 } });
  map.addLayer({ id, type: 'line', source: id, layout, paint: { 'line-color': kleur, 'line-width': breedte, ...(streep ? { 'line-dasharray': streep } : {}) } });
}
export function wisLijn(map, id) { map.getSource(id)?.setData(leeg); }

export function speld(map, lat, lon, { tekst = '', soort = '', titel = '' } = {}) {
  const el = document.createElement('div');
  el.className = 'speld ' + soort; el.textContent = tekst; if (titel) el.title = titel;
  return new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
}
export function passend(map, punten, marge = 36) {
  if (!punten.length) return;
  const b = new maplibregl.LngLatBounds();
  punten.forEach((q) => b.extend([q[1], q[0]]));
  map.fitBounds(b, { padding: marge, maxZoom: 15, duration: 0 });
}

// ---------- offline ----------
function tegelsRond(p) {
  const set = new Set();
  for (let z = 8; z <= 14; z++) {
    const n = 2 ** z;
    for (const q of p) {
      const x = (q[1] + 180) / 360 * n, r = q[0] * Math.PI / 180;
      const y = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n;
      // Ook de buurtegel als de route dicht bij de rand loopt.
      for (const dx of [-0.35, 0.35]) for (const dy of [-0.35, 0.35]) set.add(`${z}/${Math.floor(x + dx)}/${Math.floor(y + dy)}`);
    }
  }
  return [...set];
}
/** Bewaart de kaart rond een route. p moet punten hebben die niet ver uit elkaar liggen. */
export async function bewaarKaart(p, meld = () => {}) {
  if (!self.caches) throw new Error('Offline bewaren kan hier niet.');
  const [s, t] = await Promise.all([json(STIJL), json(TEGELS)]);
  const lijst = tegelsRond(p).map((k) => t.tiles[0].replace('{z}/{x}/{y}', k));
  // Lettertypen voor plaatsnamen en de pictogrammen.
  const fonts = new Set();
  s.layers.forEach((l) => { const f = l.layout && l.layout['text-font']; if (Array.isArray(f) && typeof f[0] === 'string') fonts.add(f.join(',')); });
  fonts.forEach((f) => ['0-255', '256-511'].forEach((r) => lijst.push(s.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', r))));
  ['.json', '.png', '@2x.json', '@2x.png'].forEach((x) => lijst.push(s.sprite + x));
  let n = 0, mis = 0;
  const rij = lijst.slice();
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (rij.length) {
      const u = rij.pop();
      try { await haal(u, undefined, true); } catch (e) { mis++; }
      meld(++n, lijst.length);
    }
  }));
  if (mis > lijst.length * 0.05) throw new Error('De kaart is niet helemaal bewaard. Probeer het nog eens met goed internet.');
  return lijst.length;
}
