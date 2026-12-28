module Maquette
  # Heights on a grid of 1 m cells, kept on disk as raw 16-bit numbers of 2 cm
  # (0 = nothing measured): a commune is 200 million of them, read window by
  # window. The survey itself is good to about 12 cm.
  class HeightGrid
    UNIT = 0.02
    CELL_BYTES = 2

    attr_reader :path, :frame

    # An empty grid on disk, filled band by band.
    def self.create(path, frame)
      File.open(path, "wb") { |file| file.truncate(frame.cols * frame.rows * CELL_BYTES) }
      new(path, frame)
    end

    def initialize(path, frame)
      @path = path
      @frame = frame
      @file = File.open(path, "r+b")
    end

    def close = @file.close

    # A band of heights in metres (Vips, one channel) with its corner's place.
    def write(band, col, row)
      cells = (band > 0.01).ifthenelse((band / UNIT).rint, 0).cast(:ushort)
      cells = cells.embed(col, 0, @frame.cols, band.height) unless col.zero? && band.width == @frame.cols
      @file.pwrite(cells.write_to_memory, row * @frame.cols * CELL_BYTES)
    end

    # `width` heights of one row from a column, nil outside the grid and
    # where the survey has nothing.
    def read(col, row, width)
      return Array.new(width) if row.negative? || row >= @frame.rows

      first = [ col, 0 ].max
      last = [ col + width, @frame.cols ].min
      return Array.new(width) if first >= last

      values = @file.pread((last - first) * CELL_BYTES, ((row * @frame.cols) + first) * CELL_BYTES).unpack("v*")
      values.map! { |value| value.zero? ? nil : value * UNIT }
      return values if values.size == width

      Array.new(first - col) + values + Array.new(col + width - last)
    end

    # A window as an image (Vips, in the grid's own units, 0 outside it).
    def window(col, row, width, height)
      left = [ col, 0 ].max
      cells = [ col + width, @frame.cols ].min - left
      out = "\0".b * (width * height * CELL_BYTES)
      height.times do |k|
        next unless cells.positive? && (row + k).between?(0, @frame.rows - 1)

        bytes = @file.pread(cells * CELL_BYTES, (((row + k) * @frame.cols) + left) * CELL_BYTES)
        out[((k * width) + left - col) * CELL_BYTES, bytes.bytesize] = bytes
      end
      Vips::Image.new_from_memory(out, width, height, 1, :ushort)
    end

    # The land's middle height, from one row in fifty.
    def level
      heights = (0...@frame.rows).step(50).flat_map { |row| read(0, row, @frame.cols).each_slice(50).filter_map(&:first) }.sort
      heights[heights.size / 2]&.round || 0
    end

    # The share of cells with a height, from one row in fifty.
    def known_share
      rows = (0...@frame.rows).step(50)
      rows.sum { |row| read(0, row, @frame.cols).count(&:itself) }.fdiv(rows.size * @frame.cols)
    end
  end
end
