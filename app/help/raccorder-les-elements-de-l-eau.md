---
title: "Raccorder les éléments de l'eau"
summary: "Relier une gouttière, une descente, un tuyau ou une baissière à ce qu'ils alimentent, voir ce que récoltent un toit ou une terrasse, dimensionner cuve et descentes, savoir où une mare déborde, et la pression que donne la gravité."
category: Concevoir
order: 52
---

Un design de l'eau est un chemin : le toit remplit la cuve, la cuve arrose les jeunes arbres, la mare déborde dans la baissière. Terranova suit ce chemin pour te dire si l'eau ira seule là où tu l'attends, ou s'il faudra une pompe.

## La hauteur d'une cuve

Touche une **cuve** sur la carte. Dans l'inspecteur, **Hauteur au-dessus du sol** dit à quelle hauteur elle est posée : une cuve IBC sur des palettes, un réservoir sur le toit d'un abri. Terranova affiche aussitôt la **pression au pied de la cuve** : environ 0,1 bar par mètre, cuve pleine.

Une cuve IBC pleine pèse une tonne : son support doit la porter, sol compris.

## Relier un tuyau, un fossé ou une baissière

Dessine la ligne **d'où vient l'eau vers où elle va**, comme d'habitude. Un bout tracé à moins de 2 m d'une cuve, d'une mare, d'un toit, d'une descente, d'une terrasse, d'un chemin, d'un bac, d'un parc ou d'un robinet s'y raccorde tout seul. Les gouttières, les tuyaux de trop-plein, les fossés, les baissières, les lignes d'irrigation et les conduites d'eau se raccordent ainsi. Un point l'emporte sur la surface autour de lui : une descente posée au coin d'un toit, c'est elle qui est raccordée, pas le toit.

Une **baissière** ou un **fossé** reçoit l'eau sur toute sa longueur : le trop-plein d'une mare peut y finir, un fossé peut partir du bout d'une baissière. Si une cuve ou une mare est aussi proche, c'est elle qui l'emporte.

La section **Raccordements** de la ligne montre **Part de** et **Arrive à** : choisis un autre élément dans la liste pour corriger, ou **Rien**. Si tu redessines la ligne, Terranova relit ses deux bouts. Tracée dans le mauvais sens ? **Inverser le sens** retourne la ligne et échange ses deux bouts.

Sur une cuve, une mare ou une baissière, **Raccordé à** liste les lignes qui en partent et celles qui y arrivent : touche-en une pour l'ouvrir.

## Ce que récoltent un toit, une terrasse ou un chemin

Pose une **descente** (couche Eau, famille « Conduire ») au coin du toit qu'elle vide, puis trace le tuyau de la descente jusqu'à la cuve. Un toit qui a plusieurs descentes est partagé entre elles : chacune reçoit **la partie du toit la plus proche d'elle**, que la carte entoure en pointillé avec sa surface. Un toit qui a des descentes n'envoie son eau que par elles.

Une **terrasse**, une cour, un parking, un chemin (avec sa largeur) ou une zone dessinée se raccordent de la même façon : trace un tuyau ou une rigole qui en part. Dans l'inspecteur, **Récolte de pluie** dit la surface, la part de la pluie qui ruisselle (environ 90 % pour un toit ou un dallage, 50 % pour du gravier, 20 % pour une pelouse ; tu peux mettre ton propre chiffre) et les litres que donne une pluie de 10 mm. Sur la cuve, tu lis l'eau qui lui arrive et après combien de millimètres de pluie elle est pleine.

À la prochaine grosse averse, va voir si les gouttières débordent et si l'eau arrive bien jusqu'à la cuve.

## La taille de la cuve et des descentes

Touche un **toit** : la section **Cuve et descentes** dit ce qu'il récolte en un an (sa surface × la part qui ruisselle × la pluie de ton lieu) et la **cuve utile** pour lui. Le bas de la fourchette suffit pour la maison (WC, lessive : environ 6 % de l'année) ; le haut garde de quoi arroser le jardin tout un été sec (un quart de l'année). Elle compare ensuite les cuves que le toit remplit déjà : trop petites, elles débordent dès les premières pluies ; plus grandes que ce que le toit donne en un an, elles ne se rempliront jamais.

Pour chaque descente, elle donne le **diamètre conseillé** : environ 1 cm² de section par m² de toit drainé, soit une descente de 100 mm pour 78 m². Sans descente, elle dit combien en poser. Mesure le tour de tes descentes : le diamètre, c'est ce tour divisé par 3,14.

Une **cuve** ou une **fosse** se dessine en point ou en **surface** : une citerne maçonnée sous un kiosque, une fosse autoconstruite. En surface, son volume est sa surface × la hauteur d'eau que tu indiques.

## Le débordement d'une mare

Touche une **mare**, un bassin, une zone humide ou une mare sèche : si le [relief](/help/lire-le-relief-et-l-eau) est téléchargé, la section **Débordement** pose un **point rouge** sur la carte, le point le plus bas de son bord. C'est par là que l'eau sortira quand elle sera pleine. **Poser un déversoir au point rouge** ajoute un **déversoir** (couche Eau, famille « Conduire ») : déplace-le où tu veux, sur le bord, du côté qui descend, loin de la digue. S'il est plus haut que le point rouge, Terranova te le dit : l'eau sortirait d'abord ailleurs. Dans la vue 3D, la mare déborde par son déversoir.

À la prochaine grosse pluie, va voir où l'eau sort vraiment, et garnis cet endroit de pierres.

## La chute d'eau et la pression

Quand la ligne part d'un élément, Terranova calcule la **chute d'eau** : la hauteur de la cuve au départ, plus la pente du terrain jusqu'à l'arrivée si le [relief](/help/lire-le-relief-et-l-eau) est téléchargé. Il en tire la **pression à l'arrivée**, sans compter les pertes dans le tuyau.

Un goutte-à-goutte prévu pour la gravité marche dès 1 à 2 m de chute ; un goutte-à-goutte classique demande une dizaine de mètres (1 bar). Si l'arrivée est plus haute que le départ, l'eau n'ira pas seule : il faut une pompe.

Va ensuite voir sur place : un raccord qui fuit, un tuyau pincé ou un fossé bouché changent tout le reste.

## L'eau qui circule sous la pluie

Dans la [vue 3D](/help/la-vue-3d-du-terrain), onglet **Pluie**, l'eau suit tes raccordements : les toits et les terrasses remplissent leurs cuves, une cuve pleine déborde dans le tuyau qui en part (ou à son pied s'il n'y en a pas), la mare suivante se remplit à son tour, un puits d'infiltration rend l'eau au sol. Les mares, bassins et zones humides du projet sont montrés remplis dès le départ. Trace la chaîne jusqu'au bout pour que rien ne déborde là où tu ne l'attends pas.

## À quoi sert l'eau

Dans la section **Fonctions** d'une cuve, d'une mare ou d'un puits, **Irrigation** et **Abreuvement** disent à quoi sert son eau, à côté d'**Eau** (la recueillir, la garder). Le panneau [Fonctions](/help/les-fonctions-des-elements) te dit alors si un seul élément arrose tout ou abreuve tous les animaux : une seule cuve pour tout l'arrosage, c'est un mois d'août sec de la panne.

## Avec ton IA

Ton IA lit la hauteur des cuves, les raccordements, la chute et la pression de chaque ligne, ce que chaque toit récolte et la taille de cuve qui lui va, et le point où chaque mare déborde. Elle peut proposer des descentes, une cuve, un déversoir et les tuyaux qui les relient, en brouillon : à toi de les accepter.
