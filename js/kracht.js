// Kracht: lijst met oefeningen en per oefening een 3D-model dat je kunt draaien. De speler en modellen laden pas als je ze nodig hebt.
import { OEFENINGEN, GROEPEN, SPIEREN } from './oefeningen.js';
import { KNIE, training, weekVan, doelTekst } from './krachttraining.js';
import * as check from './check.js';
import { esc, todayISO, fmtDate, addDays } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
const SPIERKLEUR = 0xff5a4e;
const TEMPO = [[1, 'Normaal'], [0.5, 'Half'], [0.25, 'Kwart']];
let groep = 'alles', zoek = '';
let speler = null, canvas = null; // één speler voor alle oefeningen: telefoons geven maar een paar 3D-vensters
let lijstY = null;                // waar je in de lijst was, voor als je teruggaat
let vanaf = '';                   // 'ma' of 'do' als je vanuit een training komt
let open = null;                  // { o, fout, fouteVorm, spier, klaar }

const plat = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const spierNaam = (n) => SPIEREN[n] || n;

export function render(view, id) {
  const o = id && OEFENINGEN.find((x) => x.id === id);
  if (o) toonOefening(view, o); else if (id === 'ma' || id === 'do') toonTraining(view, id); else toonLijst(view);
}

// Wegklikken zet de animatie stil, anders blijft hij op de achtergrond rekenen.
window.addEventListener('hashchange', () => {
  if (open && location.hash !== '#/kracht/' + open.o.id) { open = null; if (speler) speler.pause(); }
});

// ---------- lijst ----------
function lijstHtml() {
  const term = plat(zoek.trim());
  const past = OEFENINGEN.filter((o) => (groep === 'alles' || (groep === 'knie' ? KNIE.has(o.id) : o.groep === groep))
    && (!term || plat([o.naam, o.met, ...o.spieren.map((s) => spierNaam(s[0]))].join(' ')).includes(term)));
  if (!past.length) return '<section class="card"><p class="empty">Geen oefening gevonden.</p></section>';
  return (groep === 'knie' && !term ? knieHtml() : '') + Object.entries(GROEPEN).map(([k, naam]) => {
    const rij = past.filter((o) => o.groep === k);
    return rij.length ? `<section class="card"><div class="group-head"><h2>${naam}</h2><span class="muted">${rij.length}</span></div>
      <ul class="krlijst">${rij.map((o) => `<li><a href="#/kracht/${o.id}"><span><b>${esc(o.naam)}</b><small>${esc(spierNaam(o.spieren[0][0]))}${o.spieren[1] ? ', ' + esc(spierNaam(o.spieren[1][0]).toLowerCase()) : ''}</small></span><span class="krmet">${esc(o.met)}</span></a></li>`).join('')}</ul></section>` : '';
  }).join('');
}

function knieHtml() {
  return `<section class="card"><h2>Advies voor je knieën</h2>${knieAdvies()}</section>`;
}
function knieAdvies() {
  return `<ul class="kruitleg">
    <li><b>Train ze twee keer per week.</b> Sterke bovenbenen, heupen en kuiten vangen meer op bij het lopen. Reken op zes tot twaalf weken voor je verschil merkt.</li>
    <li><b>Kijk naar je knie.</b> Laat hem in de richting van je tenen wijzen en niet naar binnen vallen.</li>
    <li><b>Begin klein.</b> Eerst minder diep en zonder gewicht, daarna dieper en pas dan zwaarder.</li>
    <li><b>Pas op met bijtellen.</b> Verhoog niet in dezelfde week je kilometers en je gewicht op beenoefeningen.</li>
    <li><b>Loop met kortere passen.</b> Ongeveer 5% meer passen per minuut op hetzelfde tempo geeft minder druk op je knie.</li>
    <li><b>Licht gevoel mag.</b> Hoogstens 3 op een schaal van 10, en de volgende ochtend weer weg. Is het erger, neem dan minder gewicht of diepte.</li></ul>
    <p class="note-warn">Ga naar je huisarts of fysiotherapeut als je knie dik wordt, op slot schiet of erdoorheen zakt, als je er niet op kunt staan, of als de pijn na twee weken rustiger aan doen blijft. Dit is algemeen advies.</p>`;
}

// ---------- offline bewaren ----------
const KAST = 'marathontracker-kracht-1'; // zelfde naam als in sw.js
let bezig = false;

async function ontbrekend() {
  const lijst = await (await fetch('kracht/bestanden.json')).json();
  const kast = await caches.open(KAST);
  const heb = new Set((await kast.keys()).map((r) => r.url));
  const alle = ['js/kracht-speler.js', ...lijst.bestanden.map((f) => 'kracht/' + f)].map((f) => new URL(f, document.baseURI).href);
  return { alle, over: alle.filter((u) => !heb.has(u)), kast, mb: Math.round(lijst.bytes / 1e6) };
}

