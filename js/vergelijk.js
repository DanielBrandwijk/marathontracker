// Gepland tegenover gelopen: welke training uit het schema hoort bij deze loop, en hoe ging hij?
import * as store from './store.js';
import * as plan from './plan.js';
import { build, P } from './workouts.js';
import { riegel } from './prognose.js';
import { MARGE_HR } from './check.js';
import { mondayOf, daysBetween, fmtKm, fmtPace, fmtDur, esc } from './util.js';

const QUAL = ['DR', 'IV', 'MT', 'MAX'];
const NAME = { DR: 'drempel', IV: 'interval', MT: 'marathontempo', MAX: 'voluit' };
const MARGE = 4; // seconden per km speling
const range = (z, date) => { if (z === 'MT') { const s = plan.mtSec(date); return [s - 5, s + 5]; } const m = (P[z] ? P[z].p : '').match(/(\d+):(\d+)-(\d+):(\d+)/); return m ? [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]] : null; };

// Zoekt de geplande training bij een loop. Bij meer lopen op één dag telt de langste.
export function planFor(a, all = store.all('act')) {
  if (!a || a.category !== 'run' || !(a.distanceKm >= 3)) return null;
  const w = plan.weeks().find((x) => x.start === mondayOf(a.date));
  if (!w) return null;
  const race = plan.raceIn(w);
  if (race && race.date === a.date) return null;
  // Zelf aangegeven dat het een test was: dan telt dat, wat er ook in het schema stond.
  if (a.testKm) return { slot: 'test', off: daysBetween(w.start, a.date), text: `Test: ${a.testKm > 21 ? 'halve marathon' : a.testKm + ' km'} voluit`, km: a.testKm, w, segs: [{ z: 'MAX', km: a.testKm }] };
  const list = plan.actsInWeek(all, w.start).filter((x) => x.category === 'run');
  if (list.some((x) => x.id !== a.id && x.date === a.date && (x.distanceKm || 0) > a.distanceKm)) return null;
  const off = daysBetween(w.start, a.date);
  const ranWed = list.some((x) => daysBetween(w.start, x.date) === 2);
  const hard = /interval|tempo/i.test(a.type || '');
  let slot = null;
  if (plan.eigenDagen(w)) {
    // Zelf gekozen dagen: de loop hoort bij de training van die dag. Een loop in het weekend mag ook de lange loop zijn.
    const lang = plan.dagen(w).lang, d = plan.runSlots(w).find((x) => x.off === off && x.km);
    slot = d ? d.slot : off >= 5 && !list.some((x) => daysBetween(w.start, x.date) === lang) ? 'lang' : null;
  } else if (off === 2) slot = 'wo';
  else if (off >= 5) slot = 'lang';
  else if (off === 1 && !ranWed) slot = 'wo';
  else if (off === 3) slot = hard && !ranWed ? 'wo' : 'vr';
  else if (off === 4) slot = 'vr';
  if (!slot || (race && slot === 'lang')) return null;
  const s = plan.runSlots(w).find((x) => x.slot === slot);
  if (!s || !s.km) return null;
  const b = build(s.text, s.km);
  return b ? { ...s, w, segs: b.segs } : null;
}

// Hoeveel verder dan gepland was de lange duurloop? null = niet van toepassing.
export function longOver(a, all) {
  const p = planFor(a, all);
  if (!p || p.slot !== 'lang') return null;
  const over = a.distanceKm - p.km;
  return over >= 3 && a.distanceKm > p.km * 1.2 ? { over, km: a.distanceKm, plan: p.km, share: a.distanceKm / p.km - 1 } : null;
}

