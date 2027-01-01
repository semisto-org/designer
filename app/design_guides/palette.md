---
title: "Palette: layers, guilds and diversity"
summary: "Choose species from Semisto's catalogue, layer by layer, in mutually supporting guilds suited to the soil and climate."
order: 40
status: draft
---

The palette is the list of species in the forest garden and how they fit together. It is chosen once water and structure are in place.

## The seven layers

A forest garden fills space vertically like a woodland edge: **canopy** (large trees), **low trees** (fruit trees), **shrubs** (soft fruit), perennial **herbaceous** plants, **ground cover**, **climbers**, **roots**. The catalogue's `strata` field gives each species' layer. Do not fill every layer everywhere: density comes with time and available light.

## Guilds

A guild is a small group of species around a central tree that help one another:

- a **nitrogen fixer** (alder, elaeagnus, sea buckthorn, pea shrub, clover… `ecoServices` contains `nitrogen`) for about three to five fruit trees at the start, more on a poor or compacted soil (chapter `soil`, for how support plants come and go);
- **accumulators** and biomass plants (comfrey) for mulching on the spot (`minerals`, `organic-matter`);
- **bee plants** and plants for **beneficial insects** (`mellifere`, `beneficial-insects`), flowering from February to October;
- a **ground cover** so the soil is never bare (`ground-cover`);
- repellent or aromatic plants at the foot.

Read a guild before adding to it: `get_guild`, around a plant, a patch or a point, gives the plants whose grown crowns nearly touch, the layers they hold according to their sheets, the layers nobody holds yet (`missing`, each with up to three species that suit the climate and the soil here, a one-line reason and the source of their role) and the share of the soil no low leaves cover today and at years 5, 15 and 30 (`bare_soil`). Never give a species a role its sheet does not have, and when `source.verified` is false, say that it is still to be checked. A missing layer is an idea, not a duty: a climber needs something to climb, and an open, sunny patch of grass has its place too. `get_guild` does not judge the light: check the spot (next section) and send the person to see where the shade stops at noon before they dig.

## Choosing species

Search Semisto's catalogue (`search_plants`, `get_plant`) and check for each species:

- **Hardiness** (`hardinessZone`, `minTemperatureC`) against the site's zone, today and in 2050 (chapter `climate`).
- **Soil and water**: `soilMoisture`, `wateringNeed`, `soilTypes`, `soilPh`, against the site's soil and its position relative to water.
- **In Wallonia, the Fichier écologique des essences** gives the forester's reading of the station, layer by layer in `get_region_layers` (group `essences`) and point by point in `identify_at_point`: the bioclimatic zone (`zones_bioclimatiques`), the hydric level (`essences`, −4 waterlogged to 5 very dry), the trophic level (`essences_trophiques`, −3 very poor to 2 calcareous), the extra water a lower slope or valley floor receives (`essences_apports_eau`) and warm or cold slopes (`essences_sous_secteurs`). Quote the numbered levels: two neighbouring levels can share a name. These are regional models at 10 m: check them against what the person sees (puddles, wet spots, bioindicator plants) before ruling a species out.
- **Light**: `exposures`, against the shade cast by the structure.
- **Mature size**: `heightMaxM`, `spreadMaxM`, `crownM`, for spacing.
- **What it brings**: `edibleParts`, `edibleRating`, `ecoServices`, and what matters in the project sheet.
- **Native or invasive**: `nativeCountries`, `invasiveCountries`. Never an invasive species in the site's country.
- **Toxicity** (`toxicFor`) if children or animals use the place. The project sheet says what the palette must keep away (`project.who.keep_away` in `get_map`, `site.keepAway` in `search_plants`): `toxic_humans`, `toxic_dogs` and `toxic_cats` rule out the species toxic for them (`excludedBy: "toxic"`), never propose one; `stings` asks for few melliferous plants near where people live: keep flowering hedges and bee plants away from the terrace, the house and the play area, and say so in the rationale. The reason behind these answers is personal and never given to you: do not ask for it.

Each catalogue value has a source: cite it when it grounds a choice. If a value is missing, say so rather than inventing it.

## Diversity

- Several varieties per fruit species, with compatible **pollinators** (apples, pears, cherries…).
- Harvests spread over the year (`harvestMonths`) rather than everything in September.
- Several botanical families, so that one disease or pest cannot bring everything down.
- A good share of **native** or well-adapted species, especially in hedges.

## Quantities

Each layer has one planting density, the same on the map, in 3D and on the sheet (plants per m²: canopy 0.03, low trees 0.17, shrubs 0.63, herbaceous 0.95, ground cover 6, climbers 0.06, roots 3.16). It is a starting point: give a patch line its own `density` or `count` only with a reason. When several species share a patch they share its room, half the density each for two of them. A hedge can say its species as well: they follow one another along its line, and the palette then counts them.

Space trees by their mature crown, but plant denser at first with pioneers and shrubs to be thinned later. Propose quantities realistic for the person's budget and time, and remember that the youngest plants often establish best. Planting day and the take check of the first springs are in chapter `planting`.

## Where each plant goes

