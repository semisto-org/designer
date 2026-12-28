require "test_helper"

class Maquette::TreesTest < ActiveSupport::TestCase
  LEAVES = [ 70, 95, 50 ].freeze

  test "a tree felled since the survey is left out" do
    # The photo shows a ploughed field where the second oak stood.
    found = trees([ [ 30, 12, 6 ], [ 70, 12, 6 ] ]) { |x| x < 50 ? LEAVES : [ 190, 175, 150 ] }
    assert_equal 1, found.size
    assert_in_delta 30, found.first.x, 1
    assert_in_delta 12, found.first.height, 0.5
  end

  test "neither a pylon nor grey concrete is a tree, a copper beech is one" do
    found = trees([ [ 20, 28, 2.4 ], [ 50, 9, 5 ], [ 80, 14, 7 ] ]) { |x| x < 35 ? LEAVES : x < 65 ? [ 92, 94, 96 ] : [ 88, 58, 60 ] }
    assert_equal [ 80 ], found.map { |tree| tree.x.round }
  end

  private
    # Crowns [x, height, half width] in a row on flat land, 100 m long; the
    # block gives the photo's colour at a place.
    def trees(crowns)
      frame = Maquette::Frame.new([ 0, 0, 100, 60 ], srid: 3812)
      Dir.mktmpdir do |directory|
        terrain, surface = %w[terrain surface].map { |name| Maquette::HeightGrid.create(File.join(directory, name), frame) }
        terrain.write((Vips::Image.black(100, 60) + 50).cast(:float), 0, 0)
        heights = Array.new(60) do |row|
          Array.new(100) do |col|
            50 + crowns.map { |x, height, half| [ height * (1 - ((((col + 0.5 - x)**2) + ((29.5 - row)**2)) / (half**2.0))), 0 ].max }.max
          end
        end
        surface.write(Vips::Image.new_from_array(heights).cast(:float), 0, 0)
        summer = Object.new
        summer.define_singleton_method(:colour) { |cells| yield cells.first.first }
        everywhere = [ [ [ [ 0, 0 ], [ 0, 60 ], [ 100, 60 ], [ 100, 0 ] ] ] ]
        Maquette::Trees.new(terrain, surface, summer:).in([ 0, 0, 100, 60 ], inside: everywhere, buildings: [])
      end
    end
end
