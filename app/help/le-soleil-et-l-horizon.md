---
title: "Le soleil et l'horizon de ton terrain"
summary: "La ligne des collines vue depuis ton terrain, la course du soleil en hiver, à l'équinoxe et en été, et les heures de soleil direct mois par mois."
category: Observer son terrain
order: 23
---

Un pommier, une vigne ou un potager n'ont pas besoin du même soleil. Avant de placer quoi que ce soit, regarde d'où vient la lumière sur ton terrain, et quand elle n'y arrive pas. Le panneau **Soleil** (étape « Observer ») te le montre.

[Ouvrir le panneau Soleil](action:panel/sun)

![Le panneau Soleil : l'horizon et la course du soleil](/help/captures/panneau-soleil.webp)

Le soleil dépend de l'endroit : dessine d'abord le contour du terrain. Sans contour, le panneau propose le bouton **Dessiner le contour**.

## Le ciel de ton terrain

Le dessin montre ce que tu verrais depuis le centre du terrain en regardant vers le sud, de l'est (à gauche) à l'ouest (à droite) :

- la **ligne d'horizon** : les collines et les versants qui t'entourent, en hauteur (en degrés) au-dessus d'un horizon plat ;
- la **course du soleil** à trois dates : le **solstice d'hiver** (21 décembre, le soleil le plus bas), l'**équinoxe** (20 mars, la même course qu'en septembre) et le **solstice d'été** (21 juin, le soleil le plus haut). Chaque point est une heure pleine.

Quand la course est en trait plein, le soleil éclaire ton terrain. En pointillés, il est passé derrière le relief : il fait jour, mais le terrain est à l'ombre de la colline.

Les heures sont des **heures solaires** : à midi, le soleil est plein sud. En Belgique et en France, midi solaire tombe entre 13 h 30 et 14 h 15 à l'horloge en été, une heure plus tôt en hiver.

## Les secteurs du soleil sur la carte

Tant que le panneau est ouvert, la carte trace autour de ton terrain les **secteurs du soleil** : l'arc d'où il arrive au solstice d'été, de son lever à son coucher, et celui, plus étroit et plus au sud, du solstice d'hiver. Ce sont les directions à surveiller : ce qui s'y dresse (un arbre, un talus, un bâtiment) fera de l'ombre. Prends la carte avec toi et va regarder sur place, dans ces directions-là.

Ces arcs disparaissent quand tu fermes le panneau, sauf si tu as choisi de garder les secteurs sur la carte dans le panneau **Secteurs**.

## Les heures de soleil, mois par mois

Pour le 21 de chaque mois, le panneau compare :

- les heures de **soleil direct sur ton terrain**, le relief compris ;
- les heures de jour sur un **horizon dégagé**, comme en pleine plaine.

L'écart, c'est ce que le relief te prend. Un fond de vallée orienté au nord peut perdre plusieurs heures en hiver : c'est là que les plantes frileuses et les fruits qui demandent de la chaleur auront le plus de mal. Le panneau te dit aussi vers quelle heure arrive le premier rayon le 21 décembre quand il arrive tard.

La dernière colonne donne le **rayonnement** du mois sur une surface horizontale, en kWh/m², ombres du relief comprises : une moyenne de près de vingt ans de mesures par satellite. Il dit combien d'énergie le soleil apporte, nuages compris, et pas seulement combien de temps il brille.

## Ce que ces données ne voient pas

L'horizon vient d'un modèle du terrain dont les mailles font environ 90 m. Il voit les collines et les versants, pas les arbres, les haies, les maisons ni le petit talus au bout du jardin. Pour ces ombres-là, regarde sur place, à différentes saisons, et note-les sur la carte. Un grand arbre au sud de ta parcelle peut te prendre plus de soleil en hiver que toute la colline d'en face.

## Le soleil de chaque plant

Ouvre un plant sur la carte : l'onglet **Sa place** dit, sous **Soleil**, combien d'heures de soleil direct atteignent le haut de sa couronne chaque jour d'avril à septembre, et sur toute l'année, aujourd'hui et aux ans 5, 15 et 30 de ton design, quand ses voisins auront grandi. Six heures par jour ou plus, c'est le plein soleil ; de trois à six, la mi-ombre ; moins de trois, l'ombre. Terranova compare avec ce que demande l'espèce : un pommier sous quatre heures fleurira et fructifiera mal. Il nomme aussi ce qui lui fait le plus d'ombre (un arbre, une haie, un bâtiment), dans quelle direction et combien d'heures il lui prend.

Le calcul se fait par temps clair, avec les collines autour, les plantes et les haies de ton design à leur taille de l'année (un arbre qui perd ses feuilles laisse passer le soleil d'hiver) et les bâtiments que tu as dessinés. Il prend le sol plat entre les plantes et les couronnes pleines : c'est un modèle. Va voir sur place un midi de juin où tombe l'ombre.

## D'où viennent les chiffres

- La ligne d'horizon et le rayonnement viennent de **PVGIS**, le système d'information géographique sur l'énergie solaire du Centre commun de recherche de la Commission européenne (PVGIS © European Communities, 2001-2026). Leur usage est libre, à condition de citer la source.
- La course du soleil et les heures de jour sont calculées par Terranova avec l'algorithme astronomique de la NOAA (précis à bien moins d'un degré).

Si PVGIS ne répond pas, le panneau garde la course du soleil et les heures de jour sur un horizon dégagé, et te dit ce qui manque.
