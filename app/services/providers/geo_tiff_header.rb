module Providers
  # The first image file directory of a tiled GeoTIFF (classic or BigTIFF),
  # read without GDAL: size, internal tiles and where they sit in the file,
  # compression, predictor, sample format and the georeferencing (pixel
  # scale and tie point). Values stored outside the first bytes (the tile
  # offsets of a large file) are fetched on demand through `fetch`.
  #
  #   GeoTiffHeader.parse(first_64k, fetch: ->(first, last) { bytes })
  #   # => { width:, height:, tile_width:, tile_height:, offsets:, byte_counts:,
  #   #      compression:, predictor:, bits:, sample_format:, origin: [x, y], scale: [sx, sy] }
  #
  # `overviews` gives the smaller copies of the image a Cloud Optimized
  # GeoTIFF carries (each half the size of the one before), in the same
  # shape but without the georeferencing.
  #
  # Only what a range reader of single-band rasters needs. The Copernicus DEM
  # reader keeps its own (float, classic TIFF only) parser.
  module GeoTiffHeader
    class Error < StandardError; end

    TAGS = { 254 => :subfile, 256 => :width, 257 => :height, 258 => :bits, 259 => :compression, 317 => :predictor,
             322 => :tile_width, 323 => :tile_height, 324 => :tile_offsets, 325 => :tile_byte_counts,
             339 => :sample_format, 33550 => :pixel_scale, 33922 => :tiepoint }.freeze
    TYPE_SIZES = { 1 => 1, 2 => 1, 3 => 2, 4 => 4, 5 => 8, 7 => 1, 11 => 4, 12 => 8, 16 => 8, 17 => 8 }.freeze
    # Above this, a directory is not one we know how to read.
    MAX_VALUES = 4_000_000

    module_function

    # A mask is a directory of its own, never an image to read.
    REDUCED_IMAGE = 1
    # A 32768 px image halves nine times before a single pixel is left of a tile.
    MAX_DIRECTORIES = 32

    def parse(bytes, fetch: nil)
      tags, = directory(bytes, first_directory(bytes), fetch)
      image = image_of(tags)
      raise Error, "not georeferenced" unless tags[:pixel_scale] && tags[:tiepoint]

      image.merge(origin: [ tags[:tiepoint][3], tags[:tiepoint][4] ], scale: [ tags[:pixel_scale][0], tags[:pixel_scale][1] ])
    rescue NoMethodError, TypeError, ArgumentError => e
      raise Error, "unreadable header: #{e.message}"
    end

    def overviews(bytes, fetch: nil)
      found = []
      _, offset = directory(bytes, first_directory(bytes), fetch)
      MAX_DIRECTORIES.times do
        break if offset.zero?

        tags, offset = directory(bytes, offset, fetch)
        found << image_of(tags) if tags[:subfile]&.first == REDUCED_IMAGE
      end
      found
    rescue NoMethodError, TypeError, ArgumentError => e
      raise Error, "unreadable header: #{e.message}"
    end

    # How this file writes its numbers.
    def layout(bytes)
      order = bytes.byteslice(0, 2)
      raise Error, "not a TIFF" unless order == "II" || order == "MM"

      little = order == "II"
      short, long, quad = little ? %w[v V Q<] : %w[n N Q>]
      version = bytes.byteslice(2, 2).unpack1(short)
      big = version == 43
      raise Error, "not a TIFF" unless big || version == 42

      { short:, long:, quad:, double: little ? "E" : "G", big: }
    end

    def first_directory(bytes)
      format = layout(bytes)
      format[:big] ? bytes.byteslice(8, 8).unpack1(format[:quad]) : bytes.byteslice(4, 4).unpack1(format[:long])
    end

    # The known tags of the directory at `ifd`, and where the next one is (0: none).
    def directory(bytes, ifd, fetch)
      layout(bytes) => { short:, long:, quad:, double:, big: }
      entry_size, count_size, next_size = big ? [ 20, 8, 8 ] : [ 12, 2, 4 ]
      count = slice(bytes, ifd, count_size, fetch).unpack1(big ? quad : short)
      body = slice(bytes, ifd + count_size, count * entry_size + next_size, fetch)
      formats = { 3 => short, 4 => long, 16 => quad, 12 => double }

      tags = {}
      count.times do |n|
        entry = body.byteslice(n * entry_size, entry_size)
        tag, type = entry.unpack("#{short}#{short}")
        name = TAGS[tag] or next
        format = formats[type] or next
        values = big ? entry.byteslice(4, 8).unpack1(quad) : entry.byteslice(4, 4).unpack1(long)
        raise Error, "directory too large" if values > MAX_VALUES

        size = TYPE_SIZES.fetch(type) * values
        inline = big ? 8 : 4
        data = if size <= inline
          entry.byteslice(big ? 12 : 8, size)
        else
          offset = big ? entry.byteslice(12, 8).unpack1(quad) : entry.byteslice(8, 4).unpack1(long)
          slice(bytes, offset, size, fetch)
        end
        tags[name] = data.unpack("#{format}#{values}")
      end
      [ tags, body.byteslice(count * entry_size, next_size).unpack1(big ? quad : long) ]
    end

    def image_of(tags)
      raise Error, "not a tiled TIFF" unless tags[:tile_width] && tags[:tile_offsets] && tags[:tile_byte_counts]
      raise Error, "unsupported compression" unless [ 1, 8, 32946 ].include?(tags[:compression]&.first || 1)
      raise Error, "unsupported predictor" unless [ 1, 2 ].include?(tags[:predictor]&.first || 1)

      {
        width: tags[:width].first, height: tags[:height].first,
        tile_width: tags[:tile_width].first, tile_height: tags[:tile_height].first,
        offsets: tags[:tile_offsets], byte_counts: tags[:tile_byte_counts],
        compression: tags[:compression]&.first || 1, predictor: tags[:predictor]&.first || 1,
        bits: tags[:bits]&.first || 8, sample_format: tags[:sample_format]&.first || 1
      }
    end

    # length bytes at offset: from what was read, else fetched.
    def slice(bytes, offset, length, fetch)
      return bytes.byteslice(offset, length) if offset + length <= bytes.bytesize
      raise Error, "header too large" unless fetch

      data = fetch.call(offset, offset + length - 1)
      raise Error, "header truncated" if data.nil? || data.bytesize < length

      data.byteslice(0, length)
    end
  end
end