// ---- blokken zoeken: de n snelste, niet overlappende stukken van de geplande lengte ----
const STEP = 5;
function grid(s) {
  const { time, distance, hr } = s;
  if (!time || !distance || time.length < 20 || time.length !== distance.length) return null;
  const t0 = time[0], n = Math.floor((time[time.length - 1] - t0) / STEP) + 1;
  const D = new Float64Array(n), H = new Float64Array(n + 1), C = new Float64Array(n + 1);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i * STEP;
    while (j < time.length - 2 && time[j + 1] < t) j++;
    const a = time[j], b = time[j + 1], r = b > a ? Math.min(1, Math.max(0, (t - a) / (b - a))) : 0;
    D[i] = (distance[j] || 0) + r * ((distance[j + 1] || 0) - (distance[j] || 0));
    const h = hr && hr[j] > 40 ? hr[j] : 0;
    H[i + 1] = H[i] + h; C[i + 1] = C[i] + (h ? 1 : 0);
  }
  return { D, H, C, n };
}
export function findBlocks(s, { count, sec, km, gap = 0, last = false }) {
  const g = grid(s);
  if (!g) return null;
  const { D, H, C, n } = g;
  // begin van een blok dat op t eindigt
  const st = new Int32Array(n).fill(-1);
  if (sec) { const w = Math.round(sec / STEP); for (let t = w; t < n; t++) st[t] = t - w; } else {
    const m = km * 1000; let p = 0;
    for (let t = 0; t < n; t++) { while (p < t && D[t] - D[p + 1] >= m) p++; if (D[t] - D[p] >= m) st[t] = p; }
  }
  const make = (t) => { const b = st[t]; const d = (D[t] - D[b]) / 1000, dur = (t - b) * STEP, c = C[t + 1] - C[b]; return { from: b * STEP, sec: dur, km: d, pace: dur / d, hr: c ? (H[t + 1] - H[b]) / c : null }; };
  if (last) return st[n - 1] >= 0 ? [make(n - 1)] : [];
  const G = Math.round(gap / STEP);
  for (let k = count; k > 0; k--) {
    const f = [new Float64Array(n)], pick = [null];
    for (let i = 1; i <= k; i++) {
      const cur = new Float64Array(n).fill(-1), ch = new Int8Array(n);
      for (let t = 0; t < n; t++) {
        if (t) cur[t] = cur[t - 1];
        const b = st[t]; if (b < 0) continue;
        const before = i === 1 ? 0 : (b - G >= 0 ? f[i - 1][b - G] : -1);
        if (before < 0) continue;
        const v = before + (D[t] - D[b]) / ((t - b) * STEP);
        if (v > cur[t]) { cur[t] = v; ch[t] = 1; }
      }
      f.push(cur); pick.push(ch);
    }
    if (f[k][n - 1] < 0) continue; // past niet: probeer één blok minder
    const out = []; let t = n - 1;
    for (let i = k; i > 0; i--) { while (!pick[i][t]) t--; out.unshift(make(t)); t = st[t] - G; }
    return out;
  }
  return [];
}

// ---- beoordeling ----
/** Lopen die bij dezelfde training horen: zelfde dag, met hooguit anderhalf uur ertussen. Het horloge kan een training in delen opslaan. */
export function delen(a, all = store.all('act')) {
  const min = (x) => (/^\d\d:\d\d/.test(x.time || '') ? Number(x.time.slice(0, 2)) * 60 + Number(x.time.slice(3, 5)) : null);
  if (min(a) == null) return [a];
  const dag = all.filter((x) => x.category === 'run' && x.date === a.date && min(x) != null).sort((x, y) => min(x) - min(y));
  const groepen = [];
  for (const x of dag) {
    const g = groepen[groepen.length - 1], v = g && g[g.length - 1];
    if (v && min(x) - (min(v) + (v.durationSec || 0) / 60) <= 90) g.push(x); else groepen.push([x]);
  }
  return groepen.find((g) => g.some((x) => x.id === a.id)) || [a];
}

