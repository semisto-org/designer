module Maquette
  # The land of the commune as the map's own relief tiles: Terrarium pictures
  # of 512 px, 1.5 m a pixel at the closest zoom, against 30 m for the coarse
  # relief laid around.
  #
  # Heights are kept to 1/16 m; the four bits that frees say how much this
  # relief counts at each pixel (15 in the commune, fading to 0 around it), so
  # the page can blend it into the coarse one without a step. A commune on the
  # edge of the survey (a province's border) has nothing measured to fade over:
  # the land is carried on from its edge there (`extend`), under the fade only.
  class GroundTiles
    SIZE = 512
    ZOOMS = (10..15)
    # How far around the commune the fine land goes, and fades (metres).
    MARGIN = 450
    FADE = 300

    def initialize(grid, boundary, directory)
      @grid = grid
      @boundary = boundary
      @directory = directory
    end

    # Yields z, x, y and the picture's bytes, for each tile with fine land.
    def each
      return enum_for(:each) unless block_given?

      box, cols, rows = tile_box
      heights = extend(Vips::Image.new_from_file(warp(box, cols, rows)).extract_band(0))
      weight = weight_image(box, cols, rows)
      z = ZOOMS.max
      left = (cols_origin(box[0], z) / SIZE).round
      top = (rows_origin(box[3], z) / SIZE).round
      while z >= ZOOMS.min
        terrarium = encode(heights, weight)
        (0...(terrarium.height / SIZE)).each do |j|
          strip = terrarium.crop(0, j * SIZE, terrarium.width, SIZE).copy_memory
          (0...(terrarium.width / SIZE)).each do |i|
            tile = strip.crop(i * SIZE, 0, SIZE, SIZE)
            # The weight is 0 all over: nothing of the commune here.
            next if (tile.extract_band(3)).max.zero?

            yield z, left + i, top + j, tile.extract_band(0, n: 3).pngsave_buffer(compression: 9, filter: :all, strip: true)
          end
        end
        z -= 1
        break if z < ZOOMS.min
        heights, weight, left, top = halve(heights, weight, left, top)
      end
    end

    private
      # Pixels of the world picture at a zoom.
      def pixels(z) = SIZE * (2**z)
      def cols_origin(x, z) = ((x / Frame::WORLD) + 0.5) * pixels(z)
      def rows_origin(y, z) = (0.5 - (y / Frame::WORLD)) * pixels(z)

      # The box of whole tiles at the closest zoom, and its size in pixels.
      def tile_box
        west, south, east, north = @grid.frame.mercator_box
        span = Frame::WORLD / (2**ZOOMS.max)
        half = Frame::WORLD / 2
        x0 = ((west + half) / span).floor
        x1 = ((east + half) / span).ceil
        y0 = ((half - north) / span).floor
        y1 = ((half - south) / span).ceil
        [ [ (x0 * span) - half, half - (y1 * span), (x1 * span) - half, half - (y0 * span) ], (x1 - x0) * SIZE, (y1 - y0) * SIZE ]
      end

      def warp(box, cols, rows)
        header = Gdal.describe(@grid, File.join(@directory, "ground.vrt"))
        out = File.join(@directory, "ground.tif")
        Gdal.run("gdalwarp", "-q", "-overwrite", "-t_srs", "EPSG:3857", "-te", *box, "-ts", cols, rows, "-r", "cubic",
            "-srcnodata", "0", "-dstnodata", "None", "-wo", "INIT_DEST=0", "-wm", "256", "-co", "TILED=YES", "-co", "COMPRESS=LZW", "-co", "PROFILE=BASELINE", header, out)
        out
      end

      # Heights where the survey has none, drawn smoothly from the nearest it
      # has: each coarser picture fills what the finer one lacks.
      EXTENDED = 4
      def extend(heights)
        levels = [ thin(heights, EXTENDED) ]
        levels << thin(levels.last, 2) while levels.last.min.zero? && [ levels.last.width, levels.last.height ].max > 1
        filled = levels.reverse.reduce { |coarse, fine| (fine > 0).ifthenelse(fine, over(coarse, fine)).copy_memory }
        (heights > 0).ifthenelse(heights, over(filled, heights))
      end

      # The mean of what is known in each square of cells, 0 where nothing is.
      def thin(heights, by)
        width, height = [ heights.width, heights.height ].map { |side| side.fdiv(by).ceil * by }
        pad = ->(image) { image.embed(0, 0, width, height).shrink(by, by) }
        share = pad.call((heights > 0) / 255.0)
        (share > 0).ifthenelse(pad.call(heights.cast(:float)) / (share > 0).ifthenelse(share, 1), 0).copy_memory
      end

      def over(coarse, fine)
        by = (fine.width.fdiv(coarse.width)).ceil
        coarse.resize(by, kernel: :linear).crop(0, 0, fine.width, fine.height)
      end

      # How much the fine land counts: 1 in the commune, fading around it.
      def weight_image(box, cols, rows)
        scale = 8
        outline = File.join(@directory, "outline.geojson")
        File.write(outline, @boundary.to_json)
        out = File.join(@directory, "outline.tif")
        Gdal.run("gdal_rasterize", "-q", "-burn", "255", "-ot", "Byte", "-co", "PROFILE=BASELINE", "-te", *box, "-ts", cols / scale, rows / scale, outline, out)
        pixel = (box[2] - box[0]) / (cols / scale) * Math.cos(latitude(box))
        # Grown by the fade, then softened over it.
        near = Vips::Image.new_from_file(out).copy_memory.gaussblur(FADE / 2 / pixel) > 6
        soft = near.gaussblur(FADE / 4 / pixel)
        soft.resize(scale, kernel: :linear).crop(0, 0, cols, rows)
      end

      def latitude(box) = Math.atan(Math.sinh((box[1] + box[3]) / 2 * 2 * Math::PI / Frame::WORLD))

      # R, G, B as Terrarium wants them, and the weight alone.
      def encode(heights, weight)
        sixteenths = (heights * HeightGrid::UNIT * 16).rint
        share = (heights > 0).ifthenelse((weight / 17.0).rint, 0)
        red = (sixteenths / 4096).floor + 128
        rest = sixteenths - ((red - 128) * 4096)
        green = (rest / 16).floor
        blue = ((rest - (green * 16)) * 16) + share
        # Without land the picture is even, and weighs nothing.
        (share > 0).ifthenelse(red.bandjoin([ green, blue, share ]), [ 128, 0, 0, 0 ]).cast(:uchar).copy(interpretation: :srgb)
      end

      # The next zoom out, whose tiles start at even numbers.
      def halve(heights, weight, left, top)
        pad_x = left % 2 * SIZE
        pad_y = top % 2 * SIZE
        width = ((heights.width + pad_x) / (2.0 * SIZE)).ceil * 2 * SIZE
        height = ((heights.height + pad_y) / (2.0 * SIZE)).ceil * 2 * SIZE
        half = ->(image) { image.embed(pad_x, pad_y, width, height).shrink(2, 2).copy_memory }
        [ half.call(heights), half.call(weight), left / 2, top / 2 ]
      end
  end
end
