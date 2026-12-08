---
title: "De extreme risico's van je terrein"
summary: "Vuur, vorst, wind, hevige regen, elektriciteitslijn, omvallende boom, te zachte winters: wat Terranova in je tekening ziet, waar je moet gaan kijken en wat te doen."
category: Observer son terrain
order: 25
---

Een voedselbos ontwerp je voor dertig jaar: het zal hete zomers, late vorst, stormen en onweersbuien doorstaan. Het paneel **Extreme risico's** leest wat je getekend hebt en zegt per risico **waar je moet gaan kijken** en **wat te doen**.

[Het paneel Extreme risico's openen](action:panel/risks)

## Wat Terranova ziet

- **Vuur**: een zone **Bodemgebruik** gemarkeerd met « Brandgevaar » (een sparrenbos, struikgewas, een droge braakliggende strook) en de gebouwen in haar veiligheidsstrook (standaard 20 m, in te stellen op de zone). Ook de sectoren « vuur ».
- **Vorst**: de sectoren « vorst » (koude-luchtzakken) en, met de analyses, de planten die de strengste kou van de plek kan doden.
- **Wind**: de bomen die nog geen haag beschermt tegen de overheersende wind of de koude voorjaarswind.
- **Hevige regen**: een poel, een bekken of een natte zone zonder **noodoverloop**, en de sectoren « overstroming ».
- **Elektriciteitslijn**: onder een bovengrondse lijn, de bomen die haar al overschrijden of zullen overschrijden, met het jaar.
- **Omvallende boom**: bestaande of geplante bomen die (vandaag of volgroeid) hoog genoeg zijn om bij het omvallen een gebouw te raken.
- **Te zachte winters**: fruitbomen waarvan de koude- of warmtebehoefte bekend is en die de laatste winters of zomers van de plek niet gedekt hebben (« risico sinds 3 jaar »).

Elk risico is **aanpakken** (rood) of **in het oog houden** (oranje). **Toon het me** zet de elementen ervan in de verf op de kaart.

## Pictogrammen en veiligheidszones

Twee vakjes in het paneel tekenen de risico's op de kaart:

- **Pictogrammen op de kaart**: een pictogram per risico, ook met het paneel dicht. Tik erop om het risico te lezen.
- **Veiligheidszones**: de cirkel die elke boom zou bereiken als hij omvalt, op zijn hoogte op het gekozen moment van de tijdlijn (vandaag, jaar 5, 15 of 30), en de strook die vrij moet blijven rond zones met brandgevaar.

Als je een boom selecteert, toont zijn fiche de twee cirkels, vandaag en volgroeid.

## Een bovengrondse elektriciteitslijn

Teken de lijn met het element **Elektriciteitskabel** (laag Netwerken), vink « Ingegraven » uit en geef de **hoogte** en de **vrije strook aan elke kant** (standaard 3 m; vraag het aan de netbeheerder). De vrije strook verschijnt als band onder de lijn wanneer de laag Netwerken zichtbaar is, en elke boom die er te hoog zal groeien krijgt een waarschuwing met het jaar.

## Verwittigd worden

Elke nacht leest Terranova de risico's opnieuw van de kaarten waarvan de tekening veranderde. Verschijnt er een **nieuw** risico, dan wordt de ontwerper van de kaart verwittigd: op de telefoon met de app, anders per e-mail.

Je AI kan deze risico's ook lezen (tool `get_risks`) en, met jouw akkoord, er **een melden** aan het team in de discussie van de kaart (tool `flag_risk`).

## De koudebehoefte van fruitbomen

Een appelaar, een kers of een abrikoos heeft een aantal **kou-uren** (tussen 0 en 7 °C) nodig om goed te bloeien, en genoeg **warmte** (graaddagen) om te rijpen. Die waarden zijn voor de meeste fiches nog leeg: ken je ze, stel ze dan voor met **Een correctie voorstellen** op de fiche van de plant. Zodra er een waarde is, vergelijkt Terranova ze met de waargenomen winters en zomers van de plek.

## En dan, naar buiten

Deze risico's worden uit de tekening gelezen, niet op het terrein. Ga ze elk ter plaatse bekijken: op een vriesochtend, een dag met koude wind, na een zware onweersbui. Wat je daar ziet, telt meer dan de berekening.
