---
title: "Les risques extrêmes de ton terrain"
summary: "Feu, gel, vent, grosses pluies, ligne électrique, arbre qui tombe, hivers trop doux : ce que Terranova repère sur ton dessin, où aller regarder et quoi faire."
category: Observer son terrain
order: 25
---

Un jardin-forêt se conçoit pour trente ans : il traversera des étés de feu, des gelées tardives, des tempêtes et des orages. Le panneau **Risques extrêmes** lit ce que tu as dessiné et te dit, risque par risque, **où aller regarder** et **quoi faire**.

[Ouvrir le panneau Risques extrêmes](action:panel/risks)

## Ce que Terranova repère

- **Feu** : une zone d'**Occupation du sol** marquée « Risque d'incendie » (une pessière, des broussailles, une friche sèche) et les bâtiments dans sa bande de sécurité (20 m par défaut, à régler sur la zone). Les secteurs « feu » aussi.
- **Gel** : les secteurs « gel » (les poches d'air froid) et, avec les analyses, les plantes que le froid le plus fort du lieu peut tuer.
- **Vent** : les arbres qu'aucune haie n'abrite encore du vent dominant ou de la bise de printemps.
- **Grosses pluies** : une mare, un bassin ou une zone humide sans **déversoir de trop-plein**, et les secteurs « inondation ».
- **Ligne électrique** : sous un câble aérien, les arbres qui la dépassent déjà ou la dépasseront, avec l'année.
- **Chute d'arbre** : les arbres, existants ou plantés, assez grands (aujourd'hui ou adultes) pour atteindre un bâtiment en tombant.
- **Hivers trop doux** : les fruitiers dont le besoin en froid ou en chaleur est connu et que les derniers hivers ou étés du lieu n'ont pas couverts (« à risque depuis 3 ans »).

Chaque risque est **à traiter** (rouge) ou **à surveiller** (orange). **Montre-moi** met ses éléments en avant sur la carte.

## Les pictos et les périmètres de sécurité

Deux cases du panneau dessinent les risques sur la carte :

- **Pictos sur la carte** : un picto par risque à regarder, même panneau fermé. Touche-le pour lire le risque.
- **Périmètres de sécurité** : le cercle que chaque arbre atteindrait en tombant, à sa hauteur au moment choisi sur la frise du temps (aujourd'hui, an 5, 15 ou 30), et la bande à garder dégagée autour des zones à risque d'incendie.

Quand tu sélectionnes un arbre, sa fiche montre les deux cercles, aujourd'hui et adulte.

## Une ligne électrique aérienne

Dessine la ligne avec l’élément **Câble électrique** (calque Réseaux), décoche « Enterré », puis donne sa **hauteur** et la **réserve de chaque côté** (3 m par défaut ; demande au gestionnaire du réseau). La réserve s'affiche en bande sous la ligne quand le calque Réseaux est visible, et chaque arbre qui y poussera trop haut reçoit une alerte avec l'année.

## Faire le tour, à ton rythme

Terranova ne t'envoie aucun message sur les risques. Ouvre le panneau quand tu as envie de faire le point, par exemple une fois par saison ou avant de planter.

1. Va regarder un risque sur place, avec ton téléphone si tu veux.
2. Coche **J'ai vu** : le risque se range sous **Déjà vus**, avec la date et ton prénom, et son picto quitte la carte. Toute l'équipe de la carte le voit.
3. **À revoir** le remet dans la liste.

Un risque déjà vu revient de lui-même s'il s'aggrave, ou s'il touche de nouveaux éléments : un arbre planté depuis, par exemple.

Avant de planter, le [diagnostic de ton jardin](/help/diagnostic-du-jardin) relit tout le plan d'un coup : ces risques, et aussi le soleil, le sol et le climat.

Ton IA peut aussi lire ces risques (outil `get_risks`) et, avec ton accord, en **signaler un** à l'équipe dans la discussion de la carte (outil `flag_risk`), quand la formule de la carte la comprend.

## Le besoin en froid des fruitiers

Un pommier, un cerisier ou un abricotier ont besoin d'un certain nombre d'**heures de froid** (entre 0 et 7 °C) pour bien fleurir, et d'assez de **chaleur** (degrés-jours) pour mûrir. Ces valeurs sont encore vides pour la plupart des fiches : si tu les connais, propose-les avec **Suggérer une correction** sur la fiche de la plante. Dès qu'une valeur existe, Terranova la compare aux hivers et aux étés observés du lieu.

## Et ensuite, dehors

Ces risques sont lus sur le dessin, pas sur le terrain. Va voir chacun sur place : un matin de gel, un jour de bise, après un gros orage. Ce que tu y vois compte plus que le calcul.
