// Eenvoudige SVG-grafieken (werken zonder internet).
import { esc } from './util.js';

const M = { l: 40, r: 10, t: 16, b: 28 };

function nice(max, count = 4) {
  const raw = max / count;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  return { step, top: Math.ceil(max / step) * step };
}
function barPath(x, y, w, h, r) {
  if (h <= 0.5) return '';
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function xLabels(items, slot, H, iw) {
  const every = Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(iw / 50))));
  return items.map((d, i) => (i % every === 0 || d.current)
    ? `<text x="${(M.l + i * slot + slot / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax${d.current ? ' ax-now' : ''}">${esc(d.label)}</text>`
    : '').join('');
}
function hits(items, slot, ih) {
  return items.map((d, i) => `<rect x="${(M.l + i * slot).toFixed(1)}" y="${M.t}" width="${slot.toFixed(1)}" height="${ih}" class="hit" data-tip="${esc(d.tip)}"/>`).join('');
}
// Breedte: past het niet, dan krijgt elke week minimaal `slot` pixels en kun je zijwaarts scrollen.
function widthFor(width, n, slot) {
  const vis = Math.max(260, Math.round(width));
  return slot ? Math.max(vis, M.l + M.r + n * slot) : vis;
}
// Scrollend deel + vaste as met getallen links.
function frame(W, H, body, axis, label) {
  return `<div class="chart-scroll"><svg class="chart-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${body}</svg></div>` +
    `<svg class="chart-svg chart-yaxis" width="${M.l}" height="${H}" aria-hidden="true"><rect x="0" y="0" width="${M.l - 2}" height="${H}" class="axis-bg"/>${axis}</svg>`;
}

// Staafgrafiek: lichte staaf = gepland, gekleurde staaf = gedaan, streepje = doel.
export function bars({ width, height = 220, items, label = '', fmt = (v) => v, slot: minSlot = 0 }) {
  const W = widthFor(width, items.length, minSlot), H = height, iw = W - M.l - M.r, ih = H - M.t - M.b;
  const maxV = Math.max(1, ...items.map((d) => Math.max(d.value || 0, d.plan || 0)));
  const { step, top } = nice(maxV);
  const y = (v) => M.t + ih - (v / top) * ih;
  let grid = '', axis = '';
  for (let v = 0; v <= top + 1e-9; v += step) {
    grid += `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'base' : 'grid'}"/>`;
    axis += `<text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  const slot = iw / items.length, bw = Math.max(4, Math.min(24, slot * 0.64));
  let marks = '';
  items.forEach((d, i) => {
    const x = M.l + i * slot + (slot - bw) / 2;
    if (d.plan > 0) marks += `<path d="${barPath(x, y(d.plan), bw, y(0) - y(d.plan), 4)}" class="m-plan"/>`;
    if (d.value > 0) marks += `<path d="${barPath(x, y(d.value), bw, y(0) - y(d.value), 4)}" class="m-done"/>`;
    if (d.plan > 0) marks += `<line x1="${x - 2}" x2="${x + bw + 2}" y1="${y(d.plan)}" y2="${y(d.plan)}" class="m-target"/>`;
  });
  return frame(W, H, grid + hits(items, slot, ih) + marks + xLabels(items, slot, H, iw), axis, label);
}

// Lijngrafiek voor tempo: sneller staat hoger.
export function paceLine({ width, height = 220, items, goal, fmtY, label = '', slot: minSlot = 0 }) {
  const vals = items.map((d) => d.value).filter((v) => v != null);
  if (!vals.length) return '<p class="empty">Nog te weinig gegevens.</p>';
  let lo = Math.floor((Math.min(...vals, goal) - 10) / 15) * 15;
  let hi = Math.ceil((Math.max(...vals, goal) + 10) / 15) * 15;
  const W = widthFor(width, items.length, minSlot), H = height, iw = W - M.l - M.r, ih = H - M.t - M.b;
  const y = (v) => M.t + ((v - lo) / (hi - lo)) * ih;
  const stepY = hi - lo > 180 ? 60 : hi - lo > 90 ? 30 : 15;
  let grid = '', axis = '';
  for (let v = lo; v <= hi; v += stepY) {
    grid += `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    axis += `<text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmtY(v)}</text>`;
  }
  const slot = iw / items.length;
  const cx = (i) => M.l + i * slot + slot / 2;
  let d = '', prev = false, pts = '';
  items.forEach((it, i) => {
    if (it.value == null) { prev = false; return; }
    d += (prev ? 'L' : 'M') + cx(i).toFixed(1) + ',' + y(it.value).toFixed(1);
    prev = true;
    pts += `<circle cx="${cx(i).toFixed(1)}" cy="${y(it.value).toFixed(1)}" r="4.5" class="m-pt"/>`;
  });
  const gy = y(goal);
  const goalLine = `<line x1="${M.l}" x2="${W - M.r}" y1="${gy}" y2="${gy}" class="m-goal"/>` +
    `<text x="${W - M.r}" y="${gy - 6}" text-anchor="end" class="goal-label">doel ${fmtY(goal)}</text>`;
  return frame(W, H, grid + goalLine + hits(items, slot, ih) + `<path d="${d}" class="m-line"/>` + pts + xLabels(items, slot, H, iw), axis, label);
}

