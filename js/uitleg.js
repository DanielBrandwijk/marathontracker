// Korte uitleg van de kleuren en woorden in de app (staat bij Meer).
import { easyHr } from './plan.js';
import { MARGE_HR } from './check.js';

const rij = (w, t) => `<li><b>${w}</b><span>${t}</span></li>`;
export const html = () => `<h3>Kleuren in het schema</h3><ul class="woorden">
  ${rij('Op koers', 'Minstens 90% van de kilometers en van de lange loop.')}
  ${rij('Te veel', 'Meer dan 15% te veel kilometers, of een lange loop die minstens 3 km en 20% te lang was. Zo’n sprong vergroot de kans op een blessure.')}
  ${rij('Bijna', 'Minstens 70% van de kilometers.')}
  ${rij('Achter', 'Minder dan 70%. Haal het niet in, ga gewoon verder met het schema.')}</ul>
  <h3>Woorden</h3><ul class="woorden">
  ${rij('Rustig', `Onder ${easyHr()} hartslagen per minuut (bpm). Tot ${MARGE_HR - 1} slagen erboven telt nog als rustig. De grens pas je aan bij Instellingen.`)}
  ${rij('Drempel', 'Stevig tempo dat je ongeveer een uur kunt volhouden.')}
  ${rij('Dribbel', 'Heel rustig joggen tussen twee snelle stukken.')}
  ${rij('Voluit', 'Zo snel als je die afstand kunt lopen. Alleen bij een test of wedstrijd.')}
  ${rij('HRV', 'Kleine verschillen tussen je hartslagen in de nacht. Lager dan normaal betekent vaak dat je lijf nog aan het herstellen is.')}
  ${rij('Vorm', 'Je opgebouwde conditie min je vermoeidheid. Onder −30 ben je erg moe, boven 0 ben je fris.')}
  ${rij('Prognose', 'Je tijd op een kortere afstand omgerekend naar de marathon, met de formule van Riegel. Alleen een test of wedstrijd geeft een eerlijk getal.')}
  ${rij('Meters per hartslag', 'Hoeveel meter je per hartslag aflegt. Hoger betekent dat je zuiniger loopt.')}
  ${rij('Hartslagdrift', 'Hoeveel meer hartslagen de tweede helft van een rustige loop kost bij hetzelfde tempo. Lager is stabieler.')}
  ${rij('Cadans', 'Het aantal stappen per minuut. Er is geen ideale waarde.')}
  ${rij('Taper', 'De laatste weken voor de marathon, waarin je minder loopt om uitgerust te starten.')}</ul>`;
