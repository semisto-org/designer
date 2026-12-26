module Flood
  # The water of each hour as the map reads it: a grid that lies straight on
  # the map (native/flood/sheets.c), one small file an hour. Read by
  # app/frontend/territories/storm/sheet.ts: change both together, and raise
  # Flood::Build::VERSION, which is part of their address.
  class Sheets
    # Pixels of the grid: 128 to a tile of this zoom, about 12 m each.
    ZOOM = 14
    SIZE = 128
    NODES = 32
    # A 16-bit surface and 8 bits of thin water.
    PIXEL = 3

    def initialize(land, directory)
      @land = land
      @directory = directory
      west, south, east, north = Maquette::Frame.new(land.box, srid: land.frame.srid, offset: land.frame.west % 1).mercator_box
      @left, @right = [ west, east ].map { |x| pixel(x) }
      @top, @bottom = [ north, south ].map { |y| pixel(-y) }
    end

    def wide = @right.ceil - @left.floor
    def high = @bottom.ceil - @top.floor

    # Where the grid lies: its corner and its size in the world's square, from 0 to 1.
    def place
      world = SIZE * (2.0**ZOOM)
      { "x" => @left.floor / world, "y" => @top.floor / world, "width" => wide / world, "height" => high / world, "cols" => wide, "rows" => high }
    end

    def parameters = { wide:, high: }
    def pixels = wide * high

    # The number of the pixel at a place in the world's square; nil outside.
    def pixel_of(x, y)
      column, row = (x * SIZE * (2**ZOOM)).floor - @left.floor, (y * SIZE * (2**ZOOM)).floor - @top.floor
      (row * wide) + column if column.between?(0, wide - 1) && row.between?(0, high - 1)
    end

    # For each point of a loose mesh, the storm's cell it falls on.
    def write
      across, down = [ wide, high ].map { |side| (side / NODES) + 2 }
      nodes = (0...down).flat_map { |j| (0...across).map { |i| [ metres(@left.floor + (i * NODES) + 0.5), -metres(@top.floor + (j * NODES) + 0.5) ] } }
      cells = Places.transform(nodes, 3857, @land.frame.srid).map { |x, y| [ ((x - @land.frame.west) / Land::CELL).round(3), ((@land.frame.north - y) / Land::CELL).round(3) ].join(" ") }
      File.write(File.join(@directory, "places.txt"), [ "#{across} #{down} #{NODES}", *cells ].join("\n"))
    end

    # Yields each sheet's name (the hour, then « top », the highest of all) and bytes.
    def each(hours)
      bytes = wide * high * PIXEL
      File.open(File.join(@directory, "sheets.raw"), "rb") do |file|
        [ *(0...hours).map(&:to_s), "top" ].each { |name| yield name, ActiveSupport::Gzip.compress(file.read(bytes)) }
      end
    end

    private
      def scale = SIZE * (2**ZOOM) / Maquette::Frame::WORLD
      def pixel(metres) = (metres + (Maquette::Frame::WORLD / 2)) * scale
      def metres(pixel) = (pixel / scale) - (Maquette::Frame::WORLD / 2)
  end
end
