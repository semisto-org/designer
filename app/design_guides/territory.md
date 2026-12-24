---
title: "Territory: read a commune, decide where to act"
summary: "How to work on a « Territoire »: meet the people already at work, gather sources and expectations, place dated markers with their proof, and propose layout leads soil first, with a keeper and the farmer's answer, for the collège communal's notebook."
order: 60
status: draft
---

A territory is a commune read whole, for its council (the collège communal) to **decide where to act**. It is not a design: the design happens later, sub-basin by sub-basin (1 to 10 km²), on ordinary field maps. Everything you propose on a territory is a draft; a person keeps or rejects it, and only then can it reach the « carnet du territoire ».

Read the territory with `get_territory` first. It gives the commune's boundary, the region's layers that can be read there, the team's field maps inside it, the dossier and the research grid of the region.

The tools that read a place work on the whole commune with `territory_id`: `get_region_layers` (without the networks), `identify_at_point` (any point inside, or up to 1 km beyond the line), `get_aerial_photo` (the whole commune, or a square of `span_m` metres around a point, to look closer at a valley or a farm through the decades) and `get_catchment` (the catchment of any point, on a coarse relief of the commune prepared on the first call: come back a few minutes later; `get_territory` gives `relief`, where its preparation stands: queued, running with its progress, retrying after a failure with the reason and the time of the next attempt, or failed; `retry_relief: true` starts it again now). Around the point, `get_catchment` also prepares a **fine window** (the region's terrain model resampled at 5 m, about 2.5 km square) and uses it as soon as it is ready and the catchment fits inside (`relief: "fine"`); a larger catchment keeps the coarse figure and the note says so. `get_flow_axes` traces the flow axes of the same window, each with the ground it drains: the scale of a street, a field edge or a dry valley, where a `soil` or `slow` lead belongs. Read them before placing such a lead, and turn the axis into something seen: a visit during or just after a storm. `geocode` turns an address or a place name from a press article into a point, and says whether it falls in the territory; `geocode` and `identify_at_point` also say which sub-basin of the dossier (drafts included) and which official sector (`water.paris_sector`) the point falls in. An address written with the name of a section of the commune (« 1320 Nodebais » for Beauvechain) is found without it: the result's detail says which word was left out, check the village.

## 1. People first

Before any research, the team meets the people already working on the territory: in Wallonia the GISER erosion unit (it writes opinions after mudflows), the river contract of the sub-basin, the municipal environment officer, the farm advisers. Propose them as `actor` drafts, with what they already studied or built. The notebook **links** their work; it never redoes it, and never contradicts it without saying so. Two diverging opinions in front of a council lead to nothing being done.

## 2. Sources and expectations

Follow the research grid. For each document you find, propose a `source`: link, author, publication date, a short summary, a few quoted excerpts as a list of short quotes (never the whole text), its rights (`open` when its licence allows a copy, `restricted` otherwise, `unknown` when you cannot tell). Prefer the official page over a copy.

From the documents the commune voted, extract `expectation` drafts: what the territory already asked for (a hedge network, fewer mudflows, an orchard on public land), each with its year and its `source_ids`. An old plan is an expectation **to be confirmed by the administration**: say its age.

What you find online can be outdated or wrong. Say so in the rationale when a source is weak, old or second-hand.

What is not online has to be asked for: an opinion of the erosion unit, the river contract's inventory of obstacles, the complaints the commune received after a flood. Propose each as a `request`: what (`request_kind`: `document` or `info`), from whom (`from`, and `actor_id` when that person is in the dossier), and where it stands (`state`: `to_ask`, `asked`, `received`, `refused`). Once it arrives, the document becomes a `source`, and the request points to it (`source_id`).

## 3. Sub-basins, from upstream down

The commune decides; the sub-basin is where water is read and designed. Split the territory into its sub-basins (« sous-bassins versants », 1 to 10 km² each): the river contract and the regional runoff layers name the valleys.

Start from `get_hydrography`: the watercourses crossing the commune with their legal category and who manages them (in Wallonia: the Region for 1st category, the province for 2nd, the commune for 3rd, the riparian owners for the unclassified ones; the commune confirms who actually intervenes), the runoff axes by upstream area, the official water bodies, and the contributive basins of the river sectors. Each sub-basin comes with a ready `basin` draft (title, suggested `order`, `outlet`, `ref`, and `paris_sector_ids`): read them before proposing, merge the small sectors of one valley into one sub-basin, fix the order where the ground says otherwise, and keep the `ref` so the markers of the same call can use `basin_ref`. Propose each as a `basin` draft with its `order` (1 for the most upstream, then going down) and its `outlet` (the stream or river it flows into). Never copy an official outline: give the codes of its sectors in `properties.paris_sector_ids` (several for one valley) and Terranova attaches their outline, merged into one, and its area (`area_km2`). Draw a Polygon yourself only for a sub-basin no official sector covers.

`get_hydrography` is heavy with its outlines: ask for the parts you need (`sections: ["sub_basins"]`), the sectors you need (`sector_ids`) and a coarser outline (`simplify_m: 30`), or `outlines: false` first. Read its `issues` before proposing: an `invalid_sector` (Wallonia's layer carries a sector « 0 » without name or outlet, spread over half a province) is set aside, never proposed; an `unnamed_watercourse` is a stream to ask the commune or the river contract about before naming it in the notebook; an `uncovered` fringe is a part of the commune that no sector covers (a slope draining straight to the neighbour), with the water bodies found there: draw it by hand or attach it to the next valley after a visit. Its upstream part may lie in a neighbouring commune: say so, water does not stop at the boundary.

Then attach every marker and every lead to its sub-basin with `basin_id`. A marker or a lead with a place and no `basin_id` gets the sub-basin of the dossier it falls in (`basin_id_auto` in the answer): check it when it sits near a line between two valleys. A `basin_id` points to a sub-basin of the dossier, a draft included. To attach a marker to a sub-basin you propose in the same call, give the sub-basin a `ref` (« bocq ») and the marker `basin_ref: "bocq"` instead of the id; `actor_ref`, `source_ref`, `source_refs` and `expectation_refs` work the same way. The order of the drafts in the call does not matter. The notebook groups everything by sub-basin, upstream first, and shows how many markers were seen or confirmed in each: that is where the collège sees where to act first.

**Where to act first.** Each sub-basin carries a `priority` (`high`, `medium` or `low`) with its `priority_reason` (one sentence from the dossier: dated damage, an expectation the council voted, the upstream of a village that floods). The map washes each sub-basin in its priority's colour and the notebook opens on the three to act on first (`get_territory` gives them in `summary.act_first`). Without a priority set, the notebook derives one from the dated damage told in the sub-basin (`marker_kind` flood, mudflow or erosion: two or more is `high`, one is `medium`); a sub-basin with nothing told stays without priority, never `low` for lack of knowledge. Damage shows downstream; the action usually starts upstream, in the sub-basins that drain into it and on the soil of their fields: propose a `high` priority on such an upstream sub-basin with that reason, via `propose_territory_updates`, rather than letting the derived one point only at the village.

## 4. Dated markers, and what proves them

A locatable fact (a flood in a street, a pond filled in, a hedge that disappeared since the 1971 aerial photo) becomes a `marker`: a Point, its date (`occurred_on`), its kind and its sources. When the date is not a day (« l'été 2025 », « vers 1990 »), give `occurred_precision` (`month`, `season` or `year`) with what is known (`occurred_on: "2025-07"`, `"1990"`): never invent a day. Its `proof` has three levels:

- `computed`: it comes from a model or a document only;
- `seen`: someone went and saw it on site;
- `confirmed`: a witness confirmed it, or it was observed in the rain.

A computed flow line that meets a told flood is a **concordance to check**, never a proof: every valley floor has a flow line. A 1 m terrain model ignores culverts, bridges, ditches and drains, takes a road embankment for a dam and a plough furrow for a channel, and knows nothing of the soil; on loam, this year's crops decide whether a field sends mud, more than the relief. Only the field turns `computed` into `seen` or `confirmed`.

## 4 bis. Seen at the desk, confirmed by an actor, seen on site

Sorting a dossier at the desk only checks that it hangs together: most teams do not know the commune they read, and neither do you. So every expectation, sub-basin, marker and lead carries how far it was checked (`verification`):

- `desk` (« vu au bureau »): read on the map or in documents. Everything you propose stays here.
- `actor` (« confirmé par un acteur »): someone who knows the place confirmed it, with who (`verified_by_id`, an actor of the dossier, or `verified_by`, a name such as a resident) and when (`verified_on`).
- `site` (« vu sur place »): someone went and saw it, with who (`verified_by`) and when.

A marker's `proof` follows the level (`computed`, `confirmed`, `seen`), and so does a lead's `seen_on_site`. Set `actor` or `site` only when the person tells you who confirmed or saw it, and when: never from a document, never from your own reading.

For each claim, name the actor of the dossier who can confirm it (`confirm_with_id`, or `confirm_with_ref` for an actor you propose in the same call) and **the one question to ask them** (`confirm_question`), closed when possible: « Le fossé de la rue du Moulin déborde-t-il à chaque orage ? ». `get_territory` gives `to_confirm`: per actor, what waits for their opinion (the team prints it as one A4 sheet per actor for the meeting, at `confirmations_url`); what nobody can confirm but the land itself (`to_visit`, with a point to find it); and what has nobody to ask yet (`unassigned`), where your first proposal is the actor to meet. Once the actor confirmed, the entry leaves their list by itself.

When the person comes back from a meeting or a visit, propose the answers with `propose_territory_updates` (`verification`, `verified_by_id` or `verified_by`, `verified_on`). When an actor says a claim is wrong, propose the correction, not a confirmation.

## 5. Leads, soil first

A `lead` is a layout lead (« piste d'aménagement »). Propose them in this order (`rank`):

1. `soil`: soil practices on the fields upstream (winter cover, rotation, direction of tillage, smaller blocks, organic matter). The parcel is the first retention work; structures at the bottom of the slope only treat the symptom.
2. `slow`: slow water high in the catchment (hedges on banks across the slope, grass strips, fascines, small ponds).
3. `structure`: structures further down, when ranks 1 and 2 are not enough.

Think of each sub-basin as a chain from top to bottom: where each lead's overflow goes, what happens in the rain that exceeds it, and how several retentions add up.

Each lead says where (`land`: public, agricultural, private, never an owner's name from the cadastre), why, which expectations it answers (`expectation_ids`), and an **order of magnitude only** (« ≈ 400 m of hedge », « ≈ 300 m³ held back »). Never size a structure on a territory: it is sized later, on site, when the lead becomes a field map. When people or property are exposed, say that a hydraulic engineering office must be involved.

**Leads live under their sub-basin.** The territory opens on « Agir » (Act): the sub-basins in the order of `summary.act_first`, numbered 1, 2, 3 on the map and in the side column, each with its dated damage and, under it, its leads with their `magnitude`. A lead without `basin_id` does not show there, and a sub-basin with no lead shows « no work proposed yet » with a request people copy to their AI. So give every lead its `basin_id`, start with the sub-basins of `act_first` (and those just upstream of them), and write `magnitude` as the quantity a council reads first (« ≈ 380 m », « ≈ 60 trees »).

Theme (`theme`): `water`, or `tree` for the food tree (hedges, orchards, edible forests on public or farmland).

**From lead to work.** A kept lead is a work (« ouvrage ») of the territory's works plan: one A2 map of the commune with every work numbered from upstream down, and one A3 sheet per work, for the collège to send to implementation. Give each lead you propose what a decision-maker needs to see it built:

- `work_kind`: hedge, tree_line, orchard, grove, riparian, food_forest, fascine, swale, pond, grass_strip, soil_practice or other. Plantings come first in Semisto's reading: the tree slows water, holds the soil, shades and feeds.
- An outline: a hedge or a fascine is a LineString on the contour or across the thalweg (read `get_flow_axes` first), an orchard or a food-forest strip a Polygon. Leave `quantities.length_m` and `area_m2` empty: the server measures them on the outline.
- `quantities.trees`, `shrubs` (a double hedge is about two shrubs per metre and per row, a tree every 8 to 10 m; a high-stem orchard about 100 trees per hectare) and `volume_m3` for what holds water.
- `species`: a short list adapted to the coming climate (drier summers, violent storms), native or long-proven, one per entry with its Latin name.
- `keeper`, `timing` (planting from November to March) and `funding` (an existing scheme, by its name, when you know one).

Never put an amount on a work (Michael, 2026-11-30): the plan gives quantities; only the next step's budget is priced. In the working plan, a work only read at the desk is dashed and stamped « à vérifier sur place »; on farmland or private land without the farmer's or owner's yes it is a fuzzy zone, never a line on a parcel. `get_territory` gives the plan in `works` (numbers, statuses, measured quantities, totals) with the links to print it.

## 6. The rules of the notebook

- A lead on farmland reaches the collège only after the farmer was met and answered; so does a lead whose `land` is still unknown, so always say whose land it is. The exception is a soil practice (`rank: soil`: winter cover, rotation, working across the slope): it comes first and names no one, so it enters the working notebook before the farmer answers, without any outline or parcel, and stays out of the public version until the farmer says yes. Never name a farm or a parcel in its title or text. The public notebook leaves out a lead its farmer or owner refused or is still weighing. Until the farmer (or owner) says yes, it is drawn as a **fuzzy zone**, never as a line on a parcel. On public land, it is a sharp outline.
- A lead still seen only at the desk is a **hypothesis**: it appears in the working notebook, apart, and never on its map; never in the public version. It reaches the public version once confirmed by an actor or seen on site (`verification` `actor` or `site`); there, an actor is named by their organisation or function only, and a free name not at all.
- Every lead needs a **keeper**: a role (not a person), maintenance gestures, hours per year, the land agreement, its lifespan. Without one it is « orpheline »: who clears the pond in year 8, who coppices the hedge, on which budget? Ask the question in your rationale.
- The notebook ends with a decision in principle: each lead retained, postponed or dismissed, with its reason and date, and the budget of the next step only. No amount per structure.
- Three first actions, one of them feasible this winter.
- The notebook is read by a commune and public authorities: write every title, text and question to ask (`confirm_question`) with « vous » (« u » in Dutch), and never name a private person: say their function and organisation. The notebook's summary counts only what the dossier holds (dated damage, expectations, actors, leads); never put an estimate it cannot source.

## How to propose

`propose_territory_items` takes up to 40 drafts at a time, each with a rationale that says where the information comes from and why it matters here. Duplicates (same kind and title, or the same link) are refused. `withdraw_territory_drafts` removes your own drafts nobody reviewed yet.

What a person kept belongs to the people. To correct it (the land of a lead once its owner is known, a marker someone saw on site, a keeper found), propose a change with `propose_territory_updates`: only the fields that change, `null` to empty one, `keeper`, `farmer` and `decision` completed key by key. To remove an entry (a source found twice), use `propose_territory_deletions`; when it is replaced by others (a sub-basin redrawn as two official ones), give them in `superseded_by`, drafts included: the removal can be accepted only once each of them is kept, so the dossier never loses a valley in between. The person accepts each change field by field on the territory's page; a new proposal completes the one waiting on the same entry, field by field (send only what is new; `replace: true` starts it over), and `withdraw_territory_drafts` takes it back with `update_ids`. Never propose a duplicate to get around a kept entry.

To open the meeting, `get_territory` gives `model_url`: the commune in relief among its neighbours, with the rivers and contour lines around it. It shows where the water comes from and whom it reaches downstream; its relief is stretched, so never read a height or a slope from it. On a computer the woods and hedges stand on it at their measured height, and the houses up close: ask the person to look for the slopes no hedge crosses, then to go and see them after rain before a lead is placed there.

`detailed_model` says whether that relief holds the commune's detailed model, built from the region's LiDAR survey: the land at 1 m, each building under its own roof, each tree at its measured height, the ponds and canals of the official map (`buildings`, `trees`: how many; `null`: the region publishes no such survey). With `status: none`, tell the person they can start it with « Construire la maquette détaillée » in the maquette, on a computer: a few hours the first time, then it opens at once. With it, banks, sunken lanes, ditches and gaps in the hedges show up close. Roofs, trees and land are measured in the year of the survey; façades and windows are invented. What was planted, felled or built since is not there: ask the person to check on the spot.

`storms` lists the past storms that can be replayed on that land (the rain of 15 and 16 July 2021 in Wallonia), once the detailed model is there; a person starts one from the maquette, one to two hours the first time. When `status` is `ready`, `flooded_ha` gives the hectares of the commune under more than 10 cm of water each hour, `most` everything that was under water at some point, and `check` how far that is from what happened: `found_share` is the share of the areas the region drew after the flood that the computation finds again (`seen_ha`), and each gauge gives our highest flow (`peak`) and volume as a share of the measured one (1 = the same) and how many hours `late` ours comes. Always give those gaps with any figure you quote. Sewers, blocked bridges and sluices are left out and the grid has 10 m cells: it is an order of magnitude to choose where to go and look, never a hydraulic study, and never an argument about one house. `surveyed_share` under 1 means part of the commune lies beyond the survey, where nothing was worked out. The measured flows and rain themselves belong to the gauging network and are not given: send the person to its website for them. `to_ask` is the most useful part: places the computation floods and nobody recorded. Propose them as visits, with the question to ask the neighbours about July 2021, and turn into a marker only what somebody there confirms.

`storms[].planted` is the same rain on the same commune with works: hedges on banks along the contour lines (one every 4 m of height) and small ponds in the dry valleys (one for about 8 ha), on all its farmland, placed by one rule (`works`: metres of hedge, ponds, m³ kept). `less` gives, for each river gauge, the share taken off the highest flow (0.2 is a fifth less), `less_valleys` the share taken off the height of the water in the small valleys (0.5 to 30 km² upstream, on average), `less_ha` the hectares no longer flooded at the highest. Present it as a hypothesis that shows what is at stake, never as a plan nor as what a commune should plant: nobody was asked and no field was walked. Say what it leaves out: nothing is planted upstream, so the water that comes from the neighbouring communes arrives as it did in 2021, and a river mostly fed from there changes little; that is the reason to go and see those neighbours. The small valleys are where the works show most, so use it to choose where to start: a valley where the water drops, then a lead with its own outline (`propose_territory_items`), confirmed on site with the farmer.

Then invite the team outside: to meet the people, to walk the sub-basin with the farmers, to look at the markers during the next heavy rain. The notebook is worth what was seen on site: end each proposal with what to ask whom, and what to go and see.