// Geeft { p, kind:'blokken'|'rustig', code, label, text, rows[], extra[] }.
export function compare(a, s = null, all) {
  const p = planFor(a, all);
  if (!p) return null;
  const extra = [], EASY_HR = plan.easyHr(), grens = EASY_HR + MARGE_HR;
  const over = longOver(a, all);
  const stuk = delen(a, all), samen = stuk.reduce((t, x) => t + (x.distanceKm || 0), 0);
  if (stuk.length > 1) extra.push({ code: 'info', t: `Je horloge sloeg deze training op in ${stuk.length} delen, samen ${fmtKm(samen, 1)} km.` });
  const diff = samen - p.km;
  if (over) extra.push({ code: 'warn', t: `${fmtKm(over.over, 0)} km langer dan gepland. Dat kost dagen extra herstel. Houd de volgende loop kort en rustig.` });
  else if ((p.w.status || 'normaal') === 'normaal' && diff < -Math.max(1.5, p.km * 0.2)) extra.push({ code: 'warn', t: `${fmtKm(-diff, 1)} km korter dan gepland. Haal het niet in; ga gewoon verder met het schema.` });

  const q = p.segs.filter((x) => QUAL.includes(x.z));
  if (!q.length) {
    // Rustig: het gaat om de hartslag, niet om het tempo.
    let share = null;
    if (s && s.hr && s.time) {
      let ok = 0, tot = 0;
      for (let i = 1; i < s.time.length; i++) { const dt = Math.min(10, s.time[i] - s.time[i - 1]); if (s.hr[i] > 40 && dt > 0) { tot += dt; if (s.hr[i] < grens) ok += dt; } }
      if (tot) share = ok / tot;
    }
    if (share != null) {
      const pc = Math.round(share * 100);
      const code = pc >= 80 ? 'good' : pc >= 50 ? 'warn' : 'bad';
      return { p, kind: 'rustig', code, label: `${pc}% rustig`, extra, rows: [],
        text: pc >= 80 ? `Je bleef ${pc}% van de tijd rond of onder ${EASY_HR} bpm. Precies de bedoeling.` : `Je bleef ${pc}% van de tijd rond of onder ${EASY_HR} bpm. Streef naar minstens 80%: begin langzamer en wandel even als je hartslag te hoog wordt.` };
    }
    if (a.avgHr) {
      const ok = a.avgHr < grens;
      return { p, kind: 'rustig', code: ok ? 'good' : 'warn', label: ok ? 'Rustig gebleven' : 'Te hard', extra, rows: [], text: `Gemiddeld ${Math.round(a.avgHr)} bpm; gepland was onder ${EASY_HR}.` };
    }
    return { p, kind: 'rustig', code: extra.length ? 'warn' : 'good', label: 'Gelopen', extra, rows: [], text: 'Er is geen hartslag bekend van deze loop.' };
  }

  const z = q[0].z, tgt = range(z, a.date), count = q.length;
  const i0 = p.segs.indexOf(q[0]);
  const between = count > 1 ? p.segs[i0 + 1] : null;
  const gap = between ? (between.sec || between.km * 390) * 0.5 : 0;
  const last = count === 1 && p.segs[p.segs.length - 1] === q[0];
  const found = s ? findBlocks(s, { count, sec: q[0].sec, km: q[0].km, gap, last }) : null;
  const size = q[0].sec ? `${q[0].sec / 60} min` : `${fmtKm(q[0].km)} km`;
  const goal = tgt ? `${fmtPace(tgt[0])}–${fmtPace(tgt[1])}/km` : 'voluit';
  const head = `${count > 1 ? count + '×' : ''}${size} ${NAME[z]}${tgt ? ` op ${goal}` : ''}`;
  if (!found) return { p, kind: 'blokken', code: 'now', label: 'Gelopen', head, extra, rows: [], text: 'Zonder meetpunten per seconde kan de app de blokken niet nakijken.' };
  if (z === 'MAX') {
    if (!found.length) return { p, kind: 'blokken', code: 'warn', label: 'Niet gevonden', head, extra, rows: [], text: stuk.length > 1 ? `Geen van de delen is ${size} lang. Daarom telt dit niet als test.` : `Deze loop was te kort voor de test van ${size}.` };
    const b = found[0];
    return { p, kind: 'blokken', code: 'good', label: fmtDur(b.sec), head, extra, rows: [{ ...b, n: 1, st: 'ok' }], text: `Je snelste ${size}: ${fmtDur(b.sec)}. Omgerekend naar de marathon is dat ${fmtDur(riegel(b.sec, b.km))}.` };
  }
  const rows = q.map((_, i) => {
    const b = found[i];
    if (!b) return { n: i + 1, st: 'mis' };
    const st = b.pace > tgt[1] + 45 ? 'mis' : b.pace > tgt[1] + MARGE ? 'langzaam' : b.pace < tgt[0] - MARGE ? 'snel' : 'ok';
    return { ...b, n: i + 1, st };
  });
  const c = (k) => rows.filter((r) => r.st === k).length;
  const ok = c('ok'), fast = c('snel'), slow = c('langzaam'), mis = c('mis');
  let text;
  if (mis === count) text = 'De app vindt geen blokken op tempo in deze loop. Liep je rustig, dan klopt dat.';
  else if (ok === count) text = count > 1 ? 'Alle blokken op tempo. Netjes verdeeld.' : 'Precies op tempo.';
  else if (mis) text = `${count - mis} van de ${count} blokken gevonden. Minder blokken is prima als je lijf het aangaf.`;
  else if (count > 1 && rows[0].st !== 'langzaam' && rows[count - 1].st === 'langzaam') text = 'Je begon goed, maar het tempo zakte weg. Loop de eerste blokken aan de langzame kant van het tempo.';
  else if (fast > slow) text = `Sneller dan de bedoeling. Dat voelt goed, maar kost meer herstel en levert niet meer op. Blijf op ${goal}.`;
  else if (slow) text = 'Iets langzamer dan gepland. Was de hartslag wel goed, dan is dat geen probleem.';
  else text = 'Bijna alles op tempo.';
  const code = mis === count ? 'now' : ok === count ? 'good' : 'warn';
  return { p, kind: 'blokken', code, label: count > 1 ? `${ok} van ${count} op tempo` : ok ? 'Op tempo' : fast ? 'Te snel' : slow ? 'Te langzaam' : 'Niet herkend', head, extra, rows, text };
}

