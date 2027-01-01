require "test_helper"

# Who could hold a place a guild lacks, from the catalogue and nothing else.
class GuildOffersTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @offers = GuildOffers.new(@map, user: users(:michael))
    @alder, @comfrey, @robinia, @strawberry, @apple = plant_species(:alder, :comfrey, :robinia, :strawberry, :apple)
  end

  test "each place of a guild is offered the species whose sheet gives them that role" do
    roles = @offers.roles.transform_values { |list| list.map { _1.species } }
    assert_equal %w[tree nitrogen shrub herb ground climber], roles.keys
    assert_equal [ @alder ], roles["nitrogen"]
    assert_includes roles["tree"], @apple
    assert_equal [ @comfrey ], roles["herb"]
    assert_equal [ @strawberry ], roles["ground"]
    assert_empty roles["climber"], "no climber in the catalogue: nothing is invented"
  end

  test "a species known to be invasive here is never offered, and says why when asked for by its name" do
    assert @robinia.nitrogen_fixer?
    assert_not_includes @offers.roles.values.flatten.map(&:species), @robinia
    assert_not_includes @offers.search("fixatrice")[:offers].map(&:species), @robinia
    found = @offers.search("robinia")[:offers].sole.as_json
    assert_equal "envahissante ici : à ne pas planter", found[:avoid]
  end

  test "a role is asked for in French or in Dutch, by the beginning of its name" do
    { "fixatrice" => "nitrogen", "Fixa" => "nitrogen", "plante de service" => "nitrogen", "légumineuses" => "nitrogen", "stikstofbinder" => "nitrogen",
      "couvre-sol" => "ground", "bodembedekker" => "ground", "grimpante" => "climber", "klimplant" => "climber", "arbuste" => "shrub", "struik" => "shrub",
      "vivace" => "herb", "vaste plant" => "herb", "arbre" => "tree", "boom" => "tree", "mellifère" => "mellifere", "bijen" => "mellifere", "paillage" => "mulch" }
      .each { |word, role| assert_equal role, GuildOffers.role_for(word), word }
    assert_nil GuildOffers.role_for("consoude")
    assert_nil GuildOffers.role_for("az"), "two letters name nothing yet"
  end

  test "one line says what it does there, and where that comes from" do
    plant_field_source(@alder, "eco_services", source: "trefle", status: "sourced")
    row = @offers.search("fixatrice")[:offers].sole.as_json
    assert_equal "nitrogen", row[:role]
    assert_match(/\ANourrit la terre en azote/, row[:why])
    assert row[:source][:verified]
    assert_equal I18n.t("plants.sources.trefle"), row[:source][:name]
    assert_equal 8, row[:growth][:spreadM], "how wide it gets, to offer it at its distance"
    assert_nil row[:item][:id], "it is not in the palette, and asking puts nothing there"
    assert_not @map.palette_items.exists?(species: @alder)
  end

  test "a role without a source says nothing of it rather than guess one" do
    @comfrey.field_sources.destroy_all
    assert_nil @offers.offers("herb").sole.source
  end

  test "the palette comes first, and a species already there is left out when asked" do
    alder = @map.palette_items.create!(species: @alder)
    row = GuildOffers.new(@map).offers("nitrogen").sole.as_json
    assert row[:chosen]
    assert_equal alder.id, row[:item][:id]
    assert_empty GuildOffers.new(@map).offers("nitrogen", without: [ @alder.id ])
  end

  test "less hardy than the winters there, it is not offered" do
    winters = ->(zone) { @map.define_singleton_method(:hardiness_zone) { zone }; GuildOffers.new(@map).offers("shrub").map(&:species) }
    assert_includes winters.(8), plant_species(:rosemary)
    assert_not_includes winters.(6), plant_species(:rosemary)
  end

  test "in the language of the page" do
    I18n.with_locale(:nl) { assert_equal "voedt de grond met stikstof", @offers.search("stikstof")[:offers].sole.why.downcase.split(" · ").first }
  end

  private
    def plant_field_source(species, field, **attributes)
      row = species.field_sources.find_or_initialize_by(field:)
      row.update!(attributes)
      species.field_sources.reset
    end
end
