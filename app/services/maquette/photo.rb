module Maquette
  # The colours seen from the air, on the frame's own 1 m grid: raw RGB on
  # disk, read window by window. `urls`: ArcGIS image services, the first one
  # that covers a place wins (a flight does not always cover a whole region).
  class Photo
    PIXEL = 3
    BLOCK = 2048
    # Where a service has no photo, it answers white.
    BLANK = 250
    TIMEOUT = 60

    attr_reader :frame

    def initialize(urls, frame, path)
      @urls = Array(urls)
      @frame = frame
      @path = path
    end

    # Reads the blocks for which the caller says yes (its box is given).
    # Blocks no service gives stay black.
    def fetch(wanted: ->(_box) { true })
      File.open(@path, "wb") { |file| file.truncate(@frame.cols * @frame.rows * PIXEL) }
      @file = File.open(@path, "r+b")
      blocks = (0...@frame.rows).step(BLOCK).to_a.product((0...@frame.cols).step(BLOCK).to_a)
      blocks.select! { |row, col| wanted.call(box(col, row)) }
      queue = Queue.new
      blocks.each { |block| queue << block }
      queue.close
      Array.new(3) do
        Thread.new do
          while (row, col = queue.pop)
            write(block(col, row), col, row)
            # A block is 12 MB that Ruby does not see (Vips holds it): without
            # this, dozens wait to be let go of.
            GC.start(full_mark: false)
          end
        end
      end.each(&:join)
      self
    end

    def close = @file&.close

    # The bytes of `width` pixels of a row; empty outside the grid.
    def read(col, row, width)
      return "".b if row.negative? || row >= @frame.rows || col.negative? || col + width > @frame.cols
      @file.pread(width * PIXEL, ((row * @frame.cols) + col) * PIXEL)
    end

    # The middle colour of some cells ([col, row]), nil when none is known.
    def colour(cells)
      seen = cells.filter_map do |col, row|
        rgb = read(col, row, 1).bytes
        rgb if rgb.size == PIXEL && rgb.sum.positive?
      end
      return if seen.empty?

      Array.new(PIXEL) { |k| seen.map { |rgb| rgb[k] }.sort[seen.size / 2] }
    end

    private
      def box(col, row)
        width = [ BLOCK, @frame.cols - col ].min
        height = [ BLOCK, @frame.rows - row ].min
        [ @frame.west + col, @frame.north - row - height, @frame.west + col + width, @frame.north - row ]
      end

      def block(col, row)
        @urls.each do |url|
          image = export(url, box(col, row))
          next unless image

          blank = (image > BLANK).bandand.avg / 255.0
          return image if blank < 0.2
        end
        nil
      end

      def export(url, box, attempts: 3)
        width = (box[2] - box[0]).round
        height = (box[3] - box[1]).round
        bytes = Providers::GeoHttp.get("#{url}/export", params: {
          f: "image", format: "jpg", bbox: box.join(","), bboxSR: @frame.srid, imageSR: @frame.srid, size: "#{width},#{height}"
        }, timeout: TIMEOUT, breaker: false).body
        image = Vips::Image.new_from_buffer(bytes, "")
        image.width == width && image.height == height ? image.extract_band(0, n: 3).copy_memory : nil
      rescue Providers::GeoHttp::Unavailable, Vips::Error => e
        attempts -= 1
        retry if attempts.positive?
        Rails.logger.info("[maquette] photo #{box.join(",")}: #{e.message.to_s.first(150)}")
        nil
      end

      def write(image, col, row)
        return unless image

        bytes = image.write_to_memory
        stride = image.width * PIXEL
        image.height.times { |k| @file.pwrite(bytes.byteslice(k * stride, stride), (((row + k) * @frame.cols) + col) * PIXEL) }
      end
  end
end
