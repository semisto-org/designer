module Flood
  # The houses a storm comes to: those with water beside them deep enough to
  # come in at a door on the ground floor.
  class Doors
    # Metres of water.
    DEEP = 0.1
    # A smaller house is a shed (m²).
    SMALLEST = 30

    # `sheet`: the highest water of the storm (Sheets), on the land as it was.
    def initialize(land, sheets, directory, sheet)
      @land = land
      @sheets = sheets
      @directory = directory
      @sheet = sheet
    end

    def touched
      ground = File.binread(File.join(@directory, "ground.raw"))
      @land.houses.select do |house|
        @land.area(house) >= SMALLEST && around(house).any? do |x, y|
          pixel, cell = @sheets.pixel_of(*@land.frame.world(x, y)), @land.cell_at(x, y)
          surface = pixel && cell ? @sheet.byteslice(pixel * 2, 2).unpack1("v") : 0
          surface.positive? && (surface * 0.01) - ground.unpack1("e", offset: cell * 4) >= DEEP
        end
      end
    end

    # Where water is looked for around a house: its corners and its middle.
    def around(house)
      ring = house.rings.first
      [ ring.transpose.map { |values| values.minmax.sum / 2 }, *ring.uniq ]
    end
  end
end
