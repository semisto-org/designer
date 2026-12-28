require "test_helper"

# Two or three formulas in one offer (Offer::Formulas): each its own
# pricing, one document, frozen together in a version.
class OfferFormulasTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @offer = Offer.build_for(@map)
    @offer.inputs = { "scope" => [ { "id" => "a", "planting_type" => "forest_garden", "measure" => 2_000 } ],
                      "document" => { "letter" => "Bonjour {client}" } }
    @offer.save!
  end

  test "an offer starts with one formula, and nothing is frozen for it" do
    assert_not @offer.multiple_formulas?
    assert_equal [ "main" ], @offer.formula_entries.map { _1["key"] }
    assert_equal [], @offer.formulas_summary
    assert_equal [], @offer.frozen_formulas
  end

  test "a new formula copies the pricing, never the document, and prices on its own" do
    key = @offer.add_formula(name: "Co-design")
    @offer.save!
    assert @offer.reload.multiple_formulas?
    assert_equal [ "Formule 1", "Co-design" ], @offer.formula_entries.map { _1["name"] }
    assert_nil @offer.formula_inputs(key)["document"]["letter"]
    assert_equal @offer.result.dig("totals", "total_tvac"), @offer.formula_result(key).dig("totals", "total_tvac")

    bigger = @offer.formula_inputs(key).deep_dup
    bigger["scope"].first["measure"] = 6_000
    @offer.set_formula_inputs(key, bigger)
    @offer.save!
    @offer.reload
    assert_operator @offer.formula_result(key).dig("totals", "total_tvac"), :>, @offer.result.dig("totals", "total_tvac")
    assert_equal 2_000, @offer.inputs["scope"].first["measure"], "the offer's own formula is untouched"
  end

  test "three formulas at most, one recommended at most" do
    b = @offer.add_formula
    c = @offer.add_formula
    assert_nil @offer.add_formula
    @offer.recommend_formula(b)
    @offer.recommend_formula(c)
    assert_equal [ c ], @offer.formula_entries.select { _1["recommended"] }.map { _1["key"] }
    @offer.recommend_formula(c, false)
    assert_empty @offer.formula_entries.select { _1["recommended"] }
    assert @offer.valid?
  end

  test "removing the offer's own formula hands its place to the next, letter kept" do
    key = @offer.add_formula(name: "Design plus")
    inputs = @offer.formula_inputs(key).deep_dup
    inputs["scope"].first["measure"] = 3_000
    @offer.set_formula_inputs(key, inputs)
    @offer.remove_formula("main")
    @offer.save!
    @offer.reload
    assert_not @offer.multiple_formulas?
    assert_equal 3_000, @offer.inputs["scope"].first["measure"]
    assert_equal "Bonjour {client}", @offer.inputs.dig("document", "letter")
  end

  test "a version freezes every formula, and starting again from it brings them back" do
    key = @offer.add_formula(name: "Co-design")
    @offer.recommend_formula(key)
    @offer.save!
    version = @offer.save_version!(user: users(:michael))
    assert version.multiple_formulas?
    entries = version.formulas_with_numbers
    assert_equal [ "Formule 1", "Co-design" ], entries.map { _1["name"] }
    assert entries.all? { _1["result"].dig("totals", "total_tvac") }
    assert_equal [ false, true ], version.formulas_summary.map { _1[:recommended] }

    @offer.remove_formula(key)
    @offer.save!
    @offer.restore!(version, user: users(:michael))
    assert_equal [ "main", key ], @offer.reload.formula_entries.map { _1["key"] }
  end

  test "the client document keeps a phase any formula offers" do
    key = @offer.add_formula
    inputs = @offer.formula_inputs(key).deep_dup
    @offer.set_formula_inputs(key, inputs.merge("phases_off" => [ "implementation" ]))
    @offer.inputs = @offer.inputs.merge("phases_off" => [ "pre_design" ])
    @offer.save!
    document = Offer::ClientDocument.for(@offer, map: @map, issuer: "Semisto")
    assert_equal 2, document.formulas.size
    assert_includes document.enabled_phases, "pre_design"
    assert_includes document.enabled_phases, "implementation"
  end
end
