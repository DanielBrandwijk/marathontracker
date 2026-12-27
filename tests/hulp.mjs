// Maakt verzonnen FIT- en zip-bestanden voor de tests. Er zitten geen echte lopen in.
import { deflateRawSync } from 'node:zlib';
import { crc } from '../js/fit.js';
const EPOCH = 631065600;
export const fitTijd = (iso) => Date.parse(iso) / 1000 - EPOCH;

const G = { 0: 1, 2: 1, 0x84: 2, 0x86: 4 }, LEEG = { 0: 255, 2: 255, 0x84: 65535, 0x86: 4294967295 };
export function bouw({ start = '2026-11-08T09:00:00Z', sport = 1, sub = 0, km = 10, sec = 60, zone = 1, soort = 4, hs = () => 140, extra = () => ({}), stops = [], bigEndian = false, ontwikkelaar = false } = {}) {
  const s0 = fitTijd(start), uit = [], le = !bigEndian;
  const getal = (w, t) => {
    const n = G[t], b = new Uint8Array(n), v = new DataView(b.buffer);
    if (n === 1) v.setUint8(0, w); else if (n === 2) v.setUint16(0, w, le); else v.setUint32(0, w, le);
    return [...b];
  };
  const def = (l, nr, velden, dev) => uit.push(0x40 | (dev ? 0x20 : 0) | l, 0, le ? 0 : 1, ...getal(nr, 0x84), velden.length, ...velden.flatMap(([n, t]) => [n, G[t], t]), ...(dev ? [1, 0, 3, 0] : []));
  const rij = (l, velden, w, dev) => uit.push(l, ...velden.flatMap(([, t], i) => getal(w[i] ?? LEEG[t], t)), ...(dev ? [9, 9, 9] : []));
  const F0 = [[0, 0]], F18 = [[2, 0x86], [5, 0], [6, 0], [7, 0x86], [8, 0x86], [9, 0x86], [10, 0x86]], F21 = [[253, 0x86], [0, 0], [1, 0]], F34 = [[253, 0x86], [5, 0x86]];
  const F20 = [[253, 0x86], [3, 2], [5, 0x86], [73, 0x86], [4, 2], [53, 2]];
  def(0, 0, F0); rij(0, F0, [soort]);
  def(1, 20, F20, ontwikkelaar);
  for (let i = 0; i <= sec; i++) {
    const x = { hs: hs(i), afstand: Math.round(km * 1e5 * i / sec), snelheid: Math.round(km * 1e6 / sec), cad: 85, deel: 64, ...extra(i) };
    if (x.weg) continue;
    rij(1, F20, [s0 + i, x.hs, x.afstand, x.snelheid, x.cad, x.deel], ontwikkelaar);
  }
  def(2, 21, F21);
  rij(2, F21, [s0, 0, 0]);
  for (const [a, b] of stops) { rij(2, F21, [s0 + a, 0, 4]); rij(2, F21, [s0 + b, 0, 0]); }
  rij(2, F21, [s0 + sec, 0, 4]);
  def(3, 18, F18); rij(3, F18, [s0, sport, sub, sec * 1000, sec * 1000, Math.round(km * 1e5), 85 * sec / 60]);
  if (zone != null) { def(4, 34, F34); rij(4, F34, [s0 + sec, s0 + sec + zone * 3600]); }
  const kop = Buffer.alloc(14);
  kop[0] = 14; kop[1] = 0x20; kop.writeUInt32LE(uit.length, 4); kop.write('.FIT', 8, 'latin1'); kop.writeUInt16LE(crc(kop, 0, 12), 12);
  const alles = Buffer.concat([kop, Buffer.from(uit), Buffer.alloc(2)]);
  alles.writeUInt16LE(crc(alles, 0, alles.length - 2), alles.length - 2);
  return new Uint8Array(alles);
}
export function zip(items, { inpakken = true } = {}) {
  const lokaal = [], lijst = [];
  let p = 0;
  for (const [naam, data] of items) {
    const n = Buffer.from(naam), d = inpakken ? deflateRawSync(data) : Buffer.from(data), m = inpakken ? 8 : 0;
    const a = Buffer.alloc(30); a.writeUInt32LE(0x04034b50, 0); a.writeUInt16LE(m, 8); a.writeUInt32LE(d.length, 18); a.writeUInt32LE(data.length, 22); a.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(m, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(p, 42);
    lokaal.push(a, n, d); lijst.push(c, n); p += 30 + n.length + d.length;
  }
  const mid = Buffer.concat(lijst), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(items.length, 8); e.writeUInt16LE(items.length, 10); e.writeUInt32LE(mid.length, 12); e.writeUInt32LE(p, 16);
  return new Uint8Array(Buffer.concat([...lokaal, mid, e]));
}
