// Lichaam: metingen van de weegschaal (Fitdays), grafieken en doelen.
import * as store from './store.js';
import * as charts from './charts.js';
import { historyHtml } from './check.js';
import { todayISO, addDays, mondayOf, fmtDate, fmtDur, parseNum, parseDur, esc, MAANDEN, fromISO } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
let ui = null; // { openSheet, closeSheet, toast, rerender }
export function init(ctx) { ui = ctx; }

// better: 'down' = lager is beter, 'up' = hoger is beter, null = neutraal.
// ocr: begin van de regel in het Fitdays-rapport. min/max: geldige waarden (tegen leesfouten).
export const METRICS = [
  { k: 'weight', l: 'Gewicht', u: 'kg', d: 1, better: 'down', ocr: /^gewicht\b/, min: 30, max: 250 },
  { k: 'bmi', l: 'BMI', u: '', d: 1, better: 'down', ocr: /^bmi\b/, min: 10, max: 60 },
  { k: 'fatPct', l: 'Lichaamsvet', u: '%', d: 1, better: 'down', ocr: /^lichaamsvet\b/, min: 2, max: 70 },
  { k: 'fatKg', l: 'Vetmassa', u: 'kg', d: 1, better: 'down', ocr: /^vetmassa/, min: 1, max: 150 },
  { k: 'ffmKg', l: 'Vetvrij gewicht', u: 'kg', d: 1, better: 'up', ocr: /^vetvrij/, min: 20, max: 150 },
  { k: 'muscleKg', l: 'Spiermassa', u: 'kg', d: 1, better: 'up', ocr: /^spiermassa/, min: 15, max: 120 },
  { k: 'muscleRate', l: 'Spierpercentage', u: '%', d: 1, better: 'up', ocr: /^spier(snelheid|percentage)/, min: 20, max: 95 },
  { k: 'skeletalPct', l: 'Skeletspier', u: '%', d: 1, better: 'up', ocr: /^skeletspier/, min: 15, max: 70 },
  { k: 'boneKg', l: 'Botmassa', u: 'kg', d: 1, better: null, ocr: /^botmassa/, min: 1, max: 10 },
  { k: 'proteinKg', l: 'Eiwitmassa', u: 'kg', d: 1, better: null, ocr: /^eiwitmassa/, min: 2, max: 30 },
  { k: 'proteinPct', l: 'Eiwit', u: '%', d: 1, better: 'up', ocr: /^eiwit(?!massa)/, min: 5, max: 30 },
  { k: 'waterKg', l: 'Watergewicht', u: 'kg', d: 1, better: null, ocr: /^watergewicht/, min: 15, max: 100 },
  { k: 'waterPct', l: 'Lichaamswater', u: '%', d: 1, better: 'up', ocr: /^lichaamswater/, min: 25, max: 80 },
  { k: 'subFatPct', l: 'Onderhuids vet', u: '%', d: 1, better: 'down', ocr: /^onderhuids/, min: 1, max: 60 },
  { k: 'visceral', l: 'Visceraal vet', u: '', d: 1, better: 'down', ocr: /^visceraal/, min: 1, max: 59 },
  { k: 'bmr', l: 'BMR', u: 'kcal', d: 0, better: null, ocr: /^bmr\b/, min: 800, max: 4000 },
  { k: 'bodyAge', l: 'Lichaamsleeftijd', u: 'jaar', d: 0, better: 'down', ocr: /^lichaams\S{0,2}eeftijd/, min: 10, max: 99 },
  { k: 'whr', l: 'WHR (taille-heup)', u: '', d: 2, better: 'down', ocr: /^whr\b/, min: 0.5, max: 1.5 },
  { k: 'idealKg', l: 'Ideaal lichaamsgewicht', u: 'kg', d: 1, better: null, ocr: /^ideaal/, min: 30, max: 150 }
];
const MK = Object.fromEntries(METRICS.map((m) => [m.k, m]));
const SEGS = [['armL', 'Arm links'], ['armR', 'Arm rechts'], ['trunk', 'Romp'], ['legL', 'Been links'], ['legR', 'Been rechts']];

