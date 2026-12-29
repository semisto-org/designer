---
title: "Earthworks: the soil you dig and where it goes"
summary: "Estimate the soil a pond, a swale or a sunken path takes out, keep the topsoil apart, and give every cubic metre a place on the land before the first dig."
order: 25
status: draft
---

Every hole in a design is also a heap. A pond of 40 m² and 1 m deep takes out about 20 m³ of soil in place, 25 m³ once dug: three tipper trucks, or more than three hundred wheelbarrows. Deciding where that soil goes is part of the design, not a problem for the day of the works. Raise it as soon as you propose something that digs.

## What digs, and how much

The editor estimates the soil from the drawn shape and its depth, with the same formulas as the water each element holds:

- **Pond** (`pond`): surface × depth × 0.5, for gentle banks.
- **Swale** (`swale`) and **ditch** (`ditch`): length × width × depth × 0.5, for a V or bowl profile.
- **Rain garden** (`rain_garden`): surface × depth.
- **Sunken path** (`path`, `track` with `dug_depth_m`): length × width × the depth dug.

Dug soil takes about a quarter more room than in the ground (a third or more for clay), then settles back once placed. An element already dug (`dug: true`) is part of the land as it is and leaves the balance.

## Topsoil and subsoil are two different materials

- **Topsoil** is the dark, living top layer, usually 20 to 30 cm (`topsoil_cm`, 25 by default). Strip it first and keep it apart. It goes on mounds, beds and plantings, never at the bottom of a fill where it would rot and settle.
- **Subsoil** is everything below. It shapes berms, banks and mounds. If it is clay, it is a resource: it lines the bottom and the banks of a pond, or builds cob.
- On sloping profiles (a pond, a swale) the top layer weighs more than its share of the depth, because the hole narrows as it deepens.

## Where it goes, best first

Each dug element names a destination for its topsoil (`topsoil_to`) and its subsoil (`subsoil_to`): the id of a receiving feature of the map, or `berm`, `spread`, `stockpile`, `removed`.

A part can also go to several places, as a list: `subsoil_to: [{ "to": 3012 }, { "to": 3014 }, { "to": "spread", "m3": 4 }]`. An entry with `m3` takes that volume (in place) first; the others share the rest according to the room left in each mound or bed (its capacity minus what other digs already send it), and what no receiver can hold goes to the entries without a capacity (a zone, `berm`, `spread`, `stockpile`, `removed`). So one pond can fill three mounds without anyone doing the sums. To change the destinations of an existing element, use `propose_feature_updates` with the whole list.

1. **Right next to the hole** (`berm`): the downhill berm of a swale (subsoil first, topsoil on top to plant it), the banks of a pond, a bank along a sunken path that also shelters it from the wind. No transport at all. New swales start with this destination.
2. **A mound or a bank of the design** (`mound`, with `height_m` and a `purpose`: growing bed, bank for a hedge, windbreak, screen, play): it holds about half its footprint × its height. A raised bed (`raised_bed`) is filled to the brim. A mound placed where it serves twice (sheltering a planting from the wind, framing a sitting place) beats a heap in a corner.
3. **Spread on site** (`spread`, or on a zone of the map, which then shows the thickness obtained): a few centimetres over a meadow or a future planting area. More than 10 to 15 cm smothers the grass and the soil life below.
4. **A heap for later** (`stockpile`): topsoil kept less than a year, low (under 1.5 m), sown with a green manure so it stays alive.
5. **Off the site** (`removed`): last resort. It costs money and loses the soil. Say how much would leave and suggest a mound first.

Never put soil in a low point where water gathers, on the roots of a tree you keep (inside its crown), or across a natural water path without planning where the water then goes (chapter `water`).

## Terraces and benches: cut and fill on a slope

On a slope, level ground is made by cutting uphill and filling downhill. Two elements do it on the map's relief, and Terranova computes their volumes (`properties.grading`: `level_m`, `cut_m3`, `fill_m3`, `cut_area_m2`, `fill_area_m2`, `max_cut_m`, `max_fill_m`) as soon as the relief is downloaded, drafts included:

- **`graded_terrace`** (polygon): a level plateau. `hinge` hangs its level on the ground: `upper` (the uphill edge: all fill), `middle` (the usual choice: the plateau itself roughly balances; the talus usually do not, so read `grading` and give the surplus a destination), `lower` (the downhill edge: all cut), or `level` with `level_m` (a given altitude, for a building pad or a terrace that must meet a door sill).
- **`graded_profile`** (line): a cross-section swept along the line. `shape: bench` is a level strip `width_m` wide cut into the slope (along a contour for a walkable terrace or a row of trees); `shape: bank` a raised strip `height_m` high (a levee, a bank to sit a hedge on). `level_mode`: `follow` (the ground at the line), `level` (at `level_m`), or `grade` (a ramp falling `grade_pct` % from the first point; negative to rise).
- **`terrace`** (polygon, a patio): on a slope it is levelled like a `graded_terrace`, with the same `hinge` (`middle` by default), `level_m` and talus, and gets the same `grading`.
- `cut_slope_pct` (the uphill talus, in cut) and `fill_slope_pct` (the downhill talus, in fill): their gradient in %, 40 by default. In the field, Semisto's designers build them at 30 to 50 %: easy to mow, plant and walk. Steeper than about 70 % needs a dry stone wall or a gabion; a fill talus holds less well than a cut one, so keep it gentler on a loose soil. (Older elements may carry `slope_ratio`, horizontal metres per metre of height, read when the gradients are absent.)

