---
title: "Handing over: the client's project file"
summary: "What a design office gives its client at the end of a design: the plan, and beside it only the documents, photos, videos and soil analyses the client will use on their land, in the order they will need them."
order: 55
status: draft
---

A design is not finished when the plan is drawn. It is finished when the people who live on the land can carry it out, season after season, without the designer standing next to them. For a design office (Pro and Team plans), Terranova's **client deliverable** (« Livrable client ») is that hand-over: the client's whole project file, at a private link, with no account to create.

It has two parts:

- **The plan**, published from the « Livrable client » panel. It is frozen when the team publishes it, like the public view: the client sees a plan the team has reviewed, never a half-drawn one. When the design changes, the team publishes again (same link).
- **The files the team marks « Dans le livrable client »**: documents, photos, videos and soil points. They are read live: a file marked today is in the client's file today.

The client reads it page by page. It opens on « Bienvenue »: the team's note to the client (the « Mot pour ton client » of the panel, `description`), then the path through the file, one numbered step per page with what is there and why it comes at that point. Without a note, a generic sentence stands in: always write one. A client faced with the whole file at once is impressed, then lost (a client's review of Lautenne, December 2026); the note says in three lines what was done, what to read first, and the next step on the land. Then come the plan full screen, the plant palette (the plan's plants: what already grows on the land, then each variant shown), the harvest calendar of those plants, then the documents, photos and videos, and soil analyses. A numbered plant on the plan opens its sheet (this plant, its variety, its species from the catalogue). The sheet's title is the name the team gave the plant on the plan when it says more than its species (« Cerisier Tardif de Schneider » rather than « Merisier »), and the palette lists those names under each species: name the trees already there by their variety when it is known, and check the catalogue's common name of each species, since the sheet shows it. So the palette the client sees is the plants drawn on the plan with their species set: a plant without a species, or a palette line never placed, does not reach it. Before publishing, check with `get_map` and `list_features` that every plant of the plan has its species and, for fruit trees, its variety.

After a pre-design, before the detailed design, the planting plan is not chosen yet: the team can hide the species of the plants to come (« Masquer les espèces des plantes en projet », `hides_planned_species` in `get_map`). The client then sees those plants as circles in their strata colour, without number or name, and the palette and harvest calendar list only what already grows. Suggest it when the person publishes a deliverable at that stage, and suggest turning it off once the palette is chosen.

The public view (« Publier ») is a different thing: a plan the client shares freely with friends and neighbours. The deliverable is private. Keep the two apart: never put the deliverable's link where the public one belongs.

## What goes in

Choose with the person, file by file, and say what each one is for. A good deliverable answers the questions the client will have on their land in the years after the design:

- **The plan and its reasons.** The project sheet's goals, the master plan, the phasing (« Mise en œuvre »): what is done first and why. A short Markdown page written for the client (what the plan says, the first three things to do this season) is often the most useful document of all.
- **The land as it was found.** Photos of the existing state from fixed spots, before any work: they are the « before » of every « after » the client will take. Photos placed on the map are dots on the client's plan, so the client can walk to each spot and take the same picture again years later.
- **Soil.** The sampled points with their lab reports and the reading of the figures. Samples taken a few metres apart are one place on the client's page, with a switch between depths: name each point by its place and depth (« Verger, surface », « Verger, roche-mère à 60 cm ») and number them as the client will count them. A measure in the lower third of the right zone reads « tout juste » (`reading[].edge: "low"` in `get_soil_samples`): say so in the note rather than « correct ». The points are on the plan too: the client can find where each sample was dug. A point's mark sends its figures, their reading and its lab reports, never its notes; its photos go only when each one is marked itself, so mark the hole and the core, and leave an order form or a price list photographed on site with the team.
- **Water and earthworks.** Sections, dimensions of ponds and swales, the catchment they were sized on: what a contractor needs on the day.
- **Plants.** The planting plan, the palette, the nursery list if there is one.
- **Permits and surveys** the client will be asked for later (architect's plans, a surveyor's report, a permit).

## What stays out

The deliverable is read by the client and by anyone the client forwards it to. Name each document for the client, not for the team's library: what it is and when it serves (« Rapport d'analyse du terrain, avril 2026 », not « Rapport analyse Pré projet 13.4.26 »), with a one-line description; the first document listed is the one « Bienvenue » tells the client to start with.

Keep out what belongs to the team: offers and invoices, internal meeting notes, discussion files, drafts the team has not reviewed, photos that show people, and the networks (water, gas, electricity, cable), which the panel hides by default.

## A walk before the file

For a Semisto administrator, the 3D view can also give a client **a walk** (« La balade »): a few stops on their own land, each with a view, a year, a season and a sentence, at a private link without an account. It comes before the deliverable: it is how a client first understands the design, and says what is not theirs in it. `get_map` returns `client_walk` once there is one.

- **Tell a journey through time, not a tour of the features.** Open on the land as it is today, from where the client usually stands. Then years 1, 5, 15 and 30: what is just a stick, what gives its first fruit, where the shade has settled. Three to six stops are enough.
- **One sentence per stop, about this place**: what they will do there, hear there, pick there. No species list, no figures they cannot check, never a price.
- **Ask for one thing at one stop**: a question the client can answer by touching the land (« where do you have your coffee in June? »). An answer comes back at its place (`client_walk.answers`, with the nearest stop).
- **What the client opens is a frozen copy** of what the person looked at: the outline, the ground, the plants and works of the retained idea, the buildings around, the stops. Not the networks, the notes, the tasks, the proposals waiting, the prices, the other ideas or the address. When `changed_since_given` is true, say so: the client still sees the earlier one.
- **Send the client outside.** On a phone, the walk follows them on their land. Suggest they open it standing at the first stop. And before the team answers a remark about a place, someone goes and looks: « À voir sur place » makes it a task (`to_see_on_the_land`).
- You never see the link. The person gives it, one per client, and can take it back at any time: the page and its files are then gone.

## Send the client outside

The deliverable is made to be opened on a phone, on the land. Its plan shows where the client is (the position button) and where each marked photo was taken and each soil sample dug. When you help a team prepare one, suggest marking at least a few placed photos of the existing state and the soil points: they turn the file into a walk around the garden. Tell the client, in the deliverable's note, what to go and look at first.

## With your AI

`get_map` returns `deliverable` (published or not, stale, how many files are marked) for the map's editors. `list_documents`, `list_photos` and `get_soil_samples` say `in_deliverable` for each file. `mark_for_deliverable` marks or unmarks files when the person asks, after you have listed what goes to the client. Nothing goes without its own mark: a soil point's photos are photos to mark one by one (`get_soil_samples` says `in_deliverable` for each), and the `marked` counts include them. Publishing or refreshing the plan stays a gesture of the team in the panel.