const num = (v, d = 1) => (v == null || v === '' || isNaN(v) ? '–' : Number(v).toFixed(d).replace('.', ','));
const withUnit = (m, v) => (v == null ? '–' : num(v, m.d) + (m.u ? (m.u === '%' ? '%' : ' ' + m.u) : ''));
const shortDate = (s) => { const d = fromISO(s); return d.getDate() + ' ' + MAANDEN[d.getMonth()]; };

// ---------- startgegevens: je metingen van 21 aug t/m 17 dec 2026 ----------
const SEED_COLS = ['weight', 'bmi', 'fatPct', 'fatKg', 'ffmKg', 'muscleKg', 'skeletalPct', 'subFatPct', 'visceral', 'waterPct', 'proteinPct', 'boneKg', 'whr', 'bmr', 'bodyAge'];
const SEED_ROWS = [
  ['2026-08-21', [100.8, 31.1, 35.5, 35.8, 65.1, 60.7, 36.8, 25.3, 15, 47.3, 12.9, 4.4, 0.94, 1774, 40], { segFat: { armL: 2.5, armR: 2.5, trunk: 19.5, legL: 5.2, legR: 5.3 } }],
  ['2026-09-11', [97.8, 30.2, 33.5, 32.8, 65.0, 60.6, 37.9, 23.9, 14, 48.7, 13.3, 4.4, 0.94, 1774, 40], {}],
  ['2026-10-15', [94.1, 29.0, 31.2, 29.4, 64.7, 60.4, 39.2, 22.3, 12, 50.4, 13.8, 4.3, 0.93, 1767, 39], {}],
  ['2026-11-18', [92.5, 28.5, 30.6, 28.3, 64.3, 60.0, 39.6, 21.8, 11, 50.9, 13.9, 4.3, 0.92, 1756, 39], {}],
  ['2026-12-17', [90.6, 28.0, 29.2, 26.5, 64.2, 59.9, 40.4, 20.9, 10, 51.9, 14.2, 4.3, 0.92, 1754, 29], {
    time: '08:26', muscleRate: 66.0, proteinKg: 12.9, waterKg: 47.0, idealKg: 71.3,
    segFat: { armL: 1.8, armR: 1.8, trunk: 14.5, legL: 4.0, legR: 4.0 },
    segMuscle: { armL: 3.6, armR: 3.6, trunk: 27.9, legL: 10.6, legR: 10.6 }
  }]
];
export function ensureSeeds() {
  for (const [date, vals, extra] of SEED_ROWS) {
    const r = { id: 'body-' + date, kind: 'body', date, time: '', source: 'fitdays' };
    SEED_COLS.forEach((k, i) => { r[k] = vals[i]; });
    store.seed({ ...r, ...extra });
  }
}

export const measurements = () => store.all('body').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
const latest = (k) => { const l = measurements().filter((m) => m[k] != null); return l.length ? l[l.length - 1] : null; };

