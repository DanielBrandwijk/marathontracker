// Leest FIT-bestanden van Garmin (ook als ze in een zip zitten). Alles gebeurt op het toestel zelf.
// Plaatsgegevens (gps) worden bewust niet overgenomen.
const EPOCH = 631065600; // 31-12-1989 00:00 UTC, het begin van de FIT-tijd
const MAX = 60 * 1024 * 1024;
const fout = (t) => new Error(t);

// ---------- zip ----------
/** Geeft de FIT-bestanden uit een zip, of het bestand zelf als het al een FIT-bestand is: [{ naam, bytes }]. */
export async function uitpakken(naam, buf) {
  const b = new Uint8Array(buf);
  if (b.length > MAX) throw fout('Het bestand is te groot.');
  if (isFit(b)) return [{ naam, bytes: b }];
  if (!(b[0] === 0x50 && b[1] === 0x4b)) throw fout('Dit is geen FIT-bestand en geen zip.');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw fout('De zip is beschadigd.');
  const uit = [];
  try {
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n > 0; n--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw fout('De zip is beschadigd.');
      const vlag = v.getUint16(p + 8, true), manier = v.getUint16(p + 10, true), klein = v.getUint32(p + 20, true), groot = v.getUint32(p + 24, true);
      const nl = v.getUint16(p + 28, true), kop = v.getUint32(p + 42, true);
      const item = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (!/\.fit$/i.test(item)) continue;
      if (vlag & 1) throw fout('De zip heeft een wachtwoord.');
      if (groot > MAX) throw fout('Het bestand in de zip is te groot.');
      const van = kop + 30 + v.getUint16(kop + 26, true) + v.getUint16(kop + 28, true);
      const deel = b.subarray(van, van + klein);
      if (manier !== 0 && manier !== 8) throw fout('Deze soort zip kan de app niet lezen.');
      uit.push({ naam: item, bytes: manier ? await inflate(deel) : deel });
    }
  } catch (err) { throw err instanceof RangeError || err instanceof TypeError ? fout('De zip is beschadigd.') : err; }
  if (!uit.length) throw fout('Er zit geen FIT-bestand in deze zip.');
  return uit;
}
async function inflate(deel) {
  const s = new Blob([deel]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const isFit = (b) => b.length > 14 && b[8] === 0x2e && b[9] === 0x46 && b[10] === 0x49 && b[11] === 0x54;

// ---------- FIT ----------
const CRC = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
export function crc(b, van = 0, tot = b.length) {
  let c = 0;
  for (let i = van; i < tot; i++) {
    let t = CRC[c & 15]; c = (c >> 4) & 0x0fff; c = c ^ t ^ CRC[b[i] & 15];
    t = CRC[c & 15]; c = (c >> 4) & 0x0fff; c = c ^ t ^ CRC[(b[i] >> 4) & 15];
  }
  return c;
}
// Basistype → [grootte, lezer, waarde die "ontbreekt" betekent]
const SOORT = {
  0x00: [1, 'getUint8', 0xff], 0x01: [1, 'getInt8', 0x7f], 0x02: [1, 'getUint8', 0xff], 0x0a: [1, 'getUint8', 0], 0x0d: [1, 'getUint8', 0xff],
  0x83: [2, 'getInt16', 0x7fff], 0x84: [2, 'getUint16', 0xffff], 0x8b: [2, 'getUint16', 0],
  0x85: [4, 'getInt32', 0x7fffffff], 0x86: [4, 'getUint32', 0xffffffff], 0x8c: [4, 'getUint32', 0]
};
// Alleen deze berichten en velden zijn nodig; de rest slaan we over.
const NODIG = {
  0: { 0: 'soort' },
  18: { 2: 'start', 5: 'sport', 6: 'sub', 7: 'verstreken', 8: 'duur', 9: 'afstand', 10: 'cycli', 16: 'hsGem', 17: 'hsMax', 22: 'stijging', 23: 'daling' },
  20: { 253: 'tijd', 2: 'hoogte', 3: 'hs', 4: 'cad', 5: 'afstand', 6: 'snelheid', 13: 'temp', 53: 'cadDeel', 73: 'snelheid2', 78: 'hoogte2' },
  21: { 253: 'tijd', 0: 'wat', 1: 'actie' },
  34: { 253: 'tijd', 5: 'lokaal' }
};
function berichten(b) {
  if (!isFit(b)) throw fout('Dit is geen FIT-bestand.');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const kop = b[0], eind = kop + v.getUint32(4, true);
  if (eind + 2 > b.length) throw fout('Het bestand is niet compleet.');
  if (crc(b, 0, eind) !== v.getUint16(eind, true)) throw fout('Het bestand is beschadigd.');
  const uit = { 0: [], 18: [], 20: [], 21: [], 34: [] }, defs = [];
  let p = kop, laatste = 0;
  while (p < eind) {
    const h = b[p++];
    let l, tijd = null;
    if (h & 0x80) { // korte tijd in de kop
      l = (h >> 5) & 3; const o = h & 31;
      laatste = laatste - (laatste % 32) + o + (o < laatste % 32 ? 32 : 0); tijd = laatste;
    } else {
      l = h & 15;
      if (h & 0x40) {
        const le = b[p + 1] === 0, nr = v.getUint16(p + 2, le), velden = [];
        let n = b[p + 4], extra = 0; p += 5;
        for (; n > 0; n--, p += 3) velden.push([b[p], b[p + 1], b[p + 2]]);
        if (h & 0x20) for (n = b[p++]; n > 0; n--, p += 3) extra += b[p + 1];
        defs[l] = { le, nr, velden, extra };
        continue;
      }
    }
    const d = defs[l];
    if (!d) throw fout('Het bestand is beschadigd.');
    const wil = NODIG[d.nr], m = wil ? {} : null;
    for (const [nr, groot, soort] of d.velden) {
      const naam = wil && wil[nr], s = SOORT[soort];
      if ((naam || nr === 253) && s && groot >= s[0]) {
        const w = v[s[1]](p, d.le);
        if (w !== s[2]) { if (nr === 253) laatste = w; if (naam) m[naam] = w; }
      }
      p += groot;
    }
    p += d.extra;
    if (!m) continue;
    if (tijd != null) m.tijd = tijd;
    uit[d.nr].push(m);
  }
  return uit;
}

/** Leest één loop uit een FIT-bestand. Ontbrekende waarden zijn NaN en worden nergens ingevuld. */
export function leesFit(bytes) {
  let b;
  try { b = berichten(bytes); } catch (e) { throw e instanceof RangeError ? fout('Het bestand is beschadigd.') : e; }
  if (b[0].length && b[0][0].soort != null && b[0][0].soort !== 4) throw fout('Dit bestand bevat geen training.');
  if (!b[18].length) throw fout('Dit bestand bevat geen training.');
  const s = b[18].find((x) => x.sport === 1);
  if (!s) return { loop: false };
  if (s.start == null) throw fout('De starttijd ontbreekt in dit bestand.');
  const start = (s.start + EPOCH) * 1000, totS = s.start + (s.verstreken ?? Infinity) / 1000 + 5;
  // De klok van het horloge staat in het bestand; anders geldt de tijdzone van dit toestel.
  const a = b[34][0];
  const zone = a && a.lokaal != null && a.tijd != null ? Math.round((a.lokaal - a.tijd) / 900) * 15 : -new Date(start).getTimezoneOffset();
  const lokaal = new Date(start + zone * 60000).toISOString();

  const r = [];
  let vorige = -1;
  for (const x of b[20]) if (x.tijd >= s.start && x.tijd <= totS && x.tijd > vorige) { r.push(x); vorige = x.tijd; }
  if (r.length < 10) throw fout('Dit bestand heeft geen meetpunten.');
  const kolom = (f) => Float32Array.from(r, (x) => { const w = f(x); return w == null ? NaN : w; });
  const hoogte = (x) => x.hoogte2 ?? x.hoogte, snel = (x) => x.snelheid2 ?? x.snelheid;
  const punten = {
    t: kolom((x) => x.tijd - s.start),
    afstand: kolom((x) => (x.afstand == null ? null : x.afstand / 100)),
    hs: kolom((x) => x.hs),
    snelheid: kolom((x) => (snel(x) == null ? null : snel(x) / 1000)),
    hoogte: kolom((x) => (hoogte(x) == null ? null : hoogte(x) / 5 - 500)),
    cad: kolom((x) => (x.cad == null ? null : x.cad + (x.cadDeel || 0) / 128)), // één voet, zoals in het bestand
    temp: kolom((x) => x.temp)
  };
  const afst = punten.afstand.filter((x) => !Number.isNaN(x)), eindM = afst.length ? afst[afst.length - 1] : 0;
  const pauzes = [];
  let stil = null;
  for (const e of b[21]) {
    if (e.wat !== 0 || e.tijd == null || e.tijd < s.start || e.tijd > totS) continue;
    if (e.actie === 0) { if (stil != null && e.tijd > stil) pauzes.push([stil - s.start, e.tijd - s.start]); stil = null; }
    else if ((e.actie === 1 || e.actie === 4) && stil == null) stil = e.tijd;
  }
  return {
    loop: true, id: 'fit-' + s.start, start, date: lokaal.slice(0, 10), time: lokaal.slice(11, 16),
    binnen: s.sub === 1 || s.sub === 45, afstandM: s.afstand != null ? s.afstand / 100 : eindM, puntenM: eindM,
    duur: s.duur != null ? s.duur / 1000 : null, cycli: s.cycli ?? null, hsGem: s.hsGem ?? null, hsMax: s.hsMax ?? null,
    stijging: s.stijging ?? null, daling: s.daling ?? null, pauzes, punten
  };
}
