---
title: "Het dronebeeld van je terrein"
summary: "Een recente, gedateerde luchtfoto van je terrein, gemaakt met je eigen drone of door Semisto: hem importeren, erop tekenen en van seizoen tot seizoen vergelijken."
category: Cartographier
order: 41
---

Openbare luchtfoto's zijn vaak een paar jaar oud, en ze tonen je terrein zelden in het seizoen dat je interesseert. Een dronebeeld is je terrein van bovenaf gezien, op de dag van de vlucht. Je krijgt het op twee manieren: je laat je eigen drone vliegen en importeert het beeld, of Semisto komt het voor je maken met de **dronemissie**.

## Je eigen dronebeeld importeren

Voeg eerst de foto's van de vlucht met je dronesoftware samen tot één beeld van bovenaf (een **orthofoto**): DJI Terra, WebODM, Pix4D, Agisoft… Exporteer het als **GeoTIFF** (`.tif`): dat formaat bewaart de exacte positie van het beeld op het terrein. Een kant-en-klaar `.mbtiles`- of `.pmtiles`-archief kan ook.

1. Open het paneel **Lagen**: klik onder **Dronebeelden** op **Een dronebeeld importeren**.
2. Kies het bestand, geef het beeld een naam en controleer de **Datum van de vlucht**: die rangschikt je beelden in de tijd.
3. Klik op **Versturen en het beeld voorbereiden**. Het bestand wordt in stukken verstuurd: houd de pagina open tijdens het versturen. Een korte netwerkonderbreking is niet erg: het versturen probeert het vanzelf opnieuw.
4. Terranova bereidt het beeld daarna voor, zodat het op elk zoomniveau snel verschijnt. Je mag de pagina sluiten: een e-mail laat je weten wanneer het op je kaart staat.

Het bestand mag tot **10 GB** groot zijn, genoeg om een heel groot terrein met veel detail te dekken. Een groot bestand heeft tijd nodig om te versturen en voor te bereiden: reken op een à twee uur voor enkele gigabytes.

[Het paneel Lagen openen](action:panel/layers)

Mislukt de import, dan zegt Terranova onder **Je imports** waarom. Het vaakst gaat het om een `.tif` zonder coördinaten. Exporteer het opnieuw als gegeorefereerde GeoTIFF vanuit je dronesoftware, of importeer het beeld als JPEG.

### Heb je alleen een JPEG?

Een dronefoto of een samengevoegd beeld in `.jpg` of `.png` bewaart zijn exacte plaats niet, maar kan ook. Kies het op dezelfde plek, met **Een dronebeeld importeren**: Terranova legt het op de kaart (daar waar de foto genomen is, als de gps ervan dat zegt) en je lijnt het meteen met de hand uit op duidelijke herkenningspunten: een hoek van een dak, een grenspaal, een alleenstaande boom. Daarna staat het bij **Achtergrondplannen**. Zie [Een achtergrondplan uitlijnen](/help/caler-un-fond-de-plan).

Eén enkele foto is vervormd naar de randen toe: neem ze recht naar beneden, hoog genoeg om het hele terrein te zien, en ga ter plaatse een of twee afstanden nameten om je uitlijning te controleren.

## De dronemissie van Semisto

Geen drone? Semisto fotografeert je terrein van bovenaf, op een datum die je samen afspreekt, en legt dat beeld daarna op je kaart. Alle details en de prijs staan op de pagina [Droneopname](/mission-drone).

1. Je bestelt de missie online, via de pagina [Droneopname](/mission-drone) of via **Formule en facturatie**. Een gratis account volstaat, zonder abonnement.
2. Semisto neemt opnieuw contact met je op om de vlucht te regelen: de toegang tot het terrein, de periode, het weer.
3. Na de vlucht voegt Semisto de foto's samen tot één beeld van bovenaf, legt het op je kaart en stuurt je een e-mail: « Je dronebeeld staat op je kaart », met de link om het te openen.

## Waar je het dronebeeld vindt

Open je kaart: het beeld dat net is aangekomen, verschijnt meteen. Je vindt het altijd terug in het paneel **Lagen**, onder **Dronebeelden**, net na de **Achtergrondkaart**. Elk beeld draagt zijn datum, bijvoorbeeld « Dronebeeld · 12 mei 2027 ».

