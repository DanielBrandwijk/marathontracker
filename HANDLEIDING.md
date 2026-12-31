# Marathontracker – handleiding

Met de Marathontracker houd je je voorbereiding bij op de marathon van **zaterdag 20 maart 2027** (doel: onder 4:00) en de **Marathon Rotterdam op zondag 11 april 2027**.

De app draait in de browser en zet je als app op je telefoon. Hij werkt ook zonder internet. Je gegevens staan altijd eerst op het apparaat zelf. Zodra er verbinding is, gaan ze naar je eigen online opslag (Supabase). Zo zie je op je telefoon en je computer hetzelfde.

Je zet het één keer klaar in vier stappen. Reken op ongeveer 30 minuten. Daarna hoef je er niets meer aan te doen.

---

## Stap 1 – De app online zetten (GitHub, gratis)

1. Ga naar **github.com** en maak een gratis account aan (**Sign up**).
2. Klik rechtsboven op **+** en kies **New repository**.
   - Repository name: `marathontracker`
   - Kies **Public**. Dat is nodig voor gratis hosting. Je trainingsgegevens staan hier niet in; alleen de app zelf.
   - Klik op **Create repository**.
3. Klik op de link **uploading an existing file**.
4. Open op je computer de map `Coderen\marathontracker`. Selecteer **alles wat erin staat**, ook de map `.github`, en sleep het naar het uploadvak. Klik onderaan op **Commit changes**.
5. Ga in je repository naar **Settings → Pages**. Kies bij *Branch* de optie **main** en de map **/ (root)**. Klik op **Save**.
6. Wacht 1–2 minuten en ververs de pagina. Bovenaan staat nu je adres, bijvoorbeeld
   `https://jouwnaam.github.io/marathontracker/`. **Schrijf dit adres op.**

> Is de map `.github` niet meegekomen? Die is alleen nodig om Supabase "wakker" te houden (zie de vragen onderaan). Maak hem dan zelf aan:
> 1. Kies **Add file → Create new file**.
> 2. Typ als naam `.github/workflows/wakker-houden.yml`.
> 3. Plak de inhoud van dat bestand uit je map erin.
> 4. Klik op **Commit changes**.

## Stap 2 – Je gegevensopslag maken (Supabase, gratis)

> **Al grotendeels gedaan.** Het project `marathontracker` (Frankfurt) bestaat al, de tabel staat erin en `config.js` is al ingevuld. Je hoeft alleen nog **punt 4** hieronder te doen (punt 1–3 en 5–7 sla je over), nadat je in stap 1 je adres hebt gekregen. Open daarvoor het project op **supabase.com/dashboard**.

1. Ga naar **supabase.com** en maak een gratis account aan. Inloggen met je GitHub-account is het makkelijkst.
2. Klik op **New project**.
   - Name: `marathontracker`
   - Database password: kies er een en bewaar het goed. Je hebt het normaal niet meer nodig.
   - Region: **Central EU (Frankfurt)**
   - Klik op **Create new project** en wacht tot het klaar is.
3. Klik links op **SQL Editor**. Open het bestand `supabase-setup.sql` uit je map, kopieer alles en plak het in het venster. Klik op **Run**. Je ziet dan "Success".
4. Klik links op **Authentication → URL Configuration**. Vul bij **Site URL** je adres uit stap 1 in, bijvoorbeeld `https://jouwnaam.github.io/marathontracker/`. Klik op **Save**.
5. Het e-mailsjabloon hoef je **niet** aan te passen. Je logt in met de link in de standaardmail.
6. Klik op **Project Settings → API** (soms heet het *Data API* en *API Keys*). Kopieer twee dingen:
   - de **Project URL**, die begint met `https://` en eindigt op `.supabase.co`;
   - de **anon public**-sleutel (soms *publishable key* genoemd).
7. Ga terug naar GitHub. Open in je repository het bestand **config.js** en klik op het potloodje. Vul de twee waarden tussen de aanhalingstekens in:
   ```js
   window.MT_CONFIG = {
     supabaseUrl: 'https://abcdefgh.supabase.co',
     supabaseAnonKey: 'eyJhbGciOi...'
   };
   ```
   Klik op **Commit changes**.