// Gewone lijngrafiek (hoger = meer), bijvoorbeeld gewicht of vetpercentage. Optioneel een doellijn.
export function line({ width, height = 200, items, goal = null, fmtY = (v) => v, label = '', slot: minSlot = 0 }) {
  const vals = items.map((d) => d.value).filter((v) => v != null);
  if (!vals.length) return '<p class="empty">Nog geen metingen.</p>';
  const all = goal != null ? [...vals, goal] : vals;
  let mn = Math.min(...all), mx = Math.max(...all);
  if (mx - mn < 1e-9) { mn -= 1; mx += 1; }
  const { step } = nice((mx - mn) * 1.2 || 1, 4);
  const lo = Math.floor((mn - (mx - mn) * 0.1) / step) * step;
  const hi = Math.ceil((mx + (mx - mn) * 0.1) / step) * step;
  const W = widthFor(width, items.length, minSlot), H = height, iw = W - M.l - M.r, ih = H - M.t - M.b;
  const y = (v) => M.t + ih - ((v - lo) / (hi - lo)) * ih;
  let grid = '', axis = '';
  for (let v = lo; v <= hi + 1e-9; v += step) {
    grid += `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    axis += `<text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmtY(Math.round(v * 100) / 100)}</text>`;
  }
  const slot = iw / items.length;
  const cx = (i) => M.l + i * slot + slot / 2;
  let d = '', prev = false, pts = '';
  items.forEach((it, i) => {
    if (it.value == null) { prev = false; return; }
    d += (prev ? 'L' : 'M') + cx(i).toFixed(1) + ',' + y(it.value).toFixed(1);
    prev = true;
    pts += `<circle cx="${cx(i).toFixed(1)}" cy="${y(it.value).toFixed(1)}" r="4.5" class="m-pt"/>`;
  });
  const goalLine = goal == null ? '' : `<line x1="${M.l}" x2="${W - M.r}" y1="${y(goal)}" y2="${y(goal)}" class="m-goal"/>` +
    `<text x="${W - M.r}" y="${y(goal) - 6}" text-anchor="end" class="goal-label">doel ${fmtY(goal)}</text>`;
  return frame(W, H, grid + goalLine + hits(items, slot, ih) + `<path d="${d}" class="m-line"/>` + pts + xLabels(items, slot, H, iw), axis, label);
}

function asGrens(vals, met = []) {
  const all = [...vals, ...met];
  let mn = Math.min(...all), mx = Math.max(...all);
  if (mx - mn < 1e-9) { mn -= 1; mx += 1; }
  const { step } = nice((mx - mn) * 1.2, 4);
  return { step, lo: Math.floor((mn - (mx - mn) * 0.05) / step) * step, hi: Math.ceil((mx + (mx - mn) * 0.05) / step) * step };
}
function yAs({ lo, hi, step }, y, W, fmt) {
  let grid = '', axis = '';
  for (let v = lo; v <= hi + 1e-9; v += step) {
    const r = Math.round(v * 1000) / 1000;
    grid += `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}" class="${r === 0 ? 'base' : 'grid'}"/>`;
    axis += `<text x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(r)}</text>`;
  }
  return { grid, axis };
}

