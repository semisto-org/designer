require "test_helper"
require "test_helpers/territories_test_helper"

class TerritoryNotebookTest < ActiveSupport::TestCase
  setup do
    @team = make_team("Semisto", admin: users(:michael))
    @team.grant_territory_module!
    @territory = make_territory(@team)
  end

  def add(kind, title, status: "active", geometry: nil, **properties)
    @territory.items.create!(kind:, title:, status:, geometry:, properties:, source: status == "draft" ? "ai" : "human", rationale: ("Trouvé en ligne." if status == "draft"))
  end

  def notebook(version) = TerritoryNotebook.new(@territory, version:).as_inertia

  test "leads come soil first, hypotheses apart, farmland waits for the farmer" do
    add("lead", "Ouvrage en bas", rank: "structure", land: "public", seen_on_site: true, geometry: inside_point)
    add("lead", "Couvert d'hiver", rank: "soil", land: "agricultural", seen_on_site: true, farmer: { contacted_on: "2026-11-02", answer: "yes" })
    add("lead", "Haie à voir", rank: "slow", land: "public")
    add("lead", "Fascine chez un exploitant", rank: "slow", land: "agricultural", seen_on_site: true)
    add("lead", "Brouillon", status: "draft", rank: "soil", land: "public", seen_on_site: true)

    working = notebook("working")
    assert_equal [ "Couvert d'hiver", "Ouvrage en bas" ], working[:leads].map { _1[:title] }
    assert_equal [ "Haie à voir" ], working[:hypotheses].map { _1[:title] }
    assert_equal 1, working[:waitingForFarmer]
  end

  test "the public version: no hypotheses, no farmer, no outline on private land, seen markers only" do
    add("lead", "Haie publique", land: "public", seen_on_site: true, geometry: inside_point)
    add("lead", "Haie privée", land: "private", seen_on_site: true, farmer: { answer: "yes", contacted_on: "2026-11-02" }, geometry: inside_point)
    add("lead", "Hypothèse", land: "public", geometry: inside_point, first_step: 1)
    add("marker", "Calculé", proof: "computed", geometry: inside_point)
    add("marker", "Vu", proof: "seen", geometry: inside_point)

    public_notebook = notebook("public")
    assert_empty public_notebook[:hypotheses]
    assert_empty public_notebook[:firstSteps]
    leads = public_notebook[:leads].index_by { _1[:title] }
    assert leads["Haie publique"][:geometry]
    assert_nil leads["Haie privée"][:geometry]
    assert_nil leads["Haie privée"][:farmer]
    assert_equal [ "Vu" ], public_notebook[:shows][:markers].map { _1[:title] }
    assert_equal [ "lead", "marker" ], public_notebook[:mapFeatures].map { _1[:properties][:kind] }.sort

    working = notebook("working")
    assert_equal [ "Calculé", "Vu" ], working[:shows][:markers].map { _1[:title] }.sort
    assert_equal [ "Hypothèse" ], working[:firstSteps].map { _1[:title] }
    refute working[:mapFeatures].any? { _1[:properties][:title] == "Hypothèse" }, "a hypothesis is never on the map"
  end

  test "a lead the farmer refused or is weighing stays out of the public version, and is never drawn on the field" do
    farmer = ->(answer) { { contacted_on: "2026-11-02", answer: } }
    add("lead", "Haie acceptée", land: "agricultural", seen_on_site: true, geometry: inside_point, farmer: farmer.("yes"))
    add("lead", "Haie refusée", land: "agricultural", seen_on_site: true, geometry: inside_point, farmer: farmer.("no"))
    add("lead", "Haie en réflexion", land: "agricultural", seen_on_site: true, geometry: inside_point, farmer: farmer.("thinking"))
    add("lead", "Foncier inconnu", seen_on_site: true, geometry: inside_point)

    assert_equal [ "Haie acceptée" ], notebook("public")[:leads].map { _1[:title] }

    working = notebook("working")
    assert_equal [ "Haie acceptée", "Haie en réflexion", "Haie refusée" ], working[:leads].map { _1[:title] }.sort
    assert_equal 1, working[:waitingForFarmer]
    drawn = working[:mapFeatures].map { _1[:properties][:title] }
    refute_includes drawn, "Haie refusée"
    assert_includes drawn, "Haie en réflexion"
  end

  test "a soil practice on farmland enters the working notebook without outline, and the public one only after yes" do
    add("lead", "Couvert d'hiver", rank: "soil", land: "agricultural", seen_on_site: true, geometry: inside_point)
    add("lead", "Sens du travail", rank: "soil", land: "agricultural", seen_on_site: true, geometry: inside_point,
                                   farmer: { contacted_on: "2026-11-02", answer: "yes" })

    working = notebook("working")
    assert_equal [ "Couvert d'hiver", "Sens du travail" ], working[:leads].map { _1[:title] }.sort
    assert_equal 0, working[:waitingForFarmer]
    assert_nil working[:leads].find { _1[:title] == "Couvert d'hiver" }[:geometry]
    assert_equal [ "Sens du travail" ], working[:mapFeatures].map { _1[:properties][:title] }

    assert_equal [ "Sens du travail" ], notebook("public")[:leads].map { _1[:title] }
  end

  test "sub-basins come upstream first, with what was seen in each, and group markers and leads" do
    lower = add("basin", "Vallée basse", order: 2, outlet: "la Meuse")
    upper = add("basin", "Vallon amont", geometry: commune_square(size: 0.02), order: 1, outlet: "le Bocq")
    add("marker", "Coulée vue", proof: "seen", basin_id: upper.id, geometry: inside_point)
    add("marker", "Calculé", proof: "computed", basin_id: upper.id)
    add("lead", "Haie publique", land: "public", seen_on_site: true, basin_id: lower.id)
    add("lead", "Sans bassin", land: "public", seen_on_site: true)

    working = notebook("working")
    assert_equal [ "Vallon amont", "Vallée basse" ], working[:basins].map { _1[:title] }
    amont = working[:basins].first
    assert_equal [ 1, 1, "le Bocq" ], [ amont[:seenMarkers], working[:basins].last[:leads], amont[:outlet] ]
    assert amont[:areaKm2] > 1
    assert_equal({ "Haie publique" => lower.id, "Sans bassin" => nil }, working[:leads].to_h { [ _1[:title], _1[:basinId] ] })
    assert_includes working[:mapFeatures].map { _1[:properties][:kind] }, "basin"
  end

  test "expectations name their sources" do
    source = add("source", "PCDN 2016", url: "https://example.org/pcdn.pdf")
    add("expectation", "Restaurer les haies", year: 2016, source_ids: [ source.id ])
    expectation = notebook("working")[:says][:expectations].sole
    assert_equal [ "PCDN 2016" ], expectation[:sources].map { _1[:title] }
    refute expectation[:validated]
  end

  test "a lead confirmed by an actor reaches the public notebook, named by their organisation only" do
    giser = add("actor", "Jean Dupont", organization: "Cellule GISER")
    add("lead", "Haie confirmée", land: "public", verification: "actor", verified_by_id: giser.id, verified_on: "2026-11-10", geometry: inside_point)
    add("lead", "Fascine par un riverain", land: "public", verification: "actor", verified_by: "Mme Lambert")
    add("lead", "Lue au bureau", land: "public", confirm_with_id: giser.id)

    working = notebook("working")
    assert_equal [ "Fascine par un riverain", "Haie confirmée" ], working[:leads].map { _1[:title] }.sort
    assert_equal [ "Lue au bureau" ], working[:hypotheses].map { _1[:title] }
    assert_equal 1, working[:toConfirm]
    assert_equal({ level: "actor", by: "Jean Dupont", on: "2026-11-10" }, working[:leads].find { _1[:title] == "Haie confirmée" }[:verification])

    public_notebook = notebook("public")
    leads = public_notebook[:leads].index_by { _1[:title] }
    assert_equal [ "Fascine par un riverain", "Haie confirmée" ], leads.keys.sort
    assert_equal "Cellule GISER", leads["Haie confirmée"][:verification][:by]
    assert_nil leads["Fascine par un riverain"][:verification][:by], "a free name never goes public"
    assert_equal 0, public_notebook[:toConfirm]
    assert public_notebook[:mapFeatures].any? { _1[:properties][:title] == "Haie confirmée" }
  end

  test "the summary counts what the dossier holds and ranks sub-basins by dated damage" do
    upstream = add("basin", "Plateau", order: 1)
    village = add("basin", "Village", order: 2)
    quiet = add("basin", "Vallon calme", order: 3)
    add("marker", "Coulée 2016", basin_id: village.id, marker_kind: "mudflow", occurred_on: "2016-06-23")
    add("marker", "Inondation 2021", basin_id: village.id, marker_kind: "flood", occurred_on: "2021-06-29")
    add("marker", "Mare disparue", basin_id: quiet.id, marker_kind: "lost_pond", occurred_on: "1971")
    add("marker", "Boue au plateau", basin_id: upstream.id, marker_kind: "erosion", occurred_on: "2024-05")
    add("expectation", "Planter des haies", year: 2025, validated: true)
    add("actor", "Contrat de rivière")

    summary = TerritoryNotebook.new(@territory).summary
    assert_equal({ count: 3, since: 2016, basins: 2 }, summary[:damage])
    assert_equal 3, summary[:basins]
    assert_equal({ count: 1, validated: 1 }, summary[:expectations])
    assert_equal [ "Village", "Plateau" ], summary[:priorities].map { _1[:title] }
    assert_equal [ "high", "medium" ], summary[:priorities].map { _1[:level] }
    refute summary[:priorities].first[:set]
    assert_nil summary[:basinPriorities][quiet.id], "no damage, no priority: never « low » for lack of knowledge"
    assert_equal 8, summary[:progress][:desk], "the sub-basins, markers and expectation all wait at the desk"
  end

  test "a priority set by the team wins over the derived one, with its reason" do
    village = add("basin", "Village", order: 2)
    upstream = add("basin", "Plateau", order: 1, priority: "high", priority_reason: "Toute l'eau du village vient de là.")
    add("marker", "Inondation", basin_id: village.id, marker_kind: "flood", occurred_on: "2021")
    village.update!(properties: village.properties.merge("priority" => "low"))

    summary = TerritoryNotebook.new(@territory).summary
    assert_equal [ "Plateau" ], summary[:priorities].map { _1[:title] }
    assert summary[:priorities].first[:set]
    assert_equal "Toute l'eau du village vient de là.", summary[:priorities].first[:reason]
    assert_equal "low", summary[:basinPriorities][village.id]
    feature = TerritoryNotebook.new(@territory).as_inertia[:mapFeatures].find { _1[:properties][:id] == upstream.id }
    assert_equal "high", feature&.dig(:properties, :priority) if upstream.geometry
  end

  test "the public version never prints an actor's description, which often names the person met" do
    @territory.items.create!(kind: "actor", title: "Conseiller en environnement", status: "active", source: "human",
                             body: "Jean Dupont occupe la fonction depuis 2020.", properties: { organization: "Commune" })
    assert_nil notebook("public")[:says][:actors].first[:body]
    assert_nil notebook("public")[:summary][:fromAi]
    assert_includes notebook("working")[:says][:actors].first[:body], "Jean Dupont"
  end
end