async function offlineKaart(view) {
  const vak = $('#krOffline', view);
  if (!vak || bezig || !('caches' in window) || !navigator.serviceWorker) return;
  let s;
  try { s = await ontbrekend(); } catch (e) { vak.innerHTML = ''; return; } // zonder internet valt er niets op te halen
  if (!vak.isConnected || bezig) return;
  if (!s.over.length) { vak.innerHTML = '<p class="muted">✓ Alle oefeningen staan op dit apparaat en werken zonder internet.</p>'; return; }
  const deel = s.over.length < s.alle.length;
  vak.innerHTML = `<section class="card"><h2>Zonder internet gebruiken</h2><p class="muted">${deel ? `Nog ${s.over.length} van de ${s.alle.length} bestanden te bewaren.` : `Bewaart alle oefeningen op dit apparaat, ongeveer ${s.mb} MB. Doe dit het liefst op wifi.`}</p>
    <button type="button" class="btn btn-secondary">${deel ? 'De rest bewaren' : 'Alles bewaren'}</button></section>`;
  $('button', vak).addEventListener('click', () => bewaar(view, s));
}

async function bewaar(view, { alle, over, kast }) {
  if (bezig) return;
  bezig = true;
  const zeg = (html) => { const v = document.getElementById('krOffline'); if (v) v.innerHTML = html; };
  let klaar = alle.length - over.length, fout = '';
  const rij = [...over];
  const toon = () => zeg(`<section class="card"><h2>Bewaren…</h2><div class="track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(klaar / alle.length * 100)}" aria-label="Oefeningen bewaren"><div class="fill fill-good" style="width:${klaar / alle.length * 100}%"></div></div><p class="muted">${klaar} van ${alle.length} bestanden. Laat de app open.</p></section>`);
  toon();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await Promise.all([1, 2, 3, 4].map(async () => {
    while (rij.length && !fout) {
      const u = rij.shift();
      try {
        const r = await fetch(u);
        if (!r.ok) throw new Error(r.status);
        await kast.put(u, r);
        klaar++;
        toon();
      } catch (e) { fout = e.name === 'QuotaExceededError' ? 'Er is te weinig ruimte op dit apparaat.' : 'De verbinding viel weg. Wat al bewaard is, blijft staan.'; }
    }
  }));
  bezig = false;
  await offlineKaart(document);
  if (fout) { const v = document.getElementById('krOffline'); if (v) v.insertAdjacentHTML('afterbegin', `<p class="note-warn" role="alert">${fout}</p>`); }
}

// ---------- training ----------
function toonTraining(view, dag) {
  const start = weekVan(dag, todayISO()), knie = check.knie(), rood = (check.warning() || {}).level === 'bad';
  const t = training(dag, start, knie), geen = rood || t.week.soort === 'geen';
  vanaf = dag;
  const code = { gewoon: 'good', geen: 'bad' }[t.week.soort] || 'warn';
  view.innerHTML = `<a class="link back" href="#/kracht">← Krachtoefeningen</a><h1>${t.naam}: ${t.titel.toLowerCase()}</h1>
    <p class="lead">${fmtDate(addDays(start, dag === 'ma' ? 0 : 3))}${geen ? '' : ` · ongeveer ${t.minuten} minuten`}</p>
    ${knie && !rood && !(check.warning() || {}).mig ? '' : check.warningHtml()}
    ${rood ? '' : `<section class="card"><span class="pill pill-${code}">${t.week.titel}</span><p>${t.week.tekst}</p>${geen ? '' : `<p class="muted">${t.start}</p>`}</section>`}
    ${knie && !geen ? `<section class="card warncard w-warn"><h2>Rustig aan met je knie</h2><p>Je gaf net kniepijn door. ${dag === 'do' ? 'Daarom doe je de leg press lichter en de muurzit in plaats van de step-down.' : 'Deze training is licht voor je knieën.'} Doet een oefening meer pijn dan 3 op 10, sla hem dan over.</p><details class="table"><summary>Advies voor je knieën</summary>${knieAdvies()}</details></section>` : ''}
    ${geen ? '' : t.delen.map(([naam, lijst]) => `<section class="card"><h2>${naam}</h2><ul class="krlijst">${lijst.map((x) => {
      const o = OEFENINGEN.find((y) => y.id === x.id);
      return `<li><a href="#/kracht/${o.id}"><span><b>${esc(o.naam)}</b><small>${esc(o.met)} · rust ${x.rust >= 120 ? x.rust / 60 + ' min' : x.rust + ' sec'}</small></span><span class="krdoel">${doelTekst(x)}</span></a></li>`;
    }).join('')}</ul></section>`).join('') + (t.knie && !knie ? `<p class="hint">${t.knie}</p>` : '')}`;
  view.querySelectorAll('.krlijst').forEach((l) => l.addEventListener('click', (e) => { if (e.target.closest('a')) lijstY = window.scrollY; }));
  window.scrollTo(0, lijstY || 0);
  lijstY = null;
}
const trainingKnop = (dag) => {
  const t = training(dag, weekVan(dag, todayISO()), check.knie());
  return `<a class="card cardlink" href="#/kracht/${dag}"><h2>${t.naam}</h2><p class="muted">${t.titel}<br>${t.week.soort === 'geen' ? 'Deze week niet' : `±${t.minuten} min`} →</p></a>`;
};

