// Eén zin per loop: wat valt op, en hoe zeker is dat? Beschrijft alleen, zonder oorzaak of medische uitspraak.
import { fmtKm } from './util.js';

const pct = (v) => (Math.abs(v) < 0.05 ? '0' : (v > 0 ? '+' : '−') + fmtKm(Math.abs(v), 1)) + '%';
const gem = (l) => l.reduce((s, v) => s + v, 0) / l.length;
export const MIN_ANDERE = 3;
const OP = { rustig: 'Op je rustige tempo', duur: 'Op je duurlooptempo', marathon: 'Op marathontempo' };

/**
 * d: { oordeel, controle, anderen: [drift van andere rustige lopen op dezelfde ondergrond],
 *      cadans: { groep, stappen, n, anderen: [stappen per andere loop in deze groep] } | null }
 * Geeft { zin, zeker: 'laag' | 'redelijk', reden }. Eén loop wordt nooit "hoog".
 */
export function vatSamen({ oordeel: o, controle: c, anderen = [], cadans = null }) {
  const min = [];
  const laag = (r) => min.push(r);
  let zin;
  if (o.kan) {
    const m = c.maten, stil = c.stops.filter((s) => !s.rand).reduce((s, x) => s + x.tot - x.van, 0);
    if (anderen.length < MIN_ANDERE) {
      zin = `Je hartslagdrift was ${pct(o.drift)}, maar er zijn nog te weinig andere rustige lopen om dit mee te vergelijken.`;
      laag('er is weinig om mee te vergelijken');
    } else {
      const g = gem(anderen), v = o.drift - g;
      zin = Math.abs(v) < 2 ? `Je hartslagdrift was ${pct(o.drift)}, ongeveer gelijk aan je gemiddelde van ${pct(g)}.`
        : `Je hartslagdrift was ${pct(o.drift)}, ${v > 0 ? 'hoger' : 'lager'} dan je gemiddelde van ${pct(g)}.`;
      if (anderen.length < 5) laag('er zijn nog maar weinig lopen om mee te vergelijken');
    }
    if ((c.ontbreekt + c.raar) / c.totaal > 0.03) laag('een deel van de hartslag telt niet mee');
    if (stil > 300) laag('je stond langer dan 5 minuten stil');
    const [a, b] = m.helften;
    if (a.stijging != null && b.stijging != null && Math.abs(a.stijging - b.stijging) > 30) laag('je klom in de ene helft meer dan in de andere');
  } else if (cadans && cadans.n >= 2) {
    const s = Math.round(cadans.stappen);
    if (cadans.anderen.length < MIN_ANDERE) {
      zin = `${OP[cadans.groep]} zette je ${s} stappen per minuut, maar er zijn nog te weinig andere lopen om dit mee te vergelijken.`;
      laag('er is weinig om mee te vergelijken');
    } else {
      const g = gem(cadans.anderen), v = cadans.stappen - g;
      zin = Math.abs(v) < 3 ? `${OP[cadans.groep]} zette je ${s} stappen per minuut, ongeveer gelijk aan je gemiddelde van ${Math.round(g)}.`
        : `${OP[cadans.groep]} zette je ${s} stappen per minuut, ${v > 0 ? 'meer' : 'minder'} dan je gemiddelde van ${Math.round(g)}.`;
    }
    if (cadans.n < 5) laag(`het gaat om maar ${cadans.n * 2} minuten`);
  } else {
    zin = o.code === 'wissel' ? 'Je tempo wisselde sterk, daarom is deze loop niet te vergelijken met je rustige lopen.'
      : c.geenHs || c.teVeel ? 'Er ontbreekt te veel hartslag om iets over deze loop te zeggen.'
        : 'Er zijn te weinig vergelijkbare stukken om iets over deze loop te zeggen.';
    laag('er is te weinig om op te rekenen');
  }
  return { zin, zeker: min.length ? 'laag' : 'redelijk', reden: min.length ? min[0] : 'er zijn genoeg lopen om mee te vergelijken, maar het blijft één loop' };
}
