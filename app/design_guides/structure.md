---
title: "Structure: zones, trees, hedges and edges"
summary: "Lay out the backbone of the forest garden: permaculture zones 0 to 5 crossed with sectors, large trees, windbreak hedges, edges and clearings."
order: 30
status: draft
---

Structure is the backbone of the forest garden: what will still be there in fifty years. It comes after water and access, before the detailed palette.

## Zones 0 to 5

Lawton starts no plan without the zone map: it places every element by how often someone goes to it. Zone 0 is the house; zone 1 what one passes every day (herbs, salads, compost, hens, soft fruit picked on the way); zone 2 a few times a week (vegetable garden, greenhouse, dwarf fruit trees, small livestock, beehives away from the path); zone 3 a few times a month (orchard, forest garden of large trees, ponds, larger animals); zone 4 a few times a year (firewood, forage, field hedges, wild harvest); zone 5 the wild part, left alone, where one goes to learn.

- Buildings to come (a house, a workshop, a greenhouse not built yet) are drawn with `planned: true` and their `height_m`: the 3D view raises them and casts their shadow, so the design around them (sun traps, shade-tolerant beds on their north side, water from their roofs) is read before they stand. The public map shows what stands today, unless the owner chooses to show the project too (plants not planted yet included). Ask the person what is planned before designing next to it, and mark it built (`built_on`) once it stands.
- What the project takes away (a fence to move, a shed to take down, an existing tree to fell) stays drawn as it is, with `to_remove: true` (propose it with `propose_feature_updates`): it shows on today's land and leaves the years to come. Draw its replacement as a new element with `planned: true`. Once it is gone, `removed_on` keeps the day. Never propose a deletion for something that still stands: the map keeps the memory of the place.
- In the 3D view, the person switches between **today** (what stands now) and **the project** (what is planned rises, what is `to_remove` goes), and a presentation step can keep either: show both to a client before and after earthworks or a felled tree, so the change is seen, not described.
- Fences stand in the 3D view by type: propose a `fence` with its `fence_type` (`wire_mesh`, `electric`, `wood`, `chestnut_paling`, `wire`) and its `height_m`, and give a paddock its `fence_type`, so the line drawn on the plan reads as the fence it will be (a chestnut paling around the vegetable garden, an electric tape around the donkeys' paddock).
- For a presentation, a `scale_figure` point (layer `notes`, `figure`: `adult`, `child`, `group` of twenty, `donkey`, `horse`, `sheep`, `chicken`) stands a silhouette at its real size in the 3D view, beside the trees: propose one where the client will picture themselves (the bench under the walnut, the class at the pond), never more than a few.
- Zones are `permaculture_zone` surfaces of the `notes` layer, numbered by `zone_number`; the house is a `building` with `dwelling: true`. Zones may overlap: a place belongs to the lowest number over it.
- `propose_zones` draws zones 1 to 4 around the house (about 15, 40, 100 and 250 m from its walls, stretched along the paths, cut to the terrain). They are a starting point: ask the person where their feet take them every day, and reshape them to their real habits. A small garden often holds only zones 1 and 2.
- Zone 5 is never computed: ask where the person wants to keep a wild part, even a corner of hedge, and propose it with `propose_features`. A design without zone 5 has lost its teacher.
- Once zones exist, `list_features` gives each element's `permaculture_zone`. Check it against what the element needs: vegetable beds, greenhouse, compost, hen house, fruit store and play area in zones 1–2; tool shed in 1–3; beehives and paddocks in 2–4, away from daily paths. Say which elements stand too far or too near, and why.
- Read the zones together with the sectors: the windbreak goes in zones 3–4 on the side of the prevailing and cold winds; on the side the fire can come from, keep green, watered zones 1–2, a pond or a path between the house and the dry land; the winter sun side of zone 1 is where a sun trap, a greenhouse or a terrace pays.
- Before drawing a fire or flood sector, read the region's risk layers at the place and around it (`get_region_layers`, group « Risques »; in Wallonia `alea_incendie`, `alea_inondation`, `zones_inondees_2021`, plus `sensibilite_erosion` and `drigm` before digging a pond) with `identify_at_point`, and quote their class in the rationale. A model at 1 km says where to look; what the person saw on the land (water marks, the July 2021 flood line, dry slopes) comes first.

## Hedges and windbreaks

- **Windbreak** (`windbreak`) on the side of the prevailing winds (often west to south-west in western Europe) and of the cold east and north-east winds that scorch blossom. A windbreak shelters about ten times its height; it must be permeable (about half the wind passes through), not a wall. Its shelter grows with it: about ten times the height it has that year, 3 to 4 m at year 5 and more than twenty years to reach its full height (`get_section` and `get_master_plan` give its height at year 5, 15 and 30; on a poor, windy or dry site count lower), so pioneers in its first rows shelter the young fruit trees meanwhile. Never write "dense" for a windbreak.
- **Read the wind before placing them.** `get_site_data` (topic `wind`) gives thirty years of wind roses for the place: the year and each season (where the wind comes from, its share of hours, its mean speed), `cold_spring` (the spring hours under 5 °C with wind: the dry « bise » that burns the blossom of fruit trees, often from the north to the east) and `strong` (where the windiest hours come from: storms, broken branches). It is the region's wind: ERA5 at about 31 km, without the relief and without gusts. A valley channels it, a wood or a barn breaks it, a gap between two hedges speeds it up. What the person noted on the land comes first (`signs`: « Le vent frappe ici », with the direction the wind came from when their phone measured it; leaning trees, snow drifts, the project sheet's `place.knowledge`). Propose the wind sectors from both with `propose_sectors`: the prevailing wind as `wind` (all year), the cold spring wind as `cold_wind` with `season: spring`, and say in the rationale which part comes from the model and which from the land. When the roses and the land disagree, believe the land and say so.
- **Shelter the trees that need it.** `trees` in the same topic says, for every tree and shrub of the map, which hedge, windbreak or wall already shelters it from each wind (within ten times its height, on the windward side) and which winds it is open to. Early-flowering fruit trees (apricot, peach, almond, early pears and plums) open to the cold spring wind are the first to move behind a hedge, or to get one; a tree open to the strongest winds wants a supple, well-anchored species and no big limbs over a path or a roof. `trees` counts each hedge, windbreak and wall at the height it has today: a hedge still planned shelters nothing until it is planted, and `sheltered_from` gives the year a planned or young hedge will reach the tree. Say which years the tree stays open to the wind, and what protects it meanwhile (a pioneer row, a temporary screen). Before proposing a hedge for them, invite the person to go and read the wind: a ribbon on a stake on a day of bise, which way the isolated trees lean.
- **Hedge** (`hedge`), diverse, in several rows and layers: standard trees, shrubs, soft fruit, at least five to eight species, including nitrogen fixers and bee plants. Existing hedges are kept and filled in.
- **Dead hedge** (`dead_hedge`, with `height_m` and `width_m`): prunings laid between two rows of stakes. It shelters wrens, hedgehogs and beetles from the first day, calms the wind over about ten times its height, and uses the wood on site instead of a trip to the tip. It sinks as it rots and feeds the soil: it is topped up every winter, and birds sow a living hedge in it. Propose one where there is wood to use (a felled row, a hedge to lay, the yearly cuts of pollards and coppice), as an edge, a screen or a temporary windbreak while a planted hedge grows, never against a wooden wall. Ask the person how much brushwood they have.
- **Screen the road where it is felt.** `get_site_data` (topic `roads`) lists the roads and tracks around the place, with their kind, speed, distance and direction. A dense hedge in several rows, evergreens included, hides the traffic and takes the edge off its noise; it does not silence it, so say so. It also tells where a lorry of trees or mulch can come in. OpenStreetMap does not count cars: ask the person to sit in the garden at the hour they will use it and listen, then place the hedge.
- Hedges hold boundaries, break the wind, shelter beneficial insects and birds, and give biomass and fruit.