- Het dronebeeld komt **op de gekozen achtergrond** (kaart of luchtfoto): rond je terrein houd je het landschap.
- De schuifregelaar stelt de **dekking** in: zet hem lager om de foto eronder te zien en op te merken wat er veranderd is.
- **Zonder dronebeeld** verbergt het, zonder iets te verwijderen.
- In **Ontwerp** ligt het papier van het plan erover. Met de achtergrondknop naast « Bestaand | Ontwerp » leg je het dronebeeld met één klik weer onder je ontwerp. Zie [Ontwerpen op papier](/help/concevoir-sur-le-papier).
- In de **3D-weergave** ligt het op het reliëf: kies **Dronebeeld** in het tabblad **Weergave**. Zie [De 3D-weergave van het terrein](/help/la-vue-3d-du-terrain).

Je keuze wordt onthouden voor deze kaart, op dit toestel.

## Erop tekenen

Het dronebeeld dient meteen als achtergrond om op te tekenen: bomen, hagen, paden en poelen plaats je veel nauwkeuriger dan op een openbare foto, die op deze schaal vaak wazig is. De tekengereedschappen, de metingen en de lagen van de Géoportail werken zoals gewoonlijk, erbovenop. Zie [Het bestaande tekenen](/help/dessiner-l-existant).

## Van seizoen tot seizoen, van jaar tot jaar vergelijken

Elke nieuwe missie voegt een gedateerd beeld toe naast de vorige: niets wordt vervangen, het meest recente staat bovenaan de lijst. Wissel tussen de datums in **Dronebeelden** om je voedselbos te zien groeien: een haag die voller wordt, een poel die volloopt, een boomgaard waarvan de kroonlaag sluit.

Wil je verder terug, houd dan het dronebeeld en kies een oude foto als **Achtergrondkaart** (Photo 1971, Photo 1994-2000), en zet daarna de dekking van het dronebeeld lager: gisteren en vandaag liggen over elkaar. Zie [De lagen van de Géoportail lezen](/help/lire-les-couches-du-geoportail).

## Een verschoven beeld bijstellen

De gps van een gewone drone zit er vaak een paar meter naast: het beeld komt dan naast het kadaster of de luchtfoto te liggen, en wat je erop tekent, zou evenveel verschoven zijn. Je kunt het op zijn plaats zetten zonder het bestand opnieuw te importeren.

1. Kies in **Lagen**, onder **Dronebeelden**, het beeld en klik op **Het beeld bijstellen**.
2. Klik op een goed herkenbaar punt van het dronebeeld: een hoek van een gebouw, een paaltje, de hoek van een omheining.
3. Het beeld wordt doorschijnend: klik op de plek waar dat punt echt ligt, op de achtergrondkaart of het kadaster. Het beeld volgt meteen.
4. Is het beeld ook wat gedraaid, zet dan een tweede referentiepunt aan het andere uiteinde van het terrein (hoogstens drie). Versleep een referentiepunt om het te verfijnen.
5. Klik op **Het beeld bijstellen**. Terranova maakt de tegels in enkele minuten opnieuw op de nieuwe plaats; de oude positie blijft intussen zichtbaar.

Je kunt een beeld zo vaak bijstellen als je wilt. Alleen beelden die op de kaart geïmporteerd zijn, kunnen bijgesteld worden; voor een beeld dat Semisto heeft geplaatst, schrijf je ons.

**Op het terrein**: zet voor je volgende vlucht een paaltje of leg een lichtkleurig zeil op twee tegenoverliggende hoeken van het terrein. Die referentiepunten zie je vanuit de lucht, en je stelt het beeld er in een minuut mee bij.

## Wie ziet het dronebeeld?

Het hoort bij je kaart: iedereen met wie je deze kaart deelt, ziet het, of ze hem nu kunnen bewerken of alleen bekijken.

Publiceer je je kaart (paneel **Publiceren**), dan verschijnt het dronebeeld niet in de openbare weergave, tenzij je **Dronebeeld** aanvinkt: het meest recente dient dan als achtergrond, op het plan en in 3D, voor iedereen die de link heeft. Een beeld dat na de publicatie is aangekomen, verschijnt er pas na **De gepubliceerde weergave bijwerken**. Zie [Je kaart publiceren](/help/publier-sa-carte).

## Een geïmporteerd beeld verwijderen

In **Je imports** verwijdert **Verwijderen** het beeld en zijn bestand van de kaart. De elementen die erop getekend zijn, blijven staan.

## Als het beeld niet verschijnt

Het beeld wordt door Semisto gehost en door je browser geladen. Meldt Terranova dat het dronebeeld niet antwoordt, probeer het dan wat later opnieuw; duurt het langer, schrijf dan naar Semisto. Voorbij het sterkste zoomniveau van de opname wordt het beeld gewoon vergroot.