// ---------- tekst uit het Fitdays-rapport halen ----------
export function parseFitdays(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const norm = (l) => l.toLowerCase().replace(/^[^a-z]+/, '').replace(/,/g, '.');
  const out = {}, found = [];
  for (const m of METRICS) {
    for (const raw of lines) {
      const l = norm(raw);
      const hit = l.match(m.ocr);
      if (!hit) continue;
      const rest = l.slice(hit.index + hit[0].length);
      const nm = rest.match(/(\d+(?:\.\d+)?)/);
      if (!nm) continue;
      let v = parseFloat(nm[1]);
      // Komma gemist bij het lezen (906 i.p.v. 90.6)? Dan corrigeren.
      for (let i = 0; i < 3 && v > m.max; i++) v = v / 10;
      if (v < m.min || v > m.max) continue;
      // Fitdays toont vaste decimalen; een extra cijfer is meestal een verkeerd gelezen 'kg' of '%'.
      const f = Math.pow(10, m.d);
      out[m.k] = Math.floor(v * f + 1e-9) / f;
      found.push(m.k);
      break;
    }
  }
  const head = lines.slice(0, 6).join(' ');
  const dt = head.match(/(\d{2})[:.]?(\d{2})\s*(\d{1,2})[\/\-.]?(\d{2})[\/\-.]?(20\d{2})/);
  if (dt && +dt[4] >= 1 && +dt[4] <= 12 && +dt[3] >= 1 && +dt[3] <= 31 && +dt[1] < 24) {
    out.time = dt[1].padStart(2, '0') + ':' + dt[2];
    out.date = `${dt[5]}-${dt[4].padStart(2, '0')}-${dt[3].padStart(2, '0')}`;
  } else {
    const d2 = text.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})/);
    if (d2) out.date = `${d2[3]}-${d2[2].padStart(2, '0')}-${d2[1].padStart(2, '0')}`;
  }
  // Segmenten: vijf kg-waarden per lichaamsdeel (armen het kleinst, romp het grootst).
  const low = text.toLowerCase();
  const segBlock = (from, to) => {
    const a = low.search(from); if (a < 0) return null;
    let b = low.slice(a + 5).search(to); b = b < 0 ? low.length : a + 5 + b;
    // Fitdays toont altijd één decimaal; is de punt weggevallen ('40kg'), dan is het 4,0.
    const v = [...low.slice(a, b).matchAll(/(\d{1,3}(?:[.,]\d)?)\s*kg/g)].map((x) => (/[.,]/.test(x[1]) ? parseFloat(x[1].replace(',', '.')) : parseInt(x[1], 10) / 10));
    if (v.length !== 5) return null;
    const trunk = Math.max(...v);
    const rest = v.filter((x, i) => i !== v.indexOf(trunk));
    const sorted = [...rest].sort((p, q) => p - q);
    const arms = rest.filter((x) => x <= sorted[1]).slice(0, 2), legs = rest.filter((x) => x >= sorted[2]).slice(-2);
    if (arms.length < 2 || legs.length < 2) return null;
    return { armL: arms[0], armR: arms[1], trunk, legL: legs[0], legR: legs[1] };
  };
  const sf = segBlock(/vetanalyse|segmentale vet/, /spierbalans/);
  const sm = segBlock(/spierbalans/, /huidig verschil|aanbevolen|fitdays/);
  if (sf) out.segFat = sf;
  if (sm) out.segMuscle = sm;
  return { values: out, found };
}

// ---------- tekstherkenning (in je browser, het plaatje gaat nergens heen) ----------
let tessLoading = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tessLoading) {
    tessLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      s.onload = res;
      s.onerror = () => { tessLoading = null; rej(new Error('De tekstherkenning kon niet laden. Ben je online? Probeer het opnieuw.')); };
      document.head.appendChild(s);
    });
  }
  return tessLoading;
}
async function prepImage(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = bmp.width < 1100 ? 1100 / bmp.width : 1; // kleine schermafbeeldingen vergroten voor betere herkenning
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}
export async function readImage(blob, onProgress) {
  onProgress && onProgress('Tekstherkenning laden…');
  await loadTesseract();
  const img = await prepImage(blob);
  const worker = await window.Tesseract.createWorker('nld', 1, {
    logger: (m) => { if (m.status === 'recognizing text' && onProgress) onProgress(`Getallen uitlezen… ${Math.round(m.progress * 100)}%`); }
  });
  try {
    const { data } = await worker.recognize(img);
    return { ...parseFitdays(data.text || ''), text: data.text || '' };
  } finally { await worker.terminate(); }
}

