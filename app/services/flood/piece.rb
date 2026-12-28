module Flood
  # A small valley taken out of the land a storm runs on, to replay a rain on
  # it alone (native/flood/storm.c): only its own water runs there, so what
  # comes out of it, and what works change to that, is its own, whatever the river
  # it meets does that day. The land around drinks all that falls on it.
  class Piece
    GRIDS = { "ground" => :float, "bed" => :float, "width" => :float, "pipe" => :float, "upstream" => :float, "hold" => :float, "cover" => :uchar, "canal" => :uchar, "works" => :uchar }.freeze
    # Cells kept around the valley, and those that still belong to its storm: where its water leaves, it runs on a little.
    AROUND = 20
    RIM = 5
    # The storm hears the rain gauges by blocks of so many cells (storm.c): cut along them, it hears the same rain.
    BLOCK = 32
    # The number of the ground that drinks everything (classes.txt).
    DRY = 200
    # How far across the valley its water is measured (m), in a program that counts on a wide one.
    REACH = 150

    attr_reader :left, :top, :cols, :rows

    # `cells`: the valley's (255, else 0); `from`: the folder of the whole land; `to`: its own.
    def initialize(land, cells, from:, to:)
      @land = land
      @from = from
      @to = to
      left, top, width, height = cells.find_trim(threshold: 1, background: [ 0 ])
      @left, @top = [ left, top ].map { |at| [ at - AROUND, 0 ].max / BLOCK * BLOCK }
      @cols = [ left + width + AROUND, land.cols ].min - @left
      @rows = [ top + height + AROUND, land.rows ].min - @top
      @cells = cut(cells)
    end

    # `outlet`: the cell its water leaves by, km², and the way it goes there; `rain`: the text of rain.txt, else the whole
    # land's; `classes`: the grounds; `parameters`: what differs from the whole land's.
    def write(outlet, classes:, rain: nil, **parameters)
      FileUtils.mkdir_p(@to)
      write_grids
      write_links
      File.write(into("classes.txt"), "#{classes}#{DRY} 1000 1000000 0.1 0\n")
      File.write(into("rain.txt"), rain || moved_rain)
      File.write(into("sites.txt"), "#{here(outlet.first)} #{outlet.drop(1).join(" ")}\n")
      parameters = { **known, cols:, rows:, threads: 1, site_reach: REACH, **parameters }
      File.write(into("inflows.txt"), "0 1 #{parameters[:hours].to_i + 1}\n#{"0\n" * (parameters[:hours].to_i + 1)}")
      File.write(into("params.txt"), parameters.map { |name, value| "#{name} #{value}\n" }.join)
      @hours = parameters[:hours].to_i
      self
    end

    # Its highest flow where it leaves (m³/s, a mean of ten minutes).
    def run
      Engine.new(@to).run("storm")
      File.read(into("peaks.txt")).to_f
    end

    # The highest water of its cells, as storm.c writes a level; 0 elsewhere.
    def highest
      size = @cols * @rows * 2
      over = Vips::Image.new_from_memory(File.binread(into("deepest.raw")), @cols, @rows, 1, :float)
      first = (over > 0.0005).ifthenelse((over * 1000) + Check::ZERO, 0).cast(:ushort)
      levels = File.binread(into("levels.raw"))
      highest = (0...@hours).reduce(first) do |most, hour|
        level = Vips::Image.new_from_memory(levels.byteslice(hour * size, size), @cols, @rows, 1, :ushort)
        (level > most).ifthenelse(level, most)
      end
      (@cells > 0).ifthenelse(highest, 0).cast(:ushort).copy_memory
    end

    private
      def given(name) = File.join(@from, name)
      def into(name) = File.join(@to, name)
      def cut(image) = image.extract_area(@left, @top, @cols, @rows).copy_memory
      def known = File.readlines(given("params.txt")).to_h { |line| line.split.then { |name, value| [ name.to_sym, value ] } }

      # The number here of a cell of the whole land; -1 outside.
      def here(cell)
        column, row = (cell % @land.cols) - @left, (cell / @land.cols) - @top
        cell >= 0 && column.between?(0, @cols - 1) && row.between?(0, @rows - 1) ? (row * @cols) + column : -1
      end

      def write_grids
        side = (2 * RIM) + 1
        near = @cells.rank(side, side, (side * side) - 1) > 0
        GRIDS.each do |name, format|
          next unless File.exist?(given("#{name}.raw"))

          own = cut(Vips::Image.new_from_memory(File.binread(given("#{name}.raw")), @land.cols, @land.rows, 1, format))
          own = near.ifthenelse(own, name == "cover" ? DRY : 0).cast(format) if %w[cover hold].include?(name)
          File.binwrite(into("#{name}.raw"), own.write_to_memory)
        end
        below = cut(Vips::Image.new_from_memory(File.binread(given("below.raw")), @land.cols, @land.rows, 1, :int))
        File.binwrite(into("below.raw"), below.write_to_memory.unpack("l<*").map { |cell| here(cell) }.pack("l<*"))
      end

      # The bits of stream between two of its cells.
      def write_links
        bytes = File.binread(given("links.raw"))
        count = bytes.unpack1("l<")
        starts, ends = [ 0, 1 ].map { |k| bytes.byteslice(4 + (k * count * 4), count * 4).unpack("l<*").map { |cell| here(cell) } }
        lengths = bytes.byteslice(4 + (2 * count * 4), count * 4).unpack("e*")
        kept = starts.each_index.select { |k| starts[k] >= 0 && ends[k] >= 0 }
        File.binwrite(into("links.raw"), [ kept.size ].pack("l<") + starts.values_at(*kept).pack("l<*") + ends.values_at(*kept).pack("l<*") + lengths.values_at(*kept).pack("e*"))
      end

      # The gauges stand elsewhere, seen from its corner.
      def moved_rain
        count, *gauges = File.readlines(given("rain.txt"), chomp: true)
        [ count, *gauges.map { |line| line.split(" ", 3).then { |x, y, rain| "#{x.to_f - (@left * Land::CELL)} #{y.to_f - (@top * Land::CELL)} #{rain}" } } ].join("\n") << "\n"
      end
  end
end