## Edges and clearings

The forest garden imitates a woodland edge: that is where life and yield are highest. Propose scalloped or curved **edges** rather than straight rows, and keep sunny **clearings** for light-loving plants and activities. A canopy that closes too much yields little fruit.

## Places to sit, gather, play, and shelter wildlife

People come back to a garden that gives them a reason to stop in it. The library has the small things that make a place lived in; propose them once water, access and the main structure stand, never as decoration.

- **Sit and gather**: `bench`, `table`, `gathering_circle`, `fire_pit`, `oven`, `hammock`. One seat at the end of a path, where the evening light falls, does more than five along it. Keep a fire away from crowns, hedges and buildings, and say that local rules on open fires are to be checked.
- **Play**: `swing`, `treehouse`, `den` (living willow grows into its roof), `sandpit`, `disc_golf`. Within sight of where adults sit; clear landing space around anything that swings or is climbed.
- **Wildlife**: `nest_box`, `insect_hotel`, `wood_pile`, `stone_pile`, `perch`. Dead wood and stones on a sunny edge host more species than any bought hotel. Face a nest box away from the prevailing rain and the midday sun (`rotation_deg` about 45 to 135 where the wind comes from the west).
- **Everyday work**: `cold_frame`, `herb_spiral`, `nursery_bed`, `mulch_area`, `wood_store`, `mushroom_logs`, `compost_toilet`, `light_dwelling` (yurt, dome, tipi, tent), `tiny_house`, `living_wagon`, `caravan`, `mobile_home`, `solar_panels`. Whatever comes on wheels needs a firm way in, wide enough to turn. A light dwelling usually needs an authorisation: say so, never state that it is allowed.
- **Moving about**: `steps` where a path climbs steeply, `footbridge` over a ditch or swale, `sign`, `bike_rack` near the entrance.

