---
title: "Calques, mesures et croquis"
summary: "Afficher ou masquer les couches de ton dessin, mesurer une distance ou une surface, et griffonner une idée à main levée."
category: Cartographier
order: 44
---

Trois outils simples accompagnent le dessin : les **calques**, pour y voir clair quand la carte se remplit, la **mesure**, pour vérifier une distance avant de creuser, et le **croquis**, pour noter une idée en deux traits.

[Ouvrir le panneau Calques](action:panel/drawing-layers)

## Les calques

Tout ce que tu dessines se range dans une des neuf couches : **Existant**, **Eau**, **Accès**, **Structures**, **Plantes**, **Animaux**, **Réseaux**, **Dessins** (les zones et lignes de l'outil **Zone**) et **Notes** (notes, mesures, croquis).

Le panneau **Calques** (l'icône en forme d'œil) les liste, avec le nombre d'éléments de chacune. Touche une couche pour la masquer ou l'afficher ; **Tout afficher** remet tout à l'écran.

Bon à savoir :

- ce choix ne vaut **que pour ton écran** : tes collaborateurs gardent leur propre affichage, et Terranova s'en souvient la prochaine fois que tu ouvres la carte ;
- si tu dessines un élément d'une couche masquée, elle se réaffiche d'elle-même ;
- **Noms sur la carte** masque les noms écrits sur la carte (plantes, zones, éléments) : passe la souris sur un élément pour lire le sien ;
- le [plan PDF à l'échelle](/help/imprimer-un-plan-a-l-echelle) n'imprime que les couches affichées ;
- la couche **Réseaux** n'est jamais exportée ni publiée sans ton accord.

Les fonds de carte et les couches de données du territoire (cadastre, relief, milieux…) sont dans un autre panneau, **Couches**. Voir [Lire les couches du Géoportail](/help/lire-les-couches-du-geoportail).

## Mesurer

En haut de la carte, la barre d'outils propose **Éléments**, **Zone**, **Mesurer** et **Main levée**. Les lecteurs n'ont que **Mesurer**.

1. Touche **Mesurer**.
2. Choisis **Distance** ou **Surface**.
3. Clique sur la carte pour poser tes points :
   - pour une distance, double-clique pour terminer ;
   - pour une surface, reviens au premier point pour fermer le contour.
   Le bouton **Terminer** fait la même chose, pratique sur un écran tactile.
4. Lis le résultat : la **Longueur** pour une distance, la **Surface** et le **Périmètre** pour une surface.

**Nouvelle mesure** recommence. Une mesure ne s'enregistre que si tu le demandes : propriétaire et éditeurs peuvent toucher **Enregistrer la mesure**. Elle rejoint alors la couche **Notes**, et ses valeurs suivent si tu modifies sa forme ensuite.

### Le profil altimétrique

Sous une **Distance**, Terranova dessine le profil du terrain le long de ta ligne, dès que le relief est téléchargé (panneau [Eau et relief](action:panel/relief)). Tu lis l'altitude au départ et à l'arrivée, le **Dénivelé**, la **Pente moyenne** et **La plus raide**, surlignée en ocre sur le dessin quand elle se détache.

- Glisse la souris ou le doigt sur le profil : le même endroit s'affiche sur la carte, avec son altitude. Au clavier, les flèches font pareil.
- En mode **Projet**, une ligne violette montre le sol une fois tes ouvrages creusés ou montés : baissières, mares, buttes, terrasses. En mode **Existant**, tu vois le terrain tel qu'il est.
- Les hauteurs sont étirées pour que la pente se lise ; le facteur est écrit en bas du dessin (« hauteurs × 2 »).
- Une distance enregistrée garde son profil sur sa fiche.

En France, le relief publié avance par petites marches : Terranova les lisse ici, pour que la pente soit juste. Le relief a une maille d'un mètre ou plus : une marche, un muret ou une petite rigole peuvent y échapper. Va parcourir la ligne, surtout à l'endroit le plus raide, et fie-toi à ce que tu vois. Pour voir aussi les plantes et leur taille au fil des ans, ouvre la [Coupe dans le temps](action:panel/section).

Quelques idées : la distance entre la future mare et la limite du voisin, la longueur d'une haie pour compter les plants, la surface d'un potager, la pente d'un futur chemin de brouette.

## Le croquis

Le croquis sert à noter une idée sans choisir de type d'élément : une flèche pour le vent dominant, un cercle autour d'un coin humide, un chemin que tu hésites à tracer. Il se dessine comme sur papier, d'un trait continu, et le trait suit la pression du stylet.

1. Touche **Main levée**.
2. Choisis un outil : **Crayon** (fin, il s'élargit quand tu appuies), **Feutre** (régulier) ou **Lavis** (large et transparent, pour colorer une zone).
3. Choisis une **Encre** et une **Épaisseur**. L'épaisseur est une vraie largeur sur le terrain : un trait reste à la même échelle quand tu zoomes.
4. Dessine. Au stylet (Apple Pencil ou autre), le stylet dessine et tes doigts déplacent et zooment la carte, la paume posée sur l'écran est ignorée. À la souris, glisse pour dessiner ; garde **Espace** ou **Maj** enfoncé pour déplacer la carte. Coche **Le doigt dessine aussi** sur une tablette sans stylet.
5. Touche **Terminer** quand tu as fini.

Tiens le stylet immobile une demi-seconde à la fin d'un trait : une ligne presque droite devient droite, une forme presque fermée se referme proprement. La **Gomme** efface un trait en passant dessus.

### Les calques de croquis

Tes traits se rangent dans des **calques**, comme dans une app de dessin : un pour la première idée, un autre pour la variante, un pour les circulations… Ton premier trait crée « Calque 1 » ; **Nouveau calque** en ajoute un autre.

- touche le nom d'un calque pour dessiner dessus, et le crayon pour le **renommer** ;
- l'œil le masque ou l'affiche, **pour ton écran seulement** ;
- le curseur règle son **opacité**, la même pour tout le monde ;
- le supprimer efface ses croquis (Terranova te le demande d'abord).

Les noms et l'ordre des calques sont partagés : tes collaborateurs voient les mêmes, en direct.

Tu les retrouves aussi dans le panneau **Calques**, sous **Croquis** : chaque calque y a son œil et son nombre de croquis, à côté des couches du plan. Pour ranger un croquis dans un autre calque, touche-le : sa fiche propose **Calque de croquis**, avec tes calques et **Nouveau calque**.

### D'un trait à un élément du plan

Quand ton dernier trait est le bon, transforme-le : **Haie**, **Chemin**, **Zone** ou **Mare**. Terranova garde les points qui portent sa forme, crée l'élément et ouvre sa fiche pour que tu le règles. Le trait quitte le croquis.

### Importer un dessin de Concepts

Tu dessines déjà dans Concepts (ou une autre app de dessin vectoriel) ? Exporte ton dessin en **SVG** (Partager › SVG), puis touche **Importer un dessin**. Ses traits arrivent dans un nouveau calque qui porte le nom du fichier, chacun avec sa couleur et son épaisseur.

Pour le poser, choisis :

- **Au milieu de l'écran**, pour un premier jet que tu caleras ensuite ;
- **Sur deux repères** : touche deux points du dessin (l'angle de la maison, un vieil arbre), puis les deux mêmes endroits sur la carte. Le dessin se met à l'échelle et dans le bon sens.

Concepts exporte en SVG une seule épaisseur par trait : les variations de pression ne suivent pas. Préfère ses pinceaux à largeur fixe pour un dessin qui arrive comme tu l'as tracé. Pour garder l'aspect exact d'un dessin, exporte-le plutôt en PNG ou PDF et pose-le comme [fond de plan](/help/caler-un-fond-de-plan).

Comme tout élément, un croquis se sélectionne : tu peux lui donner un nom, des notes, ou le supprimer. Masque la couche **Notes** quand tu veux un plan net. Et emporte ta tablette sur le terrain : c'est là, debout devant la pente, qu'un trait se pose le mieux.

## Pour aller plus loin

- [Dessiner l'existant](/help/dessiner-l-existant) : poser bâtiments, arbres, mares et chemins.
