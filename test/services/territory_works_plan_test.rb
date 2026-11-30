require "test_helper"
require "test_helpers/territories_test_helper"

class TerritoryWorksPlanTest < ActiveSupport::TestCase
  setup do
    @team = make_team("Semisto", admin: users(:michael))
    @team.grant_territory_module!
    @territory = make_territory(@team)
  end

  def add(kind, title, geometry: nil, **properties)
    @territory.items.create!(kind:, title:, status: "active", source: "human", geometry:, properties:)
  end

  def line = { "type" => "LineString", "coordinates" => [ [ 4.89, 50.32 ], [ 4.90, 50.32 ] ] }
  def plan(version = "working") = TerritoryWorksPlan.new(@territory, version:).as_inertia

  test "works are numbered upstream first, measured on their outline, with what the dossier gives" do
    down = add("basin", "Aval", order: 2)
    up = add("basin", "Amont", order: 1, priority: "high", priority_reason: "Deux coulées en 2021")
    add("marker", "Coulée de boue", marker_kind: "mudflow", basin_id: up.id, occurred_on: "2021-07-13", geometry: inside_point)
    vote = add("expectation", "Planter des haies", year: 2025)
    add("lead", "Verger communal", basin_id: down.id, land: "public", work_kind: "orchard", quantities: { trees: 45 })
    add("lead", "Haie sur la courbe", basin_id: up.id, rank: "slow", land: "public", work_kind: "hedge", geometry: line,
        quantities: { trees: 50, shrubs: 1500 }, species: [ "Charme", "Érable champêtre" ], timing: "Hiver 2027", funding: "Subvention haies",
        expectation_ids: [ vote.id ], keeper: { role: "Agent végétalisation" })

    works = plan[:works]
    assert_equal [ "Haie sur la courbe", "Verger communal" ], works.map { _1[:title] }
    assert_equal [ 1, 2 ], works.map { _1[:number] }
    hedge = works.first
    assert_in_delta 711, hedge[:quantities][:lengthM], 5
    assert hedge[:quantities][:lengthMeasured]
    assert_equal 1500, hedge[:quantities][:shrubs]
    assert_equal "tree", hedge[:family]
    assert_equal "to_check", hedge[:status]
    assert_equal [ "Charme", "Érable champêtre" ], hedge[:species]
    assert_equal [ "Coulée de boue" ], hedge[:damage].map { _1[:title] }
    assert_equal "Deux coulées en 2021", hedge[:basin][:reason]
    assert_equal [ { title: "Planter des haies", year: 2025 } ], hedge[:answers]
    assert_equal 2, hedge[:anchor].size
    refute hedge.key?(:cost), "no amount per work (Michael, 2026-11-30)"
    assert_equal({ count: 2, trees: 95, shrubs: 1500 }, plan[:totals].slice(:count, :trees, :shrubs))
    assert_in_delta 711, plan[:totals][:treeLengthM], 5
  end

  test "farmland without the farmer's yes is a fuzzy zone at work, and stays out of the public plan" do
    add("lead", "Haie chez un exploitant", land: "agricultural", work_kind: "hedge", geometry: line)
    add("lead", "Haie confirmée", land: "public", work_kind: "hedge", geometry: line, verification: "site", verified_by: "Équipe", verified_on: "2026-11-20")
    add("lead", "Haie privée acceptée", land: "private", work_kind: "hedge", geometry: line, verification: "site", verified_by: "Équipe",
        farmer: { contacted_on: "2026-11-02", answer: "yes" })

    working = plan[:works].index_by { _1[:title] }
    assert_equal "fuzzy", working["Haie chez un exploitant"][:status]
    assert_equal "verified", working["Haie confirmée"][:status]

    public_works = plan("public")[:works].index_by { _1[:title] }
    assert_equal [ "Haie confirmée", "Haie privée acceptée" ], public_works.keys.sort
    assert public_works["Haie confirmée"][:geometry]
    assert_nil public_works["Haie privée acceptée"][:geometry], "the public plan draws on public land only"
  end
end