The field method, as a designer stakes it out: trace the contour that runs through the middle of the work, cut above it and fill below, so that cut and fill roughly balance under the plateau (the talus add their own difference: read it in `grading`). The slope and the width of the terrace then give the depth of the cut and the height of the fill (about width × slope ÷ 2 each, before the talus). That is `hinge: middle` on a plateau, or a `bench` drawn on that contour with `level_mode: follow`: start from it, then move the level only for a reason.

`grading.daylight` gives the two lines to stake out, where the talus meet the natural ground: `cut_top` (the top of the uphill talus) and `fill_toe` (the foot of the downhill talus), each a list of lines in [lng, lat]. The editor draws them dashed on the map and the plan at scale prints them.

### A landscaped terrace, as a designer lays it out (Eric's method)

When the terrace follows the landscape rather than a straight line:

1. Trace the **base contour**, the one through the middle of the work (`trace_contour` from a point in the middle of the slope where the terrace goes): above it is cut, below it is fill.
2. Draw the terrace's own edges as one `graded_terrace` polygon: its uphill side is the **foot of the uphill talus**, its downhill side the **crest of the fill**. Free curves, wider where the slope allows, narrower where a tree or a path is in the way.
3. Set the plateau on the base contour: `hinge: level`, `level_m` = the contour's `elevation_m`. (In the editor, « Caler sur la courbe de base » does it with one click and stores `base_contour`.)
4. Choose the angle of each talus (`cut_slope_pct`, `fill_slope_pct`).
5. Read back `grading`: the volumes, and the two last lines (`daylight`). Adjust the width, the level or the talus until the soil balances and the lines sit well in the landscape (clear of trees, paths and the boundary); compare two or three variants when the choice is open, and say why you keep one.

A terrace's own cut fills its own fill first. A surplus is subsoil to send (`subsoil_to`, like a pond's); a shortfall makes it a receiver for other digs. The topsoil of the whole footprint is stripped first and spread back on the finished surface.

To propose one: draw it as a draft with a rationale, read its volumes with `get_feature`, and adjust the level (or the hinge) until the balance suits the place, then say in the rationale why that level (door sill, access, view, the water's path). Never send fill across a natural water path, and give every terrace a way for the water to leave (a slight crossfall, a swale at the foot of the cut).

## Staking it out before digging

A line on a screen becomes a work the day somebody walks it with stakes and a tape. `get_staking_plan` gives that day's sheet for one work of the map (a swale, a ditch, a path, a hedge, the edge of a pond, the corners of a shelter) or for the plants of a row: numbered stakes, each at two tape lengths from two fixed points.

- **Two fixed things that already stand there** (`fixed_points`): a corner of the house, a trunk, a boundary marker. Never something that is only planned. Terranova picks the two whose tapes cross at a clear angle, as near and as free of walls as it can; the person can prefer two others (`others`, their `key` goes in `fixed_points`). Have them measure the distance between the two first (`between_m`): when it is right, all the rest can be trusted; when it is not, a corner is misplaced on the map, and that is worth knowing before digging.
- **Where the two tapes meet, there is the stake.** Two people hold the ends, the third walks. Lengths are flat, as PostGIS measures them on the ellipsoid; on a slope hold the tape level, or read `from_a_down_the_slope_m` with the tape lying on the slope. A stake marked `tapes_almost_in_line` is uncertain by nature: check it from the one before (`from_previous_m`).
- **Levels come from the relief, water does not read it.** `level_m` is against stake 1 and carries the tolerance `relief_tolerance_m`. A swale whose stakes read 2 cm apart on a relief good to 10 cm is not known to be level: it has to be checked with an A-frame or a water hose, stake by stake, before the first spadeful. Say which stake to move up or down the slope, never "it is level".
- **`to_check`** turns each doubt into something to go and look at, with its best moment (after a downpour, at noon in June, the morning of a frost). Offer to add those as tasks linked to the work.
- **What was seen outside weighs more** (`seen_outside`, and the notes on the map): when the person comes back with a level or a moved stake, propose the corrected line with `propose_feature_updates` and say what it changes. `redrawn_since` means the sheet they carry is no longer right: tell them before they go.

If fewer than two fixed things stand near enough, say so and offer the two ways out: draw the tree or the building that is already there on the map, or drive two tall stakes that stay, measure them once from anything known, and add them as boundary markers.

## When to dig

Late summer or early autumn, on a soil that has drained: a wet soil is smeared and compacted by machines and wheelbarrows. Plant or sow the new berms and mounds straight away, before the winter rain washes them.

## How to propose

- When you propose a pond, a swale or a sunken path, give its soil volume and say where it should go, in the `rationale`. If nothing on the map can receive it, propose a `mound` too, placed where it helps, with its own rationale.
- Use the keywords (`berm`, `spread`, `stockpile`, `removed`) in the properties of your drafts; the person links a dig to a mound in the editor, since a draft cannot name a feature that does not exist yet.
- Give the orders of magnitude a person can picture: wheelbarrows (80 L), tipper trucks (8 m³), a day of mini-digger.
