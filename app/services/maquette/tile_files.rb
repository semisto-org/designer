module Maquette
  # What the map reads for one tile (zoom ZOOM) of a commune's model: its
  # buildings and waters, its trees. Small binary files, little-endian, read by
  # app/frontend/territories/maquette/tileFiles.ts: change both together, and
  # raise VERSION, which is part of their address.
  #
  # Places are in 1/16384 of the tile from its north-west corner, which holds
  # what runs over its edge.
  module TileFiles
    VERSION = 1
    ZOOM = 14
    UNITS = 16_384
    # Heights: 5 cm.
    STEP = 20
    NO_WALL = 0xFFFF
    FAR = (2**31) - 1
    KINDS = { "ANE" => 1, "CPE" => 1 }.freeze

    module_function

    # The tile a place falls in, and its place there.
    def locate(world)
      x, y = world.map { |v| v * (2**ZOOM) }
      [ x.floor, y.floor ]
    end

    def place(world, tile, limit = 32_767)
      world.each_with_index.map { |v, k| (((v * (2**ZOOM)) - tile[k]) * UNITS).round.clamp(-limit - 1, limit) }
    end

    # `buildings`: BuildingFit::Building with `colours` (one RGB per face);
    # `waters`: pairs of a Water::Surface and its colour. Waters run far over
    # a tile's edge, so their places take more room.
    def buildings(buildings, waters, tile, frame)
      out = [ buildings.size ].pack("V")
      buildings.each do |building|
        faces = building.faces.reject { |face| face.ring.size > 255 }.first(255)
        out << [ (building.ground * STEP).round.clamp(0, 65_535), (building.measured ? 1 : 0) | (KINDS.fetch(building.kind, 0) << 1), building.id.to_i % 251, faces.size ].pack("vCCC")
        faces.each_with_index do |face, k|
          out << [ *building.colours[k], face.ring.size ].pack("C4")
          face.ring.each_with_index do |(x, y, height), i|
            wall = face.walls[i]
            out << place(frame.world(building.x + x, building.y + y), tile).pack("s<2")
            out << [ units(height), *(wall ? wall.map { |low| units(low) } : [ NO_WALL, NO_WALL ]) ].pack("v3")
          end
        end
      end
      out << [ waters.size ].pack("V")
      waters.each do |surface, colour|
        out << [ *colour, [ surface.points.size, 255 ].min ].pack("C4")
        surface.points.first(255).each do |ring|
          out << [ ring.size ].pack("V")
          ring.each { |x, y, height| out << place(frame.world(x, y), tile, FAR).pack("l<2") << [ (height * STEP).round.clamp(0, 65_535) ].pack("V") }
        end
      end
      out
    end

    def trees(trees, tile, frame)
      out = [ trees.size ].pack("V")
      trees.each do |tree|
        out << place(frame.world(tree.x, tree.y), tile).pack("s<2")
        out << [ (tree.ground * STEP).round.clamp(0, 65_535), (tree.height * 4).round.clamp(0, 255), (tree.radius * 10).round.clamp(0, 255),
                 *tree.colour, tree.evergreen ? 1 : 0 ].pack("vC6")
      end
      out
    end

    def units(height) = (height * STEP).round.clamp(0, NO_WALL - 1)
  end
end