// Trend per week: een punt per loop en een lijn door het weekgemiddelde. Rond = buiten, open vierkant = loopband.
export function driftWeken({ width, height = 220, items, fmtY, label = '', slot: minSlot = 0 }) {
  const vals = items.flatMap((d) => [...d.buiten, ...d.band]);
  if (!vals.length) return '';
  const W = widthFor(width, items.length, minSlot), H = height, iw = W - M.l - M.r, ih = H - M.t - M.b, g = asGrens(vals, [0]);
  const y = (v) => M.t + ih - ((v - g.lo) / (g.hi - g.lo)) * ih, { grid, axis } = yAs(g, y, W, fmtY);
  const slot = iw / items.length, cx = (i) => M.l + i * slot + slot / 2;
  const lijn = (k) => items.map((d, i) => (d[k].length ? [cx(i), y(d[k].reduce((s, v) => s + v, 0) / d[k].length)] : null)).filter(Boolean)
    .map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
  let pts = '';
  items.forEach((d, i) => {
    d.band.forEach((v) => { pts += `<rect x="${(cx(i) - 4).toFixed(1)}" y="${(y(v) - 4).toFixed(1)}" width="8" height="8" class="m-open"/>`; });
    d.buiten.forEach((v) => { pts += `<circle cx="${cx(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4.5" class="m-pt"/>`; });
  });
  return frame(W, H, grid + hits(items, slot, ih) + `<path d="${lijn('band')}" class="m-line m-streep"/><path d="${lijn('buiten')}" class="m-line"/>` + pts + xLabels(items, slot, H, iw), axis, label);
}

// Eén loop: meters per hartslag per blokje, met het gemiddelde van beide helften. grijs = deel dat niet meetelt (minuten).
export function driftLoop({ width, height = 220, items, grijs, wissel, helften, fmtY, label = '' }) {
  const g = asGrens(items.filter((d) => d.van >= grijs).map((d) => d.value), helften), W = widthFor(width, 0, 0), H = height, iw = W - M.l - M.r, ih = H - M.t - M.b;
  const eind = Math.max(...items.map((d) => d.tot)), x = (m) => M.l + (m / eind) * iw;
  const y = (v) => M.t + ih - ((Math.max(g.lo, Math.min(g.hi, v)) - g.lo) / (g.hi - g.lo)) * ih, { grid, axis } = yAs(g, y, W, fmtY);
  const stap = eind > 150 ? 30 : eind > 75 ? 20 : 10;
  let lab = '', hit = '', d = '', vorig = null;
  for (let m = 0; m <= eind; m += stap) lab += `<text x="${x(m).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${m}</text>`;
  items.forEach((it) => {
    d += (vorig != null && it.van - vorig < 0.01 ? 'L' : 'M') + x((it.van + it.tot) / 2).toFixed(1) + ',' + y(it.value).toFixed(1); vorig = it.tot;
    hit += `<rect x="${x(it.van).toFixed(1)}" y="${M.t}" width="${(x(it.tot) - x(it.van)).toFixed(1)}" height="${ih}" class="hit" data-tip="${esc(it.tip)}"/>`;
  });
  const gem = (v, a, b, t) => `<line x1="${x(a).toFixed(1)}" x2="${x(b).toFixed(1)}" y1="${y(v)}" y2="${y(v)}" class="m-goal"/><text x="${((x(a) + x(b)) / 2).toFixed(1)}" y="${M.t - 4}" text-anchor="middle" class="goal-label">${t} ${fmtY(v)}</text>`;
  return frame(W, H, `<rect x="${M.l}" y="${M.t}" width="${(x(grijs) - M.l).toFixed(1)}" height="${ih}" class="m-grijs"/>` + grid + hit + `<path d="${d}" class="m-line"/>`
    + gem(helften[0], grijs, wissel, '1e helft') + gem(helften[1], wissel, eind, '2e helft') + `<line x1="${x(wissel).toFixed(1)}" x2="${x(wissel).toFixed(1)}" y1="${M.t}" y2="${M.t + ih}" class="base"/>` + lab, axis, label);
}