The person can place, move and review plants directly in the 3D view of the terrain. A plant point you propose with `propose_features` (layer `plants`, kind `plant`) appears there as a see-through tree at the size it will have, and the person reads your `rationale` on it before accepting or refusing it. So write the rationale for someone standing in front of that spot: the sun at noon in June, the soil's wetness, a frost pocket, the shade it will cast at noon in December on what lies north of it. Noon here is the sun's own noon, when it stands highest: about 13:40 on the clock in Belgium in June, so give the person the clock time. The 3D view also judges the spot against what is already drawn (a ditch, a pond, a path, a building, a buried tank and the roots that would reach it), the cold air that settles there against the species' hardiness and flowering, and whether a climber has something to climb: check the same before you propose. Read them first with `identify_at_point` and `get_site_data`, and compare with what the species needs (`get_plant`: exposures, soil moisture, flowering months). When the spot depends on a model (relief, soil map) and the person has not observed that season yet (`get_season_signs`), say so and suggest when to go and look: a June noon for shade, after a heavy rain for wet ground, a spring frost morning for a cold pocket.

Trees shade each other too: in the 3D view's Sun tab, at a given hour, a crown standing in a taller neighbour's shadow turns darker, at the size of the year shown. A fruit tree that needs full sun placed north of a tree that will outgrow it is lit in year 3 and shaded in year 15: check the spacing against the adult sizes before proposing, say in the rationale which neighbour it will stand beside, and invite the person to run the years with the winter sun to see it.

Each plant already placed has its own sun count: `get_site_data` (topic `sun`, `plants`) gives the hours of direct sun that reach the top of its crown, per day from April to September, today and at years 5, 15 and 30 of the design, with the neighbour, hedge or building that shades it most. Six hours a day or more is full sun, three to six half shade, under three shade. A sun-loving fruit tree under four hours will hardly fruit: propose moving it (`propose_feature_updates`, its position) or thinning what shades it, and say which year the shade arrives. It is a model on a flat ground with solid crowns: send the person to look at the spot on a June noon.

## Trees already there, and the neighbour's

An existing tree (`existing_tree`) drawn with a species written by hand is matched to the catalogue by its name when it can be; link it for sure with `properties.species_id` (`search_plants`, then `propose_feature_updates`), and it joins that species' row in the palette as « already there ». A tree at the neighbour's shades the land, stands in the 3D view and in the views from a point, but it is not part of the project: Terranova leaves it out of the palette, the quantities and the budget on its own when it stands more than a metre outside the boundary, and `list_features` marks it `neighbour: true`. One drawn inside the boundary (a shared hedge) takes `properties.neighbour: true`; one just outside that the project planted takes `false`. Count it for shade and wind, never in what the person has to buy.

When the person hands you a list of plants (a nursery invoice, a planting table, a scanned plan you cannot read well) without knowing where each one stands, do not invent positions: propose the species in the palette (`propose_palette`) and let the person place them on the map, on site if they can. Terranova numbers each plant itself: never copy a plan's number into a plant's name.

## Budget

The Budget view of the « Palette végétale » prices what is still to buy: a unit price, a size (calibre or container) and a supplier per species, and the number of plants aimed at. When the person gives you a nursery quote, a delivery note or a spreadsheet, note them with `update_palette_budget` (directly, not as drafts); `palette_budget` in `get_map` then gives what is left to buy and the whole. Only write prices the person gave you or that come from a source the person handed you, never estimated ones. A tight budget is a design input, not an afterthought: young bare-root plants cost less and often establish better, and pioneers grown from cuttings or seed cost almost nothing.

## Trees held to a size by pruning

A tree or a shrub that is pruned every year or every few years never takes its catalogue size. Say how it is kept in its `training` property: `pollard`, `coppice`, `chop_and_drop`, or `espalier` for a fruit tree trained flat along wires or a wall. Each has a usual size (an espalier 2.5 m high and 3 m wide); when the person knows theirs, note it in `kept_height` and `kept_width` (m), so the plan, the shade and the 3D stop growing it there. An espalier also has `espalier_bearing`, the direction of its wires in degrees from north. Espaliers make sense of a south or west wall, a path's edge or a small garden: propose them on a weak rootstock, and only if someone will prune them twice a year. Ask the person to look at the wall on a sunny day before deciding. A pollard plays one strata lower than its free species on the map (canopy becomes sub-canopy) and a coppice joins the shrub layer: `list_features` gives it as `trained_strata`. Count it there when you balance the layers, while its growth stays its species'.

## Climbers need something to climb

A climber (strata `vine`: kiwi, grape, hop, clematis…) placed on the map should name what it climbs on in its `climbs_on` property: the id of a `climber_support` (layer structures; `support_type` concrete_mesh, trellis, wires, pergola, post or arch, with its `height_m`), a tree (`plant` or `existing_tree`), a building, a wall or a fence of the same map. Prefer what is already there (an old tree, a south-facing wall) over a new structure, and ask the person to go and look on site. Propose the support with `propose_features` and link the climber with `propose_feature_updates`. A climber with no support is listed among the planting alerts; the 3D view grows it up to its support's height (about 70 % of a tree's).