## Stap 3 – Op je Android-telefoon zetten

1. Open je adres uit stap 1 in **Chrome**.
2. Tik rechtsboven op **⋮** en kies **App installeren** (of **Toevoegen aan startscherm**).
3. Open de app vanaf je startscherm.
4. Ga naar **Meer**, vul je e-mailadres in en tik op **Stuur inloglink**.
5. Open de mail **op je telefoon** en tik op **Sign in**. De app opent en je bent ingelogd. Geen mail? Kijk bij ongewenste e-mail.

## Stap 4 – Op je computer

Open hetzelfde adres in je browser en log op dezelfde manier in via **Meer**. Open de mail dan **op de computer** en klik op **Sign in**. Je ziet nu dezelfde gegevens als op je telefoon.

**Alleen jij hebt toegang.** Supabase is zo ingesteld dat er geen nieuwe accounts bij kunnen komen en dat alleen jouw account de gegevens kan lezen en wijzigen. Wil je het extra dichtzetten? Zet dan in Supabase bij **Authentication → Sign In / Providers** de optie **Allow new users to sign up** uit.

**Melding "te veel inlogmails"?** De gratis versie van Supabase verstuurt maar een paar inlogmails per uur. Wacht dan een uur en probeer het één keer. Gebruik altijd de nieuwste mail.

---

## Dagelijks gebruik

**Overzicht**
- Hoeveel dagen het nog is tot beide marathons.
- Wat er vandaag op het schema staat, met een kort advies.
- Je week: kilometers, lange loop en sportschool, gepland tegenover gedaan.
- Je voorspelde marathontijd.

**Bijzonderheden**
Ging alles gewoon goed, dan hoef je niets in te vullen. Was er wel iets, tik dan op **Bijzonderheden**: op Overzicht, of bij een training. Kies wat er was (bijvoorbeeld ziek, slecht geslapen of een pijnlijke knie) en typ er een notitie bij als je wilt.
- Het advies van de dag houdt er een paar dagen rekening mee. Is het eerder over, tik dan op **Het gaat weer goed**.
- Bij **pijn op de borst** of **duizeligheid** staan je trainingen op pauze tot je aangeeft dat een arts ernaar heeft gekeken.
- Alles wat je invult, vind je terug bij *Lichaam*.

**Trainingen uit Garmin**
Je trainingen komen vanzelf binnen via Intervals.icu. Je hoeft er niets voor te doen. Werkt dat een keer niet? Ga dan op de computer naar **connect.garmin.com → Activiteiten → Alle activiteiten → Exporteer CSV** en kies dat bestand in de app bij **Meer → Trainingen uit Garmin**. Wat al in de app staat, wordt overgeslagen.

De app bepaalt zelf het soort training:
- een loop van 18 km of meer wordt een **lange duurloop**;
- een loop op woensdag wordt een **interval**, als er in het schema een training met tempo staat;
- de rest wordt een **rustige duurloop**.

Klopt het soort niet? Open de training en tik op **Training aanpassen**. Heeft je horloge één training in stukken opgeslagen, dan staat er *deel 1 van 3* bij. De app telt die stukken samen.

**Zelf een training toevoegen**
Tik bij *Trainingen* op **Toevoegen**. Kies het soort en vul de datum, afstand, tijd en eventueel je hartslag in. Bij sportschool vul je alleen de duur in. Een wedstrijd geef je het type **Wedstrijd**; die telt mee in de voorspelling.

**Schema**
- Elke week heeft een kleur:
  - **groen**: op koers (90% van de kilometers en de lange loop gehaald);
  - **oranje, te veel**: meer dan 15% te veel kilometers, of een lange loop die minstens 3 km en 20% te lang was;
  - **oranje, bijna**: 70% of meer;
  - **rood**: achter.