function toonLijst(view) {
  vanaf = '';
  view.innerHTML = `<a class="link back" href="#/trainingen">← Trainingen</a><h1>Kracht</h1>
    ${(check.warning() || {}).level === 'bad' ? check.warningHtml() : ''}
    <div class="krdagen">${trainingKnop('ma')}${trainingKnop('do')}</div>
    <div id="krOffline"></div>
    <h2>Alle oefeningen</h2>
    <label class="field"><span>Zoeken</span><input id="krZoek" type="text" enterkeyhint="search" autocomplete="off" placeholder="Bijvoorbeeld kuiten of dumbbell" value="${esc(zoek)}"></label>
    <div class="chips" role="group" aria-label="Groep">${[['alles', 'Alles'], ['knie', 'Knieën'], ...Object.entries(GROEPEN)].map(([k, l]) => `<button class="chip" type="button" data-groep="${k}" aria-pressed="${groep === k}">${l}</button>`).join('')}</div>
    <div id="krLijst">${lijstHtml()}</div>`;
  $('#krLijst', view).addEventListener('click', (e) => { if (e.target.closest('a')) lijstY = window.scrollY; });
  if (lijstY !== null) { window.scrollTo(0, lijstY); lijstY = null; }
  offlineKaart(view);
  const ververs = () => { $('#krLijst', view).innerHTML = lijstHtml(); };
  $('#krZoek', view).addEventListener('input', (e) => { zoek = e.target.value; ververs(); });
  view.querySelectorAll('[data-groep]').forEach((b) => b.addEventListener('click', () => {
    groep = b.dataset.groep;
    view.querySelectorAll('[data-groep]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    ververs();
  }));
}

// ---------- oefening ----------
function toonOefening(view, o) {
  // Bij synchroniseren wordt het scherm opnieuw getekend: laat een lopende oefening dan staan.
  if (open && open.o === o && $('#krDoek', view)) return;
  open = { o, fout: null, fouteVorm: true, spier: 0, klaar: false };
  const inTraining = vanaf && training(vanaf, weekVan(vanaf, todayISO()), check.knie()).delen.flatMap((d) => d[1]).find((x) => x.id === o.id);
  const doel = inTraining ? doelTekst(inTraining) : '';
  view.innerHTML = `<a class="link back" href="#/kracht${vanaf ? '/' + vanaf : ''}">← ${vanaf ? 'Training' : 'Oefeningen'}</a><h1>${esc(o.naam)}</h1>
    <p class="lead">${doel ? `<b>${doel}</b> · ` : ''}${esc(GROEPEN[o.groep])} · ${esc(o.met)}</p>
    <section class="card krspeler">
      <div class="krdoek" id="krDoek"><p class="krmelding" id="krMelding" role="status">Oefening laden…</p></div>
      <div class="krvorm" id="krVorm" hidden>
        <button type="button" class="chip" data-vorm="fout">✕ Zo niet</button><button type="button" class="chip" data-vorm="goed">✓ Zo wel</button><button type="button" class="chip" data-vorm="terug">Hele oefening</button>
      </div>
      <input id="krTijd" class="krtijd" type="range" min="0" max="1" value="0" aria-label="Plaats in de beweging" disabled>
      <div class="krknoppen"><button type="button" class="btn btn-primary" id="krSpeel" disabled>Pauze</button>
        <div class="krtempo" role="group" aria-label="Snelheid">${TEMPO.map(([v, l]) => `<button type="button" class="chip" data-tempo="${v}" aria-pressed="false">${l}</button>`).join('')}</div></div>
      <p class="muted krtip">Veeg opzij om te draaien, knijp om in te zoomen.</p>
    </section>
    <section class="card"><h2>Zo doe je het</h2><ol class="kruitleg">${o.uitleg.map((u) => `<li>${esc(u)}</li>`).join('')}</ol></section>
    <section class="card"><h2>Veelgemaakte fouten</h2><p class="muted">Tik er een aan om het verschil te zien.</p>
      <div class="chips">${o.fouten.map((f, i) => `<button type="button" class="chip" data-fout="${i}" aria-pressed="false">${esc(f[2])}</button>`).join('')}</div></section>
    <section class="card"><h2>Spieren</h2><p class="muted">Hoe voller de balk, hoe harder de spier werkt (schatting). Tik op een spier om alleen die te zien.</p>
      <ul class="krspieren">${o.spieren.map((s, i) => `<li><button type="button" data-spier="${i + 1}" aria-pressed="false"><span>${esc(spierNaam(s[0]))}</span><i><b style="width:${Math.round(s[1] * 100)}%"></b></i></button></li>`).join('')}</ul></section>`;

  window.scrollTo(0, 0);

  const klik = (sel, fn) => view.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => { if (open && open.klaar) { fn(b); knoppen(view); } }));
  klik('[data-fout]', (b) => { const i = Number(b.dataset.fout); kies(open.fout === i ? null : i); if (open.fout !== null) naarBeeld(view); });
  klik('[data-vorm]', (b) => (b.dataset.vorm === 'terug' ? kies(null) : kies(open.fout, b.dataset.vorm === 'fout')));
  klik('[data-spier]', (b) => {
    const n = Number(b.dataset.spier);
    if (open.fout !== null) kies(null);
    open.spier = open.spier === n ? 0 : n;
    speler.select(open.spier);
    if (open.spier) naarBeeld(view);
  });
  klik('[data-tempo]', (b) => { speler.speed = Number(b.dataset.tempo); });
  klik('#krSpeel', () => (speler.playing ? speler.pause() : speler.play()));
  $('#krTijd', view).addEventListener('input', (e) => { speler.pause(); speler.seek(Number(e.target.value)); knoppen(view); });
  laad(view, open);
}