// ---------- doelen ----------
function runActs() { return store.all('act').filter((a) => a.category === 'run' && a.distanceKm >= 2); }
export const GOAL_METRICS = {
  weight: { l: 'Gewicht', better: 'down', fmt: (v) => num(v, 1) + ' kg', cur: () => latest('weight')?.weight },
  fatPct: { l: 'Lichaamsvet', better: 'down', fmt: (v) => num(v, 1) + '%', cur: () => latest('fatPct')?.fatPct },
  visceral: { l: 'Visceraal vet', better: 'down', fmt: (v) => num(v, 0), cur: () => latest('visceral')?.visceral },
  skeletalPct: { l: 'Skeletspier', better: 'up', fmt: (v) => num(v, 1) + '%', cur: () => latest('skeletalPct')?.skeletalPct },
  muscleKg: { l: 'Spiermassa', better: 'up', fmt: (v) => num(v, 1) + ' kg', cur: () => latest('muscleKg')?.muscleKg },
  bodyAge: { l: 'Lichaamsleeftijd', better: 'down', fmt: (v) => num(v, 0) + ' jaar', cur: () => latest('bodyAge')?.bodyAge },
  tenK: {
    l: '10 km-tijd', better: 'down', time: true, fmt: (v) => fmtDur(v),
    hint: 'Je snelste tempo op een loop van 10 km of langer in de laatste 8 weken, omgerekend naar 10 km.',
    cur: () => {
      const from = addDays(todayISO(), -56);
      const l = runActs().filter((a) => a.date >= from && a.distanceKm >= 9.9 && a.durationSec);
      return l.length ? Math.round(Math.min(...l.map((a) => (a.durationSec / a.distanceKm) * 10))) : null;
    }
  },
  kmWeek: {
    l: 'Kilometers per week', better: 'up', fmt: (v) => num(v, 0) + ' km', hint: 'Gemiddelde van de laatste 4 hele weken.',
    cur: () => {
      const end = mondayOf(todayISO()), start = addDays(end, -28);
      return Math.round(runActs().filter((a) => a.date >= start && a.date < end).reduce((s, a) => s + a.distanceKm, 0) / 4 * 10) / 10;
    }
  },
  gymWeek: {
    l: 'Sportschool per week', better: 'up', fmt: (v) => num(v, 1) + '×', hint: 'Gemiddeld aantal dagen per week, laatste 4 hele weken.',
    cur: () => {
      const end = mondayOf(todayISO()), start = addDays(end, -28);
      const days = new Set(store.all('act').filter((a) => a.category === 'gym' && a.date >= start && a.date < end).map((a) => a.date));
      return Math.round(days.size / 4 * 10) / 10;
    }
  }
};
function goalProgress(g) {
  const gm = GOAL_METRICS[g.metric]; if (!gm) return null;
  const cur = gm.cur();
  if (cur == null) return { cur: null, pct: 0, reached: false };
  const start = g.start ?? cur; // nog geen startwaarde bij het aanmaken? Dan telt de eerste bekende waarde.
  const reached = gm.better === 'down' ? cur <= g.target : cur >= g.target;
  const span = g.target - start;
  const pct = reached ? 1 : span ? Math.max(0, Math.min(1, (cur - start) / span)) : 0;
  return { cur, pct, reached, start };
}