const ST = { ok: ['good', '✓ op tempo'], snel: ['warn', '↑ te snel'], langzaam: ['warn', '↓ te langzaam'], mis: ['now', '– niet herkend'] };
export function cardHtml(a, s = null) {
  const r = compare(a, s);
  if (!r) return '';
  const showRows = r.rows.length && !(r.rows.length === 1 && r.rows[0].st === 'mis');
  return `<section class="card"><div class="card-head"><h2>Gepland en gelopen</h2><span class="badge b-${r.code}">${esc(r.label)}</span></div>
    <div class="versus"><div><small>Gepland</small><b>${esc(r.p.text)}</b><span>${fmtKm(r.p.km)} km</span></div><div><small>Gelopen</small><b>${fmtKm(a.distanceKm, 1)} km</b><span>${fmtPace(a.durationSec / a.distanceKm)}/km gemiddeld</span></div></div>
    <p>${esc(r.text)}</p>
    ${showRows ? `<div class="tbl-wrap"><table><thead><tr><th>Blok</th><th class="num">Tempo</th><th class="num">Hartslag</th><th></th></tr></thead><tbody>
      ${r.rows.map((x) => `<tr><td>${x.n}</td><td class="num">${x.pace ? fmtPace(x.pace) : '–'}</td><td class="num">${x.hr ? Math.round(x.hr) : '–'}</td><td class="st-${ST[x.st][0]}">${r.p.segs.some((g) => g.z === 'MAX') ? fmtDur(x.sec) : ST[x.st][1]}</td></tr>`).join('')}
      </tbody></table></div><p class="muted small">Doel: ${esc(r.head)}. De app zoekt zelf de snelste stukken van die lengte.${a.indoor ? ' Op de loopband meet je horloge het tempo minder precies; ga bij twijfel uit van de band en je hartslag.' : ''}</p>` : ''}
    ${r.extra.map((x) => `<p class="note-${x.code}">${esc(x.t)}</p>`).join('')}</section>`;
}