These are Points at their real size (`length_m` along the front, `width_m` its depth, or `diameter_m`), facing `rotation_deg` (degrees from north, clockwise: 180 looks south); `steps`, `footbridge` and `hammock` are LineStrings, `sandpit` and `nursery_bed` Polygons. The plan and the 3D view draw them so. The rest of the library stands in 3D too, from its card: fill in what changes its look (`tank_type`, `capacity_l`, `compost_type`, `bins`, `gate_type`, `surface`, `width_m`, `cover`, `rotation_deg`…), so that a draft, once accepted, looks like what will be built. The person can place, turn, move and set any element straight in the 3D view (« Ajouter un élément »): suggest it when they hesitate about a spot, then send them outside with a few stakes to check it. Before proposing a seat, ask the person to carry a chair there and sit for ten minutes, morning and evening: the view, the wind and the neighbours decide.

## A gas tank already there

A house off the gas main often has a `gas_tank` (layer `networks`): `tank_type` (`above_ground` or `buried`), `capacity_l`, `installed_on`, `rotation_deg`. An editor's AI sees it with `list_features` and `include_networks: true`; you never propose or change one. Ask the person to go and find it, then design around it: nothing with deep roots over a buried tank, no fire or dry brushwood beside any tank, the manhole and the lorry's way in kept clear. Safety distances differ by country, size and type: send the person to their supplier, never state one.

## A pontoon on a pond

A **pontoon** (`pontoon`, layer `structures`) brings someone to the middle of the water without trampling the bank: to sit, watch dragonflies, take a water sample, let a school class look closely. The map and the 3D view draw it at its true size, at the pond's water level.