// ---------- scherm ----------
export function render(view, sub) {
  const ms = measurements();
  const last = ms[ms.length - 1], first = ms[0];
  const tile = (k) => {
    const m = MK[k];
    const a = latest(k);
    const v = a ? a[k] : null;
    const f = ms.find((x) => x[k] != null);
    let delta = '';
    if (v != null && f && f !== a) {
      const dv = v - f[k];
      const good = m.better === 'down' ? dv < 0 : m.better === 'up' ? dv > 0 : null;
      delta = `<div class="delta ${good == null ? '' : good ? 'up-good' : 'up-bad'}">${dv > 0 ? '+' : dv < 0 ? '−' : '±'}${num(Math.abs(dv), m.d)} sinds ${shortDate(f.date)}</div>`;
    }
    return `<div class="tile"><div class="v">${withUnit(m, v)}</div><div class="l">${m.l}</div>${delta}</div>`;
  };
  const goals = store.all('goal').sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));

  view.innerHTML = `<h1>Lichaam</h1>
    ${last ? `<p class="muted">Laatste meting: ${esc(fmtDate(last.date, { year: true }))}${last.time ? ' · ' + esc(last.time) : ''} · ${ms.length} metingen</p>` : ''}
    <div class="tiles">${tile('weight')}${tile('fatPct')}${tile('visceral')}${tile('skeletalPct')}</div>
    <section class="card">
      <h2>Meting toevoegen</h2>
      <label class="btn btn-primary btn-big file-btn">Schermafbeelding van Fitdays kiezen<input type="file" accept="image/*" id="bodyImg" hidden></label>
      <button class="btn btn-secondary" type="button" data-act="body-new">Zelf invullen</button>
      <details class="table"><summary>Zo komt een meting automatisch binnen</summary>
        <ol class="steps">
          <li>Stap op de weegschaal en open de meting in <b>Fitdays</b>.</li>
          <li>Tik op <b>Delen</b> en kies <b>Marathon</b> (deze app). Lukt dat niet, maak dan een schermafbeelding van het hele rapport en kies die hierboven.</li>
          <li>De app leest de getallen uit. <b>Controleer ze</b> en tik op <b>Opslaan</b>.</li>
        </ol>
        <p class="muted">Het uitlezen gebeurt op je telefoon zelf; de afbeelding wordt niet bewaard of verstuurd. Je hebt er wel internet voor nodig.</p>
      </details>
    </section>
    <section class="card">
      <div class="card-head"><h2>Doelen</h2><button class="btn btn-secondary btn-small" type="button" data-act="goal-new">Doel toevoegen</button></div>
      ${goals.length ? goals.map(goalHtml).join('') : '<p class="empty">Nog geen doelen. Na de marathon kun je hier nieuwe doelen zetten, bijvoorbeeld een gewicht, minder visceraal vet, een snellere 10 km of vaker naar de sportschool.</p>'}
    </section>
    ${historyHtml()}
    <section class="card"><h2>Gewicht</h2><div class="chart" id="chW"></div></section>
    <section class="card"><h2>Lichaamsvet en skeletspier</h2>
      <div class="chart-legend"><span><i class="sw sw-done"></i>Lichaamsvet %</span></div><div class="chart" id="chF"></div>
      <div class="chart-legend"><span><i class="sw sw-done"></i>Skeletspier %</span></div><div class="chart" id="chS"></div></section>
    <section class="card"><h2>Visceraal vet</h2><p class="muted">Vet rond je organen. 9 of lager geldt als normaal.</p><div class="chart" id="chV"></div></section>
    ${segHtml(ms)}
    <section class="card"><h2>Alle metingen</h2><p class="muted">Tik op een datum om die meting aan te passen.</p>${tableHtml(ms)}</section>`;

  const goalFor = (k) => { const g = goals.find((x) => x.metric === k); return g ? g.target : null; };
  const draw = () => {
    const el = $('#chW', view); if (!el) return;
    const w = el.clientWidth;
    const mk = (k) => ms.filter((m) => m[k] != null).map((m) => ({ label: shortDate(m.date), value: m[k], tip: `${fmtDate(m.date, { year: true })}\n${MK[k].l}: ${withUnit(MK[k], m[k])}` }));
    el.innerHTML = charts.line({ width: w, slot: 54, label: 'Gewicht', items: mk('weight'), goal: goalFor('weight'), fmtY: (v) => num(v, 0) });
    $('#chF', view).innerHTML = charts.line({ width: w, slot: 54, height: 170, label: 'Lichaamsvet', items: mk('fatPct'), goal: goalFor('fatPct'), fmtY: (v) => num(v, 0) + '%' });
    $('#chS', view).innerHTML = charts.line({ width: w, slot: 54, height: 170, label: 'Skeletspier', items: mk('skeletalPct'), goal: goalFor('skeletalPct'), fmtY: (v) => num(v, 0) + '%' });
    $('#chV', view).innerHTML = charts.line({ width: w, slot: 54, height: 170, label: 'Visceraal vet', items: mk('visceral'), goal: goalFor('visceral') ?? 9, fmtY: (v) => num(v, 0) });
    view.querySelectorAll('.chart-scroll').forEach((s) => { s.scrollLeft = s.scrollWidth; });
  };
  draw();
  render.onResize = draw;

  $('#bodyImg', view).addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) importImage(f);
  });
  if (sub === 'gedeeld') takeShared();
}