- Het schema begint bij deze week. Eerdere weken staan bovenaan in één vak.
- Tik op een week voor de dagen en je trainingen. 
- **Een andere training?** Tik in de week op de training. Kies een voorbeeld, pas met − en + de kilometers aan en kies de dag. Zelf typen kan bij *Eigen tekst*. Terug naar het oude kan met *Uit je schema*.
- Bij **Week aanpassen** zet je de week op ziek of gemist, of verander je de sportschool en de notitie.
- **De app doet soms een voorstel**: na ziekte, een gemiste week, een gemiste lange loop, veel te veel kilometers of een test die niet lukte. Er verandert pas iets als jij ja zegt, en je kunt het terugdraaien.
- **Ziek of een week gemist?** Zet de status op *Ziek* of *Gemist*. Die week telt dan niet mee.
- **Sportschool** telt mee als het aantal dagen dat je in de sportschool was. Een loopbandtraining telt als hardlopen én als sportschooldag.
- **Andere dag?** Je vaste loopdagen kies je bij *Meer → Instellingen*. Voor één week tik je op **Dagen omwisselen** (op Overzicht of bij de week in Schema). Kies je een dag waarop al een loop staat, dan ruilen ze. Je horloge volgt mee.
- Heb je het schema één keer in Intervals.icu gezet, dan houdt de app die kalender daarna zelf bij.

**Een training bekijken**
Tik op een loop. Je ziet eerst wat opvalt en wat er gepland stond, daarna de grafieken. De technische gegevens staan onderaan in vakken die je open kunt tikken. Bij rustige lopen zie je hoeveel procent je rond of onder je grens bleef. Twee slagen erboven telt nog als rustig.

**Gels en drinken**
Open een loop van 15 km of meer en vul in wat je nam en hoe je maag reageerde. Vanaf 18 januari vraagt de app er zelf naar.

**Wedstrijdplan**
Tik op het aantal dagen tot de marathon, of op *Wedstrijdplan* bij Schema. Je vindt er tussentijden, gels, een plan voor als het tegenzit en een polsbandje om te printen.

**Schoenen**
Zet je paren bij *Trainingen → Schoenen*. Lopen tellen vanzelf mee bij je standaardpaar. Liep je op een ander paar? Kies dat op de pagina van de loop, of bij *Schoenen* onder **Schoen per training**; dat wordt meteen bewaard. Kies je een nieuw standaardpaar, dan houden je eerdere lopen hun oude paar.

**Op je laptop**
Op een breed scherm staat het menu bovenin en staan de kaarten naast elkaar. Op je telefoon blijft het menu onderin. Dat gaat vanzelf.

**Groot overzicht (voor je computer)**
Je vindt het onder *Voortgang*, en op een breed scherm ook op *Overzicht*. Je ziet je weken, al je lopen als stippen, een trainingskalender en je conditie naast elkaar. Wijs een week aan en hij licht overal op. Klik om hem vast te zetten; onderaan staan dan de trainingen van die week.

**Voortgang**
- Bovenaan je kilometers en je voorspelde marathontijd.
- Grafieken van je kilometers per week, je langste loop per week en je tempo. Tik op een staaf of punt voor de getallen.
- Onderaan staan *Toen en nu*, *Hier werk je naartoe* en *Behaald*. Tik erop om ze te openen.

**Hoe de voorspelling werkt**
- Elke loop van 10 km of langer wordt omgerekend naar 42,2 km met de formule van Riegel. De app laat je beste tijd zien en de beste van de laatste 6 weken.
- Was een loop een test? Tik op die loop en kies bij **Was dit een test?** de afstand. Je hoeft het schema daarvoor niet aan te passen.
- Bij een test telt alleen het snelle stuk, zonder in- en uitlopen.
- Alleen een **test of wedstrijd** geeft een eerlijk beeld. Komt de tijd uit een gewone training, dan staat dat erbij. De echte tijd is dan waarschijnlijk sneller.

