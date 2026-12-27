require "test_helper"
require_relative "../test_helpers/collab_test_helper"
require_relative "../test_helpers/photo_archive_test_helper"

class MapPublicationTest < ActiveSupport::TestCase
  include PhotoArchiveTestHelper

  setup do
    @map = maps(:ahinvaux)
    @owner = users(:michael)
    @map.update!(address: "Rue du Verger 12, 5530 Yvoir", parcels: [ "91005A0012/00B000" ])
    @tree = with_feature(@map, layer: "plants", kind: "tree", name: "Noyer")
    @pipe = with_feature(@map, layer: "networks", kind: "line", name: "Conduite d'eau de M. Dupont",
                         geometry: { "type" => "LineString", "coordinates" => [ [ 4.905, 50.340 ], [ 4.906, 50.341 ] ] })
    @draft = with_feature(@map, name: "Brouillon IA").tap { |f| f.update!(status: "draft") }
    @rejected = with_feature(@map, name: "Refusé").tap { |f| f.update!(status: "rejected") }
    @tree.update!(notes: "Code du compteur: 4821", properties: { "secret" => "x" })
  end

  def publish(**attrs)
    MapPublication.publish!(@map, by: @owner, **attrs)
  end

  def names(publication) = publication.features.map { |f| f["properties"]["name"] }

  test "publishing takes a snapshot with the boundary, the active features and the map's metadata" do
    publication = publish(title: "Le jardin d'Ahinvaux", description: "Projet 2026")
    assert publication.live?
    assert_equal 1, publication.version
    assert_match(/\Ale-jardin-d-ahinvaux-[a-z0-9]{14}\z/, publication.token)
    assert_equal "MultiPolygon", publication.snapshot["map"]["boundary"]["type"]
    assert_equal [ "Mare du verger", "Noyer" ].sort, names(publication).sort
    assert_equal "wallonia", publication.snapshot["map"]["region"]["key"]
    assert publication.snapshot["map"].key?("area_m2")
  end

  test "a veiled place: no address, region, photo nor 3D, and every longitude moved the same way" do
    tree = ->(publication) { publication.features.find { |f| f["properties"]["name"] == "Noyer" }["geometry"]["coordinates"] }
    plain = publish
    before = plain.snapshot["map"]["center"].dup
    tree_before = tree.(plain).dup
    veiled = MapPublication.publish!(@map, by: @owner, options: { "hide_place" => true, "hide_address" => false, "show_aerial_view" => true })
    assert veiled.place_hidden?
    map = veiled.as_public[:map]
    assert_nil map[:address]
    assert_nil map[:regionName]
    assert_nil map[:locality]
    assert_empty veiled.as_public[:layers]
    assert_nil veiled.as_public[:reliefPath]
    assert veiled.as_public[:placeHidden]

    after = veiled.snapshot["map"]["center"]
    shift = after[0] - before[0]
    assert_equal before[1], after[1], "the latitude stays, and the scale with it"
    km = shift.abs * 111.32 * Math.cos(before[1] * Math::PI / 180)
    assert_includes 12.0..35.0, km.round(3)
    assert_in_delta tree_before[0] + shift, tree.(veiled)[0], 1e-9
  end

  test "privacy: networks are hidden by default and even a listed layer cannot leak them" do
    publication = publish
    assert_not_includes names(publication), "Conduite d'eau de M. Dupont"
    assert_not_includes publication.snapshot["features"].map { |f| f["properties"]["layer"] }, "networks"

    forced = publish(options: { "feature_layers" => MapFeature::LAYERS, "hide_networks" => true })
    assert_not_includes names(forced), "Conduite d'eau de M. Dupont"
    assert_not_includes forced.to_json, "Dupont"
  end

  test "networks are shown only when the owner both selects them and stops hiding them" do
    assert_includes names(publish(options: { "feature_layers" => MapFeature::LAYERS, "hide_networks" => false })), "Conduite d'eau de M. Dupont"
    assert_not_includes names(publish(options: { "feature_layers" => %w[plants], "hide_networks" => false })), "Conduite d'eau de M. Dupont"
  end

  test "privacy: address, parcels, notes, drafts, rejected elements and custom properties never enter the snapshot" do
    publication = publish
    json = publication.snapshot.to_json
    %w[Verger Yvoir 91005A0012 4821 Brouillon Refusé secret].each { |leak| assert_not_includes json, leak }
    assert_not publication.snapshot["map"].key?("address")
    assert_not publication.snapshot["map"].key?("parcels")
    assert_not_includes publication.as_public.to_json, "Rue du Verger"
    assert_not_includes json, @owner.email_address
  end

  test "privacy: nothing « En projet » and nothing taken away enters the snapshot; what stands does" do
    house = with_feature(@map, layer: "existing", kind: "building", name: "Maison à construire", geometry: square)
    house.update!(properties: { "planned" => true, "height_m" => 7 })
    greenhouse = with_feature(@map, layer: "structures", kind: "greenhouse", name: "Serre de l'an prochain", geometry: square(lng: 4.91))
    greenhouse.update!(properties: { "planned" => true })
    with_feature(@map, layer: "existing", kind: "building", name: "Grange", geometry: square(lng: 4.92))
    with_feature(@map, layer: "water", kind: "pond", name: "Mare à creuser", geometry: square(lng: 4.93)).update!(properties: { "planned" => true })
    with_feature(@map, layer: "structures", kind: "shed", name: "Cabane à démonter", geometry: square(lng: 4.94)).update!(properties: { "to_remove" => true })
    with_feature(@map, layer: "structures", kind: "shed", name: "Cabane démontée", geometry: square(lng: 4.95)).update!(properties: { "removed_on" => "2026-03-01" })
    with_feature(@map, layer: "plants", kind: "plant", name: "Pommier à planter", geometry: point(lng: 4.96))
    path = with_feature(@map, layer: "access", kind: "path", name: "Allée", geometry: { "type" => "LineString", "coordinates" => [ [ 4.98, 50.34 ], [ 4.981, 50.341 ] ] }).tap { _1.update!(properties: { "width_m" => 1.5, "surface" => "wood_chips", "notes_private" => "x" }) }
    row = with_feature(@map, layer: "drawings", kind: "line", name: "Rang densifié", geometry: square(lng: 4.97)).tap { _1.update!(properties: { "planned" => true }) }

    published = names(publish(options: { "feature_layers" => MapFeature::LAYERS - %w[networks] }))
    assert_includes published, "Grange"
    assert_includes published, "Cabane à démonter", "still standing today"
    assert_not_includes published, "Pommier à planter", "a plant not planted yet is a project too"
    assert_not_includes published, "Mare à creuser"
    assert_not_includes published, "Maison à construire"
    assert_not_includes published, "Serre de l'an prochain"
    assert_not_includes published, "Cabane démontée"
    assert_not_includes publish.features.map { _1["id"] }, row.id, "a drawing « En projet » is a project too"
    assert_not_includes publish.snapshot.to_json, "to_remove", "without the project, no intention shows"

    published = publish(options: { "feature_layers" => MapFeature::LAYERS - %w[networks], "show_planned" => true })
    shown = names(published)
    assert_includes shown, "Mare à creuser", "the owner chose to show the project"
    situation = published.features.to_h { |f| [ f["properties"]["name"], f["properties"].slice("planned", "to_remove", "planted_on") ] }
    assert_equal({ "planned" => true }, situation["Mare à creuser"], "the visitor can switch between today and the project")
    assert_equal({ "to_remove" => true }, situation["Cabane à démonter"])
    drawn = published.features.find { _1["id"] == row.id }
    assert_equal({ "planned" => true }, drawn["properties"].slice("planned"), "gone from « Aujourd'hui », like in the editor")
    assert_equal({}, situation["Grange"])
    assert_equal({}, situation["Pommier à planter"])
    assert_includes shown, "Pommier à planter"
    assert_includes shown, "Maison à construire"
    assert_not_includes shown, "Cabane démontée", "what was taken away never"
    assert_equal({ "width_m" => 1.5, "surface" => "wood_chips" }, published.features.find { _1["id"] == path.id }["properties"].slice("width_m", "surface", "notes_private"), "a path keeps its width, to be drawn at its size")

    house.update!(properties: { "built_on" => "2027-06-01", "height_m" => 7 })
    assert_includes names(publish), "Maison à construire", "once built, it is on the land like any other"
  end

  test "without the project, the plants shown are in the ground: « Aujourd'hui » keeps them" do
    planted = with_feature(@map, layer: "plants", kind: "plant", name: "Pommier planté", geometry: point(lng: 4.96))
    planted.update!(properties: { "planted_on" => "2025-11-20" })
    published = publish(options: { "feature_layers" => MapFeature::LAYERS - %w[networks] })
    assert_equal "2025-11-20", published.features.find { _1["id"] == planted.id }["properties"]["planted_on"]

    # A snapshot taken before the fix carries no date: it comes back from the published growth.
    published.snapshot["features"].each { _1["properties"].delete("planted_on") }
    published.save!
    assert_kind_of String, published.reload.features.find { _1["id"] == planted.id }["properties"]["planted_on"]
    assert_kind_of String, published.as_public[:features][:features].find { _1["id"] == planted.id }["properties"]["planted_on"]
  end

  test "the published 3D stands fences by type and height, the pontoons, and the silhouettes set down for scale" do
    line = { "type" => "LineString", "coordinates" => [ [ 4.98, 50.34 ], [ 4.981, 50.341 ] ] }
    fence = with_feature(@map, layer: "structures", kind: "fence", name: "Clôture", geometry: line).tap { _1.update!(properties: { "fence_type" => "electric", "height_m" => 1, "owner_note" => "x" }) }
    donkey = with_feature(@map, layer: "notes", kind: "scale_figure", name: nil, geometry: point(lng: 4.97)).tap { _1.update!(properties: { "figure" => "donkey" }) }
    pontoon = with_feature(@map, layer: "structures", kind: "pontoon", name: nil, geometry: line).tap { _1.update!(properties: { "width_m" => 1.4, "wood" => "oak", "owner_note" => "x" }) }
    yurt = with_feature(@map, layer: "structures", kind: "light_dwelling", name: nil, geometry: point(lng: 4.96)).tap { _1.update!(properties: { "dwelling_type" => "yurt", "length_m" => 6, "rotation_deg" => 90, "owner_note" => "x" }) }
    well = with_feature(@map, layer: "water", kind: "well", name: nil, geometry: point(lng: 4.95)).tap { _1.update!(properties: { "potable" => false }) }
    hives = with_feature(@map, layer: "animals", kind: "beehive", name: nil, geometry: point(lng: 4.94)).tap { _1.update!(properties: { "hives" => 4, "rotation_deg" => 135 }) }
    published = publish(options: { "feature_layers" => MapFeature::LAYERS - %w[networks] }).features.index_by { _1["id"] }
    assert_equal({ "rotation_deg" => 135 }, published[hives.id]["properties"].slice("hives", "rotation_deg"), "only what changes its look")
    assert_not_includes published[well.id]["properties"], "potable"
    assert_equal({ "dwelling_type" => "yurt", "length_m" => 6, "rotation_deg" => 90 }, published[yurt.id]["properties"].slice("dwelling_type", "length_m", "rotation_deg", "owner_note"))
    assert_equal({ "width_m" => 1.4, "wood" => "oak" }, published[pontoon.id]["properties"].slice("width_m", "wood", "owner_note"))
    assert_equal({ "fence_type" => "electric", "height_m" => 1 }, published[fence.id]["properties"].slice("fence_type", "height_m", "owner_note"))
    assert_equal "donkey", published[donkey.id]["properties"]["figure"]
  end

  test "variants: the retained one unless the team chooses; several to switch between" do
    kept = @map.variants.create!(name: "Verger productif")
    forest = @map.variants.create!(name: "Jardin-forêt")
    with_feature(@map, layer: "plants", kind: "plant", name: "Pommier commun", geometry: point(lng: 4.96))
    pear = with_feature(@map, layer: "plants", kind: "plant", name: "Poirier du verger", geometry: point(lng: 4.97)).tap { _1.update!(variant: kept) }
    chestnut = with_feature(@map, layer: "plants", kind: "plant", name: "Châtaignier de la forêt", geometry: point(lng: 4.98)).tap { _1.update!(variant: forest) }
    project = { "feature_layers" => MapFeature::LAYERS - %w[networks], "show_planned" => true }
    plants = ->(publication) { names(publication).select { _1.match?(/Pommier|Poirier|Châtaignier/) }.sort }

    retained = publish(kind: "deliverable", options: project)
    assert_equal [ "Poirier du verger", "Pommier commun" ], plants.call(retained), "without a choice, the retained variant"
    assert_equal [], retained.options["variant_ids"]
    assert_equal [ kept ], retained.shown_variants
    assert_nil retained.as_public[:variants], "one variant: nothing to switch, no name shown"
    assert_not retained.snapshot.to_json.include?("Jardin-forêt")

    chosen = publish(kind: "deliverable", options: project.merge("variant_ids" => [ forest.id.to_s ]))
    assert_equal [ forest.id ], chosen.options["variant_ids"]
    assert_equal [ "Châtaignier de la forêt", "Pommier commun" ], plants.call(chosen)
    assert_includes chosen.snapshot.dig("growth", "plants").map { _1["id"] }, chestnut.id, "its plants grow on the years bar"

    both = publish(kind: "deliverable", options: project.merge("variant_ids" => [ forest.id, kept.id ]))
    assert_equal [ "Châtaignier de la forêt", "Poirier du verger", "Pommier commun" ], plants.call(both)
    assert_equal [ { "id" => forest.id, "name" => "Jardin-forêt" }, { "id" => kept.id, "name" => "Verger productif" } ], both.as_public[:variants]
    tagged = both.features.to_h { [ _1["properties"]["name"], _1["properties"]["variant_id"] ] }
    assert_equal forest.id, tagged["Châtaignier de la forêt"]
    assert_equal kept.id, tagged["Poirier du verger"]
    assert_nil tagged["Pommier commun"], "the common project belongs to every variant"
    assert_equal [ forest, kept ], both.shown_variants
    grown = both.snapshot.dig("growth", "plants").map { _1["id"] }
    assert_includes grown, chestnut.id
    assert_includes grown, pear.id

    assert_equal [], MapPublication.normalize_options({ "variant_ids" => [ 999_999 ] }, @map)["variant_ids"], "only variants of this map"
  end

  test "address and notes are included only on request" do
    publication = publish(options: { "hide_address" => false, "show_notes" => true })
    assert_equal "Rue du Verger 12, 5530 Yvoir", publication.snapshot["map"]["address"]
    assert_equal "Rue du Verger 12, 5530 Yvoir", publication.as_public[:map][:address]
    assert_includes publication.snapshot.to_json, "4821"
  end

  test "only chosen feature layers are published; unknown layers are ignored" do
    publication = publish(options: { "feature_layers" => %w[water plants bogus] })
    assert_equal %w[water plants bogus] & MapFeature::LAYERS, publication.options["feature_layers"]
    publication = publish(options: { "feature_layers" => %w[water] })
    assert_equal [ "Mare du verger" ], names(publication)
  end

  test "the snapshot is frozen: later edits are not visible until published again" do
    publication = publish
    @tree.update!(name: "Noyer renommé")
    @map.features.create!(layer: "plants", kind: "tree", name: "Nouveau", geometry: point(lng: 4.906), created_by: @owner)
    assert_includes names(publication.reload), "Noyer"
    assert_not_includes names(publication), "Nouveau"
    assert publication.stale?

    again = publish
    assert_equal publication.id, again.id
    assert_equal publication.token, again.token, "same address"
    assert_equal 2, again.version
    assert_includes names(again), "Noyer renommé"
    assert_includes names(again), "Nouveau"
    assert_not again.stale?
  end

  test "unpublishing makes it not live; publishing again revives the same address" do
    publication = publish
    publication.unpublish!
    assert_not publication.live?
    assert_not publication.stale?
    token = publication.token
    assert_equal token, publish.token
    assert publication.reload.live?
  end

  test "an archived map's publication is not live" do
    publication = publish
    @map.update!(archived_at: Time.current)
    assert_not publication.reload.live?
  end

  test "renew_address! gives a new token" do
    publication = publish
    old = publication.token
    publication.renew_address!
    assert_not_equal old, publication.token
    assert_match(/\Adomaine-d-ahinvaux-/, publication.token)
  end

  test "title is required and defaults to the map name" do
    assert_equal @map.name, publish.title
    assert_equal "Autre titre", publish(title: "Autre titre").title
    assert_raises(ActiveRecord::RecordInvalid) { publish(title: "x" * 200) }
  end

  test "region layers: chosen ones only, enabled only, sensitive ones never while networks are hidden" do
    region = @map.region
    base = region.layers.create!(key: "ortho", name: "Orthophoto", url: "https://example.org/wms", kind: "wms", category: "base", layers: "ORTHO")
    cadastre = region.layers.create!(key: "cadastre", name: "Cadastre", url: "https://example.org/wms", kind: "wms", layers: "CAD")
    region.layers.create!(key: "reseaux_gaz", name: "Gaz", url: "https://example.org/wms", kind: "wms", group_name: "Réseaux")
    region.layers.create!(key: "elec", name: "Électricité", url: "https://example.org/wms", kind: "wms", options: { "sensitive" => true })
    region.layers.create!(key: "off", name: "Désactivée", url: "https://example.org/wms", kind: "wms", enabled: false)

    all = %w[ortho cadastre reseaux_gaz elec off nope]
    publication = publish(options: { "region_layers" => all })
    assert_equal %w[ortho cadastre], publication.snapshot["region_layer_keys"]
    assert_equal %w[cadastre ortho], publication.region_layers.map(&:key).sort

    shown = publish(options: { "region_layers" => all, "hide_networks" => false })
    assert_equal %w[cadastre elec ortho reseaux_gaz], shown.snapshot["region_layer_keys"].sort

    # defense in depth: a layer flagged sensitive after publication stops being served
    publication = publish(options: { "region_layers" => %w[ortho cadastre] })
    cadastre.update!(options: { "network" => true })
    assert_equal %w[ortho], publication.region_layers.map(&:key)

    # a layer disabled by the region stops being served too
    base.update!(enabled: false)
    assert_empty publication.reload.region_layers
  end

  test "a partial flight that misses the map gives way to the region's default photo" do
    seed_wallonia_photos
    stub_photo("ORTHO_2022_ETE", jpeg([ 255, 255, 255 ]))
    publication = publish(options: { "region_layers" => %w[ortho_2022_ete] })
    assert_equal %w[ortho_2022_ete], publication.snapshot["region_layer_keys"]
    assert_equal %w[ortho_2026], publication.region_layers.map(&:key)
    assert_equal "ortho_2026", publication.as_public[:layers].first[:key]
    assert_equal "ortho_2026", publication.region_layer("ortho_2026")&.key
    assert_nil publication.region_layer("ortho_2022_ete")
  end

  test "a partial flight over the map stays the base" do
    seed_wallonia_photos
    stub_photo("ORTHO_2022_ETE", jpeg)
    publication = publish(options: { "region_layers" => %w[ortho_2022_ete] })
    assert_equal %w[ortho_2022_ete], publication.region_layers.map(&:key)
  end

  test "the years bar is shown unless the owner turns it off" do
    assert_equal true, publish.as_public[:showGrowth]
    off = publish(options: { "show_growth" => false })
    assert_equal false, off.options["show_growth"]
    assert_equal false, off.as_public[:showGrowth]
  end

  test "as_public: tile urls point to the proxy of this publication, never to the provider" do
    @map.region.layers.create!(key: "ortho", name: "Orthophoto", url: "https://secret-provider.example/wms", kind: "wms",
                               category: "base", layers: "ORTHO", attribution: "© SPW", legend_url: "https://example.org/legend.png")
    publication = publish(options: { "region_layers" => %w[ortho] })
    data = publication.as_public
    layer = data[:layers].first
    assert_equal "#{publication.public_path}/tiles/ortho/{z}/{x}/{y}", layer[:tiles]
    assert_equal "© SPW", layer[:attribution]
    assert_not_includes data.to_json, "secret-provider"
    assert_equal "FeatureCollection", data[:features][:type]
    assert_equal 2, data[:features][:features].size
    assert_equal "Domaine d'Ahinvaux", data[:title]
  end

  test "zone and path names stay private unless the owner shows them" do
    map = maps(:ahinvaux)
    map.features.create!(layer: "notes", kind: "zone", name: "Zone à vendre au voisin",
                         geometry: { "type" => "Polygon", "coordinates" => [ [ [ 4.9, 50.34 ], [ 4.901, 50.34 ], [ 4.901, 50.341 ], [ 4.9, 50.34 ] ] ] })
    names = ->(publication) { publication.features.select { |f| f.dig("properties", "kind") == "zone" }.map { |f| f.dig("properties", "name") } }
    publication = MapPublication.publish!(map, by: users(:michael))
    assert_equal false, publication.options["show_zone_names"]
    assert_equal [ nil ], names.call(publication)
    assert_not_includes publication.snapshot.to_json, "Zone à vendre"

    publication = MapPublication.publish!(map, by: users(:michael), options: { "show_zone_names" => "1" })
    assert_equal [ "Zone à vendre au voisin" ], names.call(publication)
  end
end