function goalHtml(g) {
  const gm = GOAL_METRICS[g.metric]; if (!gm) return '';
  const p = goalProgress(g);
  const code = p.reached ? 'good' : 'now';
  const left = g.deadline ? Math.round((fromISO(g.deadline) - fromISO(todayISO())) / 864e5) : null;
  return `<button class="goal" type="button" data-act="goal-edit" data-id="${esc(g.id)}">
    <div class="meter-top"><span><b>${esc(gm.l)}</b> → ${esc(gm.fmt(g.target))}</span><span class="meter-val">${p.reached ? '✓ Gehaald' : Math.round(p.pct * 100) + '%'}</span></div>
    <div class="track" role="progressbar" aria-valuenow="${Math.round(p.pct * 100)}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(gm.l)}"><div class="fill fill-${code}" style="width:${p.pct * 100}%"></div></div>
    <div class="muted small">Start ${p.start == null ? '–' : esc(gm.fmt(p.start))} · nu ${p.cur == null ? '–' : esc(gm.fmt(p.cur))}${g.deadline ? ` · ${left >= 0 ? `nog ${left} dagen (${esc(fmtDate(g.deadline, { year: true }))})` : 'streefdatum voorbij'}` : ''}</div>
  </button>`;
}

function segHtml(ms) {
  const withSeg = ms.filter((m) => m.segFat);
  if (!withSeg.length) return '';
  const a = withSeg[0], b = withSeg[withSeg.length - 1];
  const rows = SEGS.map(([k, l]) => `<tr><td>${l}</td>${a !== b ? `<td class="num">${num(a.segFat[k])}</td>` : ''}<td class="num"><b>${num(b.segFat[k])}</b></td>${b.segMuscle ? `<td class="num">${num(b.segMuscle[k])}</td>` : ''}</tr>`).join('');
  return `<section class="card"><h2>Per lichaamsdeel</h2><p class="muted">Vetmassa in kg${b.segMuscle ? ', en spiermassa bij de laatste meting' : ''}.</p>
    <div class="tbl-wrap"><table><thead><tr><th></th>${a !== b ? `<th class="num">Vet ${shortDate(a.date)}</th>` : ''}<th class="num">Vet ${shortDate(b.date)}</th>${b.segMuscle ? '<th class="num">Spier</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function tableHtml(ms) {
  if (!ms.length) return '<p class="empty">Nog geen metingen.</p>';
  const cols = ms.slice().reverse();
  const used = METRICS.filter((m) => cols.some((c) => c[m.k] != null));
  return `<div class="tbl-wrap"><table class="body-tbl"><thead><tr><th></th>${cols.map((c) => `<th class="num"><button class="linkbtn" type="button" data-act="body-edit" data-id="${esc(c.id)}">${shortDate(c.date)}</button></th>`).join('')}</tr></thead><tbody>
    ${used.map((m) => `<tr><td>${m.l}${m.u ? ` <span class="muted">(${m.u})</span>` : ''}</td>${cols.map((c) => `<td class="num">${num(c[m.k], m.d)}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- formulieren ----------
export function openMeasureForm(rec, info = {}) {
  const r = rec || { date: todayISO(), time: '' };
  const existing = store.get('body-' + r.date);
  const isEdit = rec && rec.id && store.get(rec.id);
  const missing = new Set(info.found ? METRICS.map((m) => m.k).filter((k) => !info.found.includes(k)) : []);
  const field = (m) => `<label class="field${missing.has(m.k) ? ' missing' : ''}"><span>${m.l}${m.u ? ` (${m.u})` : ''}</span><input name="${m.k}" inputmode="decimal" autocomplete="off" value="${r[m.k] != null ? String(r[m.k]).replace('.', ',') : ''}"></label>`;
  const segFields = (key, title) => `<fieldset class="field"><legend>${title}</legend><div class="grid2">${SEGS.map(([k, l]) =>
    `<label class="field"><span>${l}</span><input name="${key}.${k}" inputmode="decimal" autocomplete="off" value="${r[key] && r[key][k] != null ? String(r[key][k]).replace('.', ',') : ''}"></label>`).join('')}</div></fieldset>`;
  ui.openSheet(`<h2>${isEdit ? 'Meting aanpassen' : 'Nieuwe meting'}</h2>
    ${info.found ? `<p class="hint">${info.found.length} van de ${METRICS.length} waarden gevonden. <b>Controleer ze even</b> met het rapport in Fitdays${missing.size ? '; lege vakjes kun je zelf invullen of leeg laten' : ''}.</p>` : ''}
    <form id="bodyForm" novalidate>
      <div class="grid2">
        <label class="field"><span>Datum</span><input type="date" name="date" value="${esc(r.date)}" required></label>
        <label class="field"><span>Tijd</span><input type="time" name="time" value="${esc(r.time || '')}"></label>
      </div>
      ${!isEdit && existing ? '<p class="hint">Er is al een meting van deze dag. Die wordt overschreven.</p>' : ''}
      <div class="grid2">${METRICS.map(field).join('')}</div>
      <details class="table"${r.segFat || r.segMuscle ? ' open' : ''}><summary>Per lichaamsdeel (kg)</summary>
        ${segFields('segFat', 'Vetmassa')}${segFields('segMuscle', 'Spiermassa')}
      </details>
      <p class="form-error" id="bodyErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${isEdit ? '<button class="btn btn-danger" type="button" id="bodyDel">Meting verwijderen</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#bodyForm', sh), E = f.elements;
    const err = (t) => { const p = $('#bodyErr', sh); p.textContent = t; p.hidden = false; };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const date = E.date.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err('Vul een datum in.');
      const out = { id: 'body-' + date, kind: 'body', date, time: E.time.value || '', source: r.source || (info.found ? 'fitdays' : 'handmatig') };
      for (const m of METRICS) {
        const raw = E[m.k].value.trim();
        if (!raw) continue;
        const v = parseNum(raw);
        if (v == null || isNaN(v) || v < m.min || v > m.max) return err(`Controleer ${m.l.toLowerCase()}.`);
        out[m.k] = v;
      }
      if (out.weight == null) return err('Vul in elk geval je gewicht in.');
      for (const key of ['segFat', 'segMuscle']) {
        const o = {};
        SEGS.forEach(([k]) => { const v = parseNum(E[key + '.' + k].value); if (v != null && !isNaN(v)) o[k] = v; });
        if (Object.keys(o).length) out[key] = o;
      }
      if (isEdit && rec.id !== out.id) store.remove(rec.id);
      store.put(out);
      ui.closeSheet(); ui.toast('Meting opgeslagen'); ui.rerender();
    });
    const del = $('#bodyDel', sh);
    if (del) del.addEventListener('click', () => {
      if (!confirm('Deze meting verwijderen?')) return;
      store.remove(rec.id); ui.closeSheet(); ui.toast('Meting verwijderd'); ui.rerender();
    });
  });
}

export function openGoalForm(id) {
  const g = id ? store.get(id) : null;
  const opts = Object.entries(GOAL_METRICS).map(([k, m]) => `<option value="${k}" ${g && g.metric === k ? 'selected' : ''}>${m.l}</option>`).join('');
  const def = addDays(todayISO(), 120);
  ui.openSheet(`<h2>${g ? 'Doel aanpassen' : 'Nieuw doel'}</h2>
    <form id="goalForm" novalidate>
      <label class="field"><span>Waar wil je aan werken?</span><select name="metric" ${g ? 'disabled' : ''}>${opts}</select></label>
      <p class="muted" id="goalNow"></p>
      <label class="field"><span id="goalLbl">Doel</span><input name="target" autocomplete="off"></label>
      <label class="field"><span>Streefdatum</span><input type="date" name="deadline" value="${esc(g ? g.deadline || '' : def)}"></label>
      <p class="form-error" id="goalErr" hidden></p>
      <div class="sheet-actions"><button class="btn btn-primary btn-big" type="submit">Opslaan</button>
        ${g ? '<button class="btn btn-danger" type="button" id="goalDel">Doel verwijderen</button>' : ''}
        <button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>
    </form>`, (sh) => {
    const f = $('#goalForm', sh), E = f.elements;
    const metric = () => (g ? g.metric : E.metric.value);
    const upd = () => {
      const gm = GOAL_METRICS[metric()], cur = gm.cur();
      $('#goalNow', sh).textContent = `Nu: ${cur == null ? 'nog niet bekend' : gm.fmt(cur)}.${gm.hint ? ' ' + gm.hint : ''}`;
      $('#goalLbl', sh).textContent = gm.time ? 'Doel (bijvoorbeeld 49:30)' : 'Doel';
      E.target.inputMode = gm.time ? 'text' : 'decimal';
    };
    if (g) E.target.value = GOAL_METRICS[g.metric].time ? fmtDur(g.target) : String(g.target).replace('.', ',');
    upd();
    if (!g) E.metric.addEventListener('change', () => { E.target.value = ''; upd(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const k = metric(), gm = GOAL_METRICS[k];
      const target = gm.time ? parseDur(E.target.value) : parseNum(E.target.value);
      if (target == null || isNaN(target) || target <= 0) { const p = $('#goalErr', sh); p.textContent = 'Vul een geldig doel in.'; p.hidden = false; return; }
      const cur = gm.cur();
      store.put({ id: g ? g.id : 'goal-' + Date.now().toString(36), kind: 'goal', metric: k, target,
        start: g ? g.start : cur, startDate: g ? g.startDate : todayISO(), deadline: E.deadline.value || '' });
      ui.closeSheet(); ui.toast('Doel opgeslagen'); ui.rerender();
    });
    const del = $('#goalDel', sh);
    if (del) del.addEventListener('click', () => {
      if (!confirm('Dit doel verwijderen?')) return;
      store.remove(g.id); ui.closeSheet(); ui.toast('Doel verwijderd'); ui.rerender();
    });
  });
}

// ---------- afbeelding uitlezen ----------
export async function importImage(blob) {
  ui.openSheet(`<h2>Meting uitlezen</h2><p id="ocrMsg" class="muted">Even geduld…</p><div class="track"><div class="fill fill-now busy" style="width:100%"></div></div>
    <div class="sheet-actions"><button class="btn btn-ghost" type="button" data-close>Annuleren</button></div>`);
  let cancelled = false;
  const wrapObs = new MutationObserver(() => { if ($('#sheetWrap').hidden) cancelled = true; });
  wrapObs.observe($('#sheetWrap'), { attributes: true, attributeFilter: ['hidden'] });
  try {
    const res = await readImage(blob, (t) => { const p = $('#ocrMsg'); if (p) p.textContent = t; });
    wrapObs.disconnect();
    if (cancelled) return;
    ui.closeSheet();
    if (!res.found.length) {
      ui.toast('Geen getallen gevonden. Kies een schermafbeelding van het hele rapport.');
      return;
    }
    setTimeout(() => openMeasureForm({ date: todayISO(), ...res.values, source: 'fitdays' }, { found: res.found }), 50);
  } catch (e) {
    wrapObs.disconnect();
    if (cancelled) return;
    const p = $('#ocrMsg'); if (p) { p.textContent = e.message || 'Uitlezen mislukt.'; p.classList.add('form-error'); }
  }
}

// Gedeeld vanuit Fitdays (via het deelmenu van je telefoon).
async function takeShared() {
  if (!('caches' in window)) return;
  const c = await caches.open('gedeeld');
  const key = new URL('gedeelde-meting', location.href.split('#')[0]).href;
  const res = await c.match(key);
  history.replaceState(null, '', '#/lichaam');
  if (!res) return;
  await c.delete(key);
  importImage(await res.blob());
}