**Loopanalyse**
Je vindt dit onder *Voortgang*. De app haalt de meetpunten van je lopen vanzelf op uit Intervals.icu. Voor lopen die daar niet staan, lees je het originele bestand in (FIT, of de zip van connect.garmin.com). Je mag er meer tegelijk kiezen.
- De app koppelt elk bestand aan een loop die er al staat: zelfde dag, starttijd en afstand. Er komen nooit nieuwe lopen bij.
- Bij twijfel kies je zelf de loop. Een bestand dat al is ingelezen, telt niet dubbel.
- De meetpunten staan alleen op het toestel zelf. Ze zitten wel in de back-up.
- Bij elke loop zie je een controle: ontbrekende hartslag, korte uitschieters, stops en de afstand op de loopband. Wat niet klopt telt niet mee. Er wordt niets ingevuld.
- **Hartslagdrift** vergelijkt de eerste en de tweede helft van rustige lopen vanaf 60 minuten. De eerste 10 minuten en stops tellen niet mee. Lopen met een sterk wisselend of te snel tempo vallen af, met uitleg. Wat rustig is, stel je zelf in.
- De temperatuur kun je bij een loop zelf invullen, als mogelijke verklaring.
- **Cadans en staplengte** vergelijkt per maand alleen stukken van 2 minuten met bijna hetzelfde tempo. De drie tempogroepen pas je zelf aan. Er is geen ideale cadans.
- Bij elke loop staat één zin met wat opvalt en hoe zeker dat is.

**Meer**
- **Instellingen**: je doeltijd, je grens voor rustig lopen, je vaste loopdagen en je maximale hartslag.
- **Koppelingen**: synchroniseren, Garmin, het schema op je horloge en in je agenda.
- **Back-up**: alles in één bestand, ook de meetpunten van de Loopanalyse. Bewaar er eens per maand een in je OneDrive. Oude back-ups kun je ook nog terugzetten.
- **Overzicht en Excel**: een overzicht op A4 en je gegevens voor Excel. Op elke export staan je naam en de datum.
- **Uitleg van kleuren en woorden**: wat drempel, HRV, vorm en andere woorden betekenen.
- **Schema terugzetten**: zet deze week en alle weken daarna terug naar het oorspronkelijke schema. Je kunt dat terugdraaien.

---

## Vragen

**Hoe vaak moet ik inloggen?**
Eén keer per apparaat. Daarna blijf je ingelogd, ook als je de app een tijd niet gebruikt.

**Hoe vaak moet ik de app gebruiken?**
Zo vaak als je wilt. Een gratis Supabase-project gaat wel "slapen" na 7 dagen zonder gebruik. Daar zijn twee oplossingen voor:
- De taak uit de map `.github` klopt elke 3 dagen automatisch aan, zodat dat niet gebeurt. Krijg je toch een e-mail dat je project gepauzeerd is? Klik dan in Supabase op **Restore project**.
- GitHub zet zo'n automatische taak uit na 60 dagen zonder wijzigingen. Kijk dan bij **Actions** en klik op **Enable workflow**.

Je gegevens raak je nooit kwijt: ze staan ook op je telefoon.

**Wat kost het?**
Niets. GitHub Pages en het gratis abonnement van Supabase zijn ruim genoeg.

**Werkt het zonder internet?**
Ja. Alles wat je invoert, wordt op het apparaat bewaard. Rechtsboven zie je de status:
- **Bijgewerkt**: alles is verstuurd;
- **Offline · 2 wacht**: er wachten nog wijzigingen;
- **Op dit apparaat**: synchronisatie is nog niet ingesteld.

Zodra er weer verbinding is, wordt alles vanzelf verstuurd.

**Kan iemand anders mijn gegevens zien?**
Nee. Alleen wie met jouw e-mailadres inlogt, ziet jouw gegevens. De sleutel in `config.js` is bedoeld om openbaar te zijn en geeft zonder inloggen geen toegang.

**Ik heb een nieuwe versie van de bestanden gekregen.**
Upload ze opnieuw naar GitHub via **Add file → Upload files** en klik op **Commit changes**. Overschrijf daarbij **niet** je ingevulde `config.js`. Sluit de app op je telefoon helemaal af en open hem opnieuw.
