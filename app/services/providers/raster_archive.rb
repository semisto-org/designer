require "zlib"

# A window of a very large raster published as one zipped GeoTIFF: the Walloon
# LiDAR grids at 1 m, about 10 GB per province.
#
#   archive = Providers::RasterArchive.new(url)
#   archive.each_band([ west, south, east, north ]) { |band, col, row| … }
#
# The server gives neither a size nor byte ranges, so the archive is read as
# it arrives and nothing of it is kept: its rows come from north to south, a
# few at a time, and each band that crosses the box is decoded, cut to the
# box and handed over. The download stops at the box's southern edge. Memory
# stays flat, and nothing is written to disk, whatever the size.
module Providers
  class RasterArchive
    class Error < StandardError; end

    OPEN_TIMEOUT = 20
    # Between two pieces of the stream, not for the whole of it.
    READ_TIMEOUT = 120
    ATTEMPTS = 3
    # The header of a province (its directory and the tables of its rows)
    # takes some 700 KB at 0.5 m.
    HEADER_LIMIT = 32 * 1024 * 1024
    RETRIABLE = [ Faraday::TimeoutError, Faraday::ConnectionFailed, Faraday::SSLError, Faraday::ServerError, Zlib::Error ].freeze

    def initialize(url, connection: nil, sleeper: ->(seconds) { sleep(seconds) })
      GeoHttp.ensure_allowed!(url)
      @url = url
      @connection = connection
      @sleeper = sleeper
    end

    # `box` in the raster's own coordinates. The block gets each band of rows
    # (a Vips image, one band of 32-bit floats) with the column and row of its
    # corner, counted from the box's north-west corner. After a cut the bands
    # start again from the first. `progress` hears the share of the bytes read
    # (0 to 1). Raises when the box misses the raster.
    def each_band(box, progress: nil, &block)
      attempt = 0
      begin
        attempt += 1
        stream(Window.new(box, progress, block))
      rescue *RETRIABLE => e
        raise Error, "#{e.class}: #{e.message.to_s.first(200)}" if attempt >= ATTEMPTS

        Rails.logger.info("[raster archive] attempt #{attempt} cut: #{e.class}")
        @sleeper.call(30 * attempt)
        retry
      end
    end

    private
      # Stops the download once the window is complete.
      Complete = Class.new(StandardError)
      private_constant :Complete

      def stream(window)
        entry = ZipEntry.new(".tif")
        connection.get(@url) do |request|
          request.options.on_data = proc do |chunk, _total, env|
            next if env && env.status.to_i >= 300

            entry.feed(chunk) { |bytes| window.write(bytes) }
            raise Complete if window.complete?
          end
        end
        raise Faraday::ConnectionFailed, "the archive ended before the box"
      rescue Complete
        nil
      end

      def connection
        @connection ||= Faraday.new do |f|
          f.options.open_timeout = OPEN_TIMEOUT
          f.options.read_timeout = READ_TIMEOUT
          f.headers["User-Agent"] = GeoHttp::USER_AGENT
          f.response :raise_error
        end
      end

      # The first entry of a zip with the given extension, inflated as the
      # archive goes by (the zip's own directory sits at its end).
      class ZipEntry
        SIGNATURE = "PK\x03\x04".b.freeze
        FIXED = 30

        def initialize(extension)
          @extension = extension
          @buffer = "".b
          @skip = 0
        end

        def feed(chunk, &block)
          return inflate(chunk, &block) if @inflater

          @buffer << chunk
          until @inflater
            return unless next_entry
          end
          rest, @buffer = @buffer, "".b
          inflate(rest, &block)
        end

        private
          # Moves past one entry, or onto the one that is wanted. False when
          # more bytes are needed.
          def next_entry
            if @skip.positive?
              dropped = [ @skip, @buffer.bytesize ].min
              @buffer = @buffer.byteslice(dropped..)
              @skip -= dropped
              return false if @skip.positive?
            end
            return false if @buffer.bytesize < FIXED
            raise Error, "not the archive expected" unless @buffer.start_with?(SIGNATURE)

            flags, method = @buffer.byteslice(6, 4).unpack("vv")
            size = @buffer.byteslice(18, 4).unpack1("V")
            name_size, extra_size = @buffer.byteslice(26, 4).unpack("vv")
            data = FIXED + name_size + extra_size
            return false if @buffer.bytesize < data

            name = @buffer.byteslice(FIXED, name_size)
            @buffer = @buffer.byteslice(data..)
            if name.downcase.end_with?(@extension)
              raise Error, "compression #{method} not read" unless [ 0, 8 ].include?(method)

              @inflater = method == 8 ? Zlib::Inflate.new(-Zlib::MAX_WBITS) : :stored
            else
              # An entry whose size only comes after it cannot be skipped.
              raise Error, "entry of unknown size" if flags.anybits?(8) || size == 0xFFFFFFFF

              @skip = size
            end
            true
          end

          def inflate(chunk, &block)
            @inflater == :stored ? block.call(chunk) : @inflater.inflate(chunk, &block)
          end
      end

      # The strips of the TIFF that cross the box, decoded as they complete.
      class Window
        def initialize(box, progress, block)
          @box = box
          @progress = progress
          @block = block
          @position = 0
          @buffer = "".b
          @told = 0
        end

        def complete? = !@strips.nil? && @strips.empty?

        def write(bytes)
          @buffer << bytes
          @position += bytes.bytesize
          open_directory unless @strips
          return unless @strips

          drop_until(@strips.first.offset) if @strips.any?
          hand_over while @strips.any? && @position >= @strips.first.offset + @strips.first.size
          tell
        end

        private
          def open_directory
            @directory = TiffDirectory.read(@buffer)
            raise Error, "no TIFF header in the first bytes" if @directory.nil? && @buffer.bytesize > HEADER_LIMIT
            return unless @directory

            @strips = @directory.strips_across(@box)
            raise Error, "the box is outside the raster" if @strips.empty?
            # Strips written out of order could not be read in one pass.
            raise Error, "strips out of order" unless @strips.each_cons(2).all? { |a, b| a.offset + a.size <= b.offset }

            @end = @strips.last.offset + @strips.last.size
          end

          # Forgets what comes before an offset of the file.
          def drop_until(offset)
            start = @position - @buffer.bytesize
            return if offset <= start

            @buffer = offset >= @position ? "".b : @buffer.byteslice((offset - start)..)
          end

          def hand_over
            strip = @strips.shift
            start = @position - @buffer.bytesize
            image = @directory.decode(strip, @buffer.byteslice(strip.offset - start, strip.size))
            left, width, top, height, col, row = @directory.place(strip, @box)
            @block.call(image.crop(left, top, width, height), col, row) if width.positive? && height.positive?
            drop_until(@strips.first.offset) if @strips.any?
          end

          def tell
            share = (@position.fdiv(@end) * 100).floor.clamp(0, 100)
            return if share == @told || @progress.nil?

            @told = share
            @progress.call(share / 100.0)
          end
      end

      # The first directory of a little-endian BigTIFF of 32-bit floats in
      # strips: where each strip is, and which ones cross a box.
      class TiffDirectory
        Strip = Data.define(:offset, :size, :first_row, :rows)

        SIZES = { 1 => 1, 2 => 1, 3 => 2, 4 => 4, 12 => 8, 16 => 8 }.freeze
        FORMATS = { 1 => "C*", 2 => "C*", 3 => "v*", 4 => "V*", 12 => "E*", 16 => "Q<*" }.freeze
        WIDTH = 256
        HEIGHT = 257
        BITS = 258
        COMPRESSION = 259
        STRIP_OFFSETS = 273
        SAMPLES = 277
        ROWS_PER_STRIP = 278
        STRIP_SIZES = 279
        PREDICTOR = 317
        SAMPLE_FORMAT = 339
        PIXEL_SCALE = 33_550
        TIE_POINT = 33_922

        # Nil until enough bytes have come.
        def self.read(bytes)
          return if bytes.bytesize < 16
          raise Error, "not a BigTIFF" unless bytes.start_with?("II+\x00".b)

          at = bytes.byteslice(8, 8).unpack1("Q<")
          return if bytes.bytesize < at + 8

          count = bytes.byteslice(at, 8).unpack1("Q<")
          return if bytes.bytesize < at + 8 + (20 * count)

          tags = {}
          count.times do |k|
            entry = bytes.byteslice(at + 8 + (20 * k), 20)
            tag, type, length = entry.unpack("vvQ<")
            # A kind of value nobody asks for here is left alone.
            next unless SIZES.key?(type)

            weight = SIZES[type] * length
            offset = weight <= 8 ? 0 : entry.byteslice(12, 8).unpack1("Q<")
            return if bytes.bytesize < offset + weight

            tags[tag] = (weight <= 8 ? entry.byteslice(12, weight) : bytes.byteslice(offset, weight)).unpack(FORMATS[type])
          end
          new(tags)
        end

        def initialize(tags)
          @tags = tags
          raise Error, "not one band of 32-bit floats in strips" unless tags[BITS] == [ 32 ] && tags[SAMPLE_FORMAT] == [ 3 ] && tags.key?(STRIP_OFFSETS)

          @step = tags.fetch(PIXEL_SCALE)[0]
          @west, @north = tags.fetch(TIE_POINT).values_at(3, 4)
          @width = tags.fetch(WIDTH).first
          @height = tags.fetch(HEIGHT).first
        end

        def strips_across(box)
          per_strip = @tags.fetch(ROWS_PER_STRIP).first
          rows = rows_of(box)
          return [] if rows.end <= rows.begin || columns_of(box).then { |cols| cols.end <= cols.begin }

          (rows.begin / per_strip..(rows.end - 1) / per_strip).map do |k|
            first = k * per_strip
            Strip.new(offset: @tags[STRIP_OFFSETS][k], size: @tags[STRIP_SIZES][k], first_row: first, rows: [ per_strip, @height - first ].min)
          end
        end

        # What of a strip is in the box (left, width, top, height) and where
        # it goes there (column, row).
        def place(strip, box)
          cols = columns_of(box)
          rows = rows_of(box)
          top = [ rows.begin - strip.first_row, 0 ].max
          bottom = [ rows.end - strip.first_row, strip.rows ].min
          [ cols.begin, cols.end - cols.begin, top, bottom - top, cols.begin - column(box[0]), strip.first_row + top - row(box[3]) ]
        end

        # libtiff knows every compression a TIFF may use: the strip is handed
        # to it as a small TIFF of its own.
        def decode(strip, bytes)
          entries = [
            [ WIDTH, 4, @width ], [ HEIGHT, 4, strip.rows ], [ BITS, 3, 32 ], [ COMPRESSION, 3, @tags.fetch(COMPRESSION).first ],
            [ 262, 3, 1 ], [ STRIP_OFFSETS, 4, 8 ], [ SAMPLES, 3, 1 ], [ ROWS_PER_STRIP, 4, strip.rows ], [ STRIP_SIZES, 4, bytes.bytesize ],
            [ PREDICTOR, 3, @tags.fetch(PREDICTOR, [ 1 ]).first ], [ SAMPLE_FORMAT, 3, 3 ]
          ]
          padding = "\0" * (bytes.bytesize % 2)
          tiff = [ "II", 42, 8 + bytes.bytesize + padding.bytesize ].pack("a2vV") + bytes + padding + [ entries.size ].pack("v")
          entries.each { |tag, type, value| tiff << [ tag, type, 1, value ].pack("vvVV") }
          Vips::Image.new_from_buffer(tiff << [ 0 ].pack("V"), "")
        rescue Vips::Error => e
          raise Error, "strip not read: #{e.message.to_s.first(200)}"
        end

        private
          def column(x) = ((x - @west) / @step).round
          def row(y) = ((@north - y) / @step).round
          def columns_of(box) = column(box[0]).clamp(0, @width)...column(box[2]).clamp(0, @width)
          def rows_of(box) = row(box[3]).clamp(0, @height)...row(box[1]).clamp(0, @height)
      end
  end
end