function naarBeeld(view) {
  const r = $('#krDoek', view).getBoundingClientRect();
  if (r.top < 60) window.scrollTo({ top: window.scrollY + r.top - 76, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function kies(i, fouteVorm = true) {
  open.fout = i;
  open.fouteVorm = fouteVorm;
  if (i !== null && open.spier) { open.spier = 0; speler.select(0); }
  const f = i === null ? null : open.o.fouten[i];
  speler.compare(f ? { id: f[0], region: f[1] } : null, fouteVorm);
}

function knoppen(view) {
  const druk = (sel, aan) => view.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', aan(b)));
  druk('[data-fout]', (b) => open.fout === Number(b.dataset.fout));
  druk('[data-spier]', (b) => open.spier === Number(b.dataset.spier));
  druk('[data-tempo]', (b) => speler.speed === Number(b.dataset.tempo));
  druk('[data-vorm]', (b) => b.dataset.vorm === (open.fouteVorm ? 'fout' : 'goed'));
  $('#krVorm', view).hidden = open.fout === null;
  $('#krSpeel', view).textContent = speler.playing ? 'Pauze' : 'Afspelen';
}

async function laad(view, deze) {
  const melding = $('#krMelding', view);
  try {
    const { ExercisePlayer } = await import('./kracht-speler.js');
    if (open !== deze) return;
    if (!speler) {
      const doek = document.createElement('canvas');
      doek.className = 'krcanvas';
      speler = new ExercisePlayer(doek, {
        data: new URL('../kracht', import.meta.url).href, accent: SPIERKLEUR,
        onFrame: (f) => { const t = document.getElementById('krTijd'); if (t) t.value = f; }
      });
      canvas = doek;
      canvas.style.touchAction = 'pan-y'; // op en neer vegen blijft de bladzijde schuiven
    }
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '3D-voorbeeld van ' + deze.o.naam);
    canvas.style.visibility = 'hidden'; // de vorige oefening niet nog even laten zien
    $('#krDoek', view).prepend(canvas);
    const gelukt = await speler.load(deze.o.id, 'male', deze.o.spieren.map((s) => s[1]));
    if (!gelukt || open !== deze) return;
    deze.klaar = true;
    canvas.style.visibility = '';
    melding.hidden = true;
    const tijd = $('#krTijd', view);
    tijd.max = speler.frames - 1;
    tijd.disabled = false;
    $('#krSpeel', view).disabled = false;
    speler.speed = 1;
    speler.play();
    knoppen(view);
  } catch (e) {
    if (open !== deze) return;
    console.error(e);
    melding.innerHTML = `Het 3D-voorbeeld laadt niet. ${navigator.onLine ? 'Probeer het opnieuw.' : 'Je bent offline en deze oefening is nog niet bewaard op dit apparaat.'}<br><button type="button" class="btn btn-secondary btn-small">Opnieuw</button>`;
    $('button', melding).addEventListener('click', () => { melding.textContent = 'Oefening laden…'; laad(view, deze); });
  }
}
