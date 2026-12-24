require "test_helper"

class Maquette::TreesTest < ActiveSupport::TestCase
  # Two oaks 12 m tall on flat land; the photo shows leaves on the first, a
  # ploughed field where the second stood.
  test "a tree felled since the survey is left out" do
    frame = Maquette::Frame.new([ 0, 0, 100, 60 ], srid: 3812)
    Dir.mktmpdir do |directory|
      terrain, surface = %w[terrain surface].map { |name| Maquette::HeightGrid.create(File.join(directory, name), frame) }
      terrain.write((Vips::Image.black(100, 60) + 50).cast(:float), 0, 0)
      heights = Array.new(60) { |row| Array.new(100) { |col| 50 + [ 30, 70 ].map { |x| [ 12 - ((((col + 0.5 - x)**2) + ((29.5 - row)**2)) * 0.35), 0 ].max }.max } }
      surface.write(Vips::Image.new_from_array(heights).cast(:float), 0, 0)
      summer = Object.new
      summer.define_singleton_method(:colour) { |cells| cells.first.first < 50 ? [ 70, 95, 50 ] : [ 190, 175, 150 ] }

      found = Maquette::Trees.new(terrain, surface, summer:).in([ 0, 0, 100, 60 ], inside: [ [ [ [ 0, 0 ], [ 0, 60 ], [ 100, 60 ], [ 100, 0 ] ] ] ], buildings: [])
      assert_equal 1, found.size
      assert_in_delta 30, found.first.x, 1
      assert_in_delta 12, found.first.height, 0.5
    end
  end
end
