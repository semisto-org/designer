require "test_helper"

class Maquette::BuildingFitTest < ActiveSupport::TestCase
  test "a round tower drawn with many points keeps its shape" do
    frame = Maquette::Frame.new([ 0, 0, 40, 40 ], srid: 3812, offset: 0.5)
    Dir.mktmpdir do |directory|
      ground, top = { "ground" => 100.0, "top" => 109.0 }.map do |name, height|
        path = File.join(directory, "#{name}.raw")
        File.binwrite(path, Array.new(frame.cols * frame.rows, (height / Maquette::HeightGrid::UNIT).round).pack("v*"))
        Maquette::HeightGrid.new(path, frame)
      end
      ring = (0..40).map { |i| [ 20 + (3 * Math.cos(i * Math::PI / 20)), 20 + (3 * Math.sin(i * Math::PI / 20)) ] }
      tower = Maquette::BuildingFit.new(ground, top).call(id: 1, kind: "ANE", rings: [ ring ])
      assert tower.measured
      assert_in_delta 28, tower.faces.sum { |face| Maquette::Rings.area(face.ring).abs }, 4
      assert_in_delta 9, tower.faces.first.ring.first[2], 0.1
    end
  end
end
