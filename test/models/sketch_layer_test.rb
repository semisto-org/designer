require "test_helper"

class SketchLayerTest < ActiveSupport::TestCase
  setup { @map = maps(:ahinvaux) }

  def sketch(layer, coordinates = [ [ 4.87, 50.33 ], [ 4.8701, 50.3301 ] ])
    @map.features.create!(layer: "notes", kind: "sketch", geometry: { type: "LineString", coordinates: },
                          properties: { "sketch_layer_id" => layer.id, "strokes" => [ { "b" => "pencil", "w" => 0.05, "p" => [ 40, 60 ] } ] })
  end

  test "a sheet is named, squished, and goes on top of the others" do
    first = @map.sketch_layers.create!(name: "  Esquisse   1 ")
    second = @map.sketch_layers.create!(name: "Idées eau")
    assert_equal "Esquisse 1", first.name
    assert_equal [ first, second ], @map.sketch_layers.to_a
    assert_operator second.position, :>, first.position
    assert_equal 1.0, first.opacity
  end

  test "a sheet needs a name, and an opacity it can still be seen at" do
    refute @map.sketch_layers.new(name: " ").valid?
    refute @map.sketch_layers.new(name: "x" * 61).valid?
    refute @map.sketch_layers.new(name: "Calque", opacity: 0).valid?
    assert @map.sketch_layers.new(name: "Calque", opacity: 0.4).valid?
  end

  test "it counts its sketches, and takes them away with it" do
    layer = @map.sketch_layers.create!(name: "Bulles")
    other = @map.sketch_layers.create!(name: "Eau")
    sketch(layer)
    sketch(layer)
    kept = sketch(other)
    assert_equal({ layer.id => 2, other.id => 1 }, SketchLayer.sketch_counts(@map))
    assert_equal 2, layer.as_inertia[:sketches]

    assert_difference -> { @map.features.count }, -2 do
      layer.destroy!
    end
    assert MapFeature.exists?(kept.id)
  end

  test "a sketch keeps how it was drawn" do
    feature = sketch(@map.sketch_layers.create!(name: "Calque 1"))
    assert_equal [ { "b" => "pencil", "w" => 0.05, "p" => [ 40, 60 ] } ], feature.reload.properties["strokes"]
  end
end
