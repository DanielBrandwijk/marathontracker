// Zorgt dat de app ook zonder internet opent.
const CACHE = 'marathontracker-v37';
// 3D-bestanden van de krachtoefeningen: blijven staan bij een update. Verhoog het nummer (ook in js/kracht.js) als bestaande bestanden veranderen.
const KRACHT = 'marathontracker-kracht-1';
const SHARED = 'gedeeld';
const ASSETS = [
  './', './index.html', './styles.css', './config.js', './manifest.webmanifest',
  './js/app.js', './js/store.js', './js/sync.js', './js/inloglink.js', './js/util.js', './js/garmin.js',
  './js/plan.js', './js/charts.js', './js/body.js', './js/bereikt.js', './js/check.js', './js/rapport.js', './js/koppeling.js', './js/prognose.js', './js/samenvatting.js', './js/groot.js', './js/schoenen.js', './js/fitness.js', './js/terugblik.js', './js/detail.js', './js/coach.js', './js/workouts.js', './js/vergelijk.js', './js/voorbeelden.js', './js/voeding.js', './js/aanpassen.js', './js/wedstrijd.js', './js/kracht.js', './js/krachttraining.js', './js/oefeningen.js', './js/routes.js', './js/test.js', './js/doel.js', './js/migraine.js', './js/loopanalyse.js', './js/fit.js', './js/koppelfit.js', './js/loopopslag.js', './js/meting.js', './js/drift.js', './js/cadans.js', './js/looptekst.js', './js/loopbackup.js', './js/meethaal.js', './js/uitleg.js', './volg/kaart.js', './volg/geo.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('marathontracker-') && k !== CACHE && k !== KRACHT).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Eerst het netwerk (zodat updates direct doorkomen), na 4 seconden of zonder verbinding de opgeslagen versie.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Een meting gedeeld vanuit Fitdays: bewaar de afbeelding even en open het tabblad Lichaam.
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/delen')) {
    e.respondWith((async () => {
      try {
        const fd = await req.formData();
        const file = fd.getAll('meting').find((f) => f && f.size);
        if (file) {
          const c = await caches.open(SHARED);
          await c.put(new URL('gedeelde-meting', self.registration.scope).href, new Response(file, { headers: { 'content-type': file.type || 'image/png' } }));
        }
      } catch (err) { /* niets bewaard */ }
      return Response.redirect(new URL('./#/lichaam/gedeeld', self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  const pad = url.href.slice(self.registration.scope.length);
  if (pad === 'js/kracht-speler.js' || (pad.startsWith('kracht/') && !pad.endsWith('bestanden.json'))) {
    e.respondWith((async () => {
      const kast = await caches.open(KRACHT);
      const al = await kast.match(req);
      if (al) return al;
      const res = await fetch(req);
      if (res.ok) await kast.put(req, res.clone()).catch(() => { /* opslag vol */ });
      return res;
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Altijd navragen of er iets nieuws is, anders mengt de browser oude en nieuwe bestanden.
    const network = fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' })).then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 4000));
    try {
      const res = await Promise.race([network, timeout]);
      if (res) return res;
    } catch (err) { /* offline */ }
    const cached = await cache.match(req, { ignoreSearch: true })
      || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
    if (cached) return cached;
    return network;
  })());
});