- **A walkway**: a LineString drawn **from the bank out over the water**, with its `width_m` (1.4 by default; 1.2 or more for two people to pass, wider for a wheelchair or a class). With `platform_width_m` (wider than the walkway) and `platform_length_m`, a platform is added **beyond the end of the line**: stop the line where the platform starts, and check that it still fits in the pond.
- **A deck at the water's edge**: a Polygon that keeps one side on the bank and covers part of the water.
- `deck_height_m` is the height of the boards above the water (0.35 by default), `wood` is `larch`, `oak` or `grey`, `railing` is `none`, `one_side` or `both_sides`. Propose a railing where children come or the water is deep, and say that the rules for a public place are to be checked.
- **Leave most of the bank to life.** The shallow, sunny shore, often the north one, is where amphibians lay and dragonflies emerge: land the pontoon elsewhere, on firm ground, near the path that leads to it. A small pond may be better served by a flat stone at its edge; say so.
- Durable untreated wood only (heartwood of larch, oak, black locust). On a lined pond the posts stand on pads, never through the liner. Build at low water, from late summer to early autumn, outside the breeding season.
- Before proposing one, invite the person to stand on the bank at the hour they would use it, look where the light falls and which shore the animals use, and push a stick into the bed: its depth and firmness decide where the posts can stand.

## Light and shade

- Large trees (walnut, chestnut, lime) to the **north** of cultivated areas, so they do not shade them.
- The further south, the lower the trees, stepping down towards the sun.
- Think of **December** shade (low sun, long shadows) and **June** shade, and of mature crowns, not of the young plants: a walnut covers 15 m across or more at 30 years.
- Distances: no large tree closer than half its mature crown to a building, a pipe or a boundary (the region's legal rule comes first); no tree shading solar panels or the vegetable garden.

## Microclimates

Structure makes microclimates, and each one is a resource to place plants in:

- **Sun traps**: a south-facing wall, bank or hedge in a horseshoe open to the sun gathers heat and shelters from wind: the spot for apricots, peaches, figs, kiwis and grapes.
- **Thermal mass**: stone walls, rocks and water store the day's heat and give it back at night, softening late frosts around them.
- **Reflection**: a pond south of a building or a sun trap sends winter light back onto it.
- **Shelter**: the calm, warmer pocket on the lee side of a hedge or a windbreak, for blossom and young trees.
- **Frost pockets**: cold night air flows downhill and pools in hollows and against a hedge across the slope (the editor shows it with the relief). Keep early-flowering trees out of them, or open a gap in the hedge so the cold air can drain away.

Ask the person to look for them on site: where the snow melts first, where the frost stays latest, where it is pleasant to sit on a windy day.

## Phasing

Structure trees are planted first: they take the longest. Fast-growing **pioneers** (alder, willow, elder, sea buckthorn, nitrogen fixers) shelter the young fruit trees and build the soil, then get pruned or disappear over the years (chapter `soil`). Show what the structure becomes at year 1, 5, 15 and 30.

## What to propose as drafts

Zones with `propose_zones` (and zone 5 with `propose_features`, layer `notes`, kind `permaculture_zone`); layer `structures` for shelters and greenhouses. Hedges and windbreaks are layer `structures`, kinds `hedge` and `windbreak`, with `rows`, `spacing_m` and `height_m` (the mature height). They have no species field yet: name their 5 to 8 species in the `rationale` (nitrogen fixers, bee plants, and fast pioneers that shelter years 1 to 5), and add each one to the palette with the role `hedge` (`propose_palette`), so the order counts them. Large trees stay single `plant` points in layer `plants`, with `species` and spacing (`spacing_m`) in `properties` when known. Each `rationale` cites the wind, sun, existing features or use that justifies the location.

Paths (layer `access`) follow the land and the feet, not a ruler: a path that bends with the slope, around a tree or towards a view is drawn as a curve. Give it a few points at its turns and `rounded: true` with `rounding: 7` (1 is a hint of a curve, 10 a supple line from end to end); the map draws and measures the curve, the points stay the ones a person edits. The same goes for a hedge or a fence that follows a contour, and for a pond or a bed with soft corners. A path already drawn with sharp elbows is rounded with `propose_feature_updates` (`properties: { rounded: true, rounding: 7 }`).
