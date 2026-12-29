module FieldDay
  # The sketch of the notebook page, in metres east and north of stake 1: the
  # work and its stakes, the two fixed points, what already stands around
  # (to find one's bearings), and the lay of the ground in contour lines.
  # Pipes and cables are never on it: this page leaves the app.
  class Sketch
    MARGIN = 0.12
    LEAST_MARGIN_M = 4
    KINDS = {
      "existing" => %w[building existing_tree existing_hedge wall path_existing boundary_stone],
      "water" => %w[swale ditch pond basin wetland], "access" => %w[path track steps gate],
      "structures" => [ *MapFeature::BUILDING_KINDS, "terrace", "hedge", "windbreak", "raised_bed" ]
    }.freeze
    MOST_THINGS = 80
    # The ground is read on so many columns: enough for soft lines, light on the server.
    COLUMNS = 44
    STEPS_M = [ 0.1, 0.25, 0.5, 1, 2, 5, 10 ].freeze
    MOST_LINES = 14

    def initialize(map, staking)
      @map = map
      @staking = staking
    end

    def as_json(*)
      a, b = @staking.fixed
      {
        box: box.map { _1.round(1) }, line: line.map { place(_1) }, closed: !@staking.parts? && %w[corners outline].include?(@staking.shape),
        stakes: stakes.map { place(_1) }, a: a && place(a.position), b: b && place(b.position),
        things:, contours: contours[:lines], contourStep: contours[:step], downhill: downhill
      }.compact
    end

    private
      def heights = @staking.heights

      def stakes = @stakes ||= @staking.stakes.map(&:position)

      # Of a long line, the stretch of this page only: its stakes could not be told apart otherwise.
      def line
        @line ||= if @staking.shape == "points" then stakes
        elsif @staking.parts? && @staking.shape == "line" then outline.between(*@staking.stakes.values_at(0, -1).map(&:along))
        elsif @staking.parts? then stakes
        else outline.path
        end
      end

      def outline = @outline ||= Outline.of(@staking.feature)

      def place(position) = Geodesy.offset(stakes.first, position).map { _1.round(2) }

      # What the page shows: the work and its two fixed points, a little air around.
      def box
        @box ||= begin
          spots = [ *line, *@staking.fixed.compact.map(&:position) ].map { place(_1) }
          x, y = spots.map(&:first).minmax, spots.map(&:last).minmax
          pad = [ [ x[1] - x[0], y[1] - y[0] ].max * MARGIN, LEAST_MARGIN_M ].max
          [ x[0] - pad, y[0] - pad, x[1] + pad, y[1] + pad ]
        end
      end

      def around
        west, south = Geodesy.travel(stakes.first, box[0], box[1])
        east, north = Geodesy.travel(stakes.first, box[2], box[3])
        scope = @map.features.active.on_the_ground.where("map_features.geometry && ST_MakeEnvelope(?, ?, ?, ?, 4326)", west, south, east, north)
        own = @staking.features.map(&:id)
        KINDS.map { |layer, kinds| scope.where(layer:, kind: kinds) }.reduce(:or).where.not(id: own).order(:id).limit(MOST_THINGS)
      end

      def things
        around.filter_map do |feature|
          outline = Outline.of(feature)
          points = outline ? outline.path : (feature.geometry.geometry_type.type_name == "Point" ? [ [ feature.geometry.x, feature.geometry.y ] ] : next)
          {
            id: feature.id, kind: feature.kind, layer: feature.layer, name: feature.name.presence,
            shape: outline.nil? ? "dot" : (outline.closed ? "area" : "line"), points: points.map { place(_1) },
            radius: (feature.properties["crown_diameter_m"].to_f / 2 if outline.nil? && feature.properties["crown_diameter_m"].to_f.positive?)
          }.compact
        end
      end

      # ---- The lay of the ground --------------------------------------------------

      def ground
        @ground ||= begin
          return {} unless heights
          step = [ box[2] - box[0], box[3] - box[1] ].max / COLUMNS
          cols, rows = [ box[2] - box[0], box[3] - box[1] ].map { (_1 / step).ceil + 1 }
          z = (0...rows).map { |r| (0...cols).map { |c| heights.between(*Geodesy.travel(stakes.first, box[0] + c * step, box[1] + r * step)) } }
          { step:, cols:, rows:, z: }
        end
      end

      def contours
        @contours ||= begin
          known = ground[:z].to_a.flatten.compact
          span = known.empty? ? 0 : known.max - known.min
          step = STEPS_M.find { span / _1 <= MOST_LINES }
          levels = step && span > step / 2 ? ((known.min / step).ceil..(known.max / step).floor).map { _1 * step } : []
          { step: (step if levels.any?), lines: levels.flat_map { |z| lines_at(z).map { |points| { z: z.round(2), points: } } } }
        end
      end

      # Marching squares: each crossing of an edge of the grid is met by one
      # line only, so the pieces of a square join up edge to edge.
      def lines_at(level)
        joins = Hash.new { |h, k| h[k] = [] }
        (0...(ground[:rows] - 1)).each do |r|
          (0...(ground[:cols] - 1)).each do |c|
            edges = [ [ [ c, r ], [ c + 1, r ] ], [ [ c + 1, r ], [ c + 1, r + 1 ] ], [ [ c, r + 1 ], [ c + 1, r + 1 ] ], [ [ c, r ], [ c, r + 1 ] ] ]
            crossed = edges.select { |a, b| crosses?(a, b, level) }
            crossed.each_slice(2) { |a, b| joins[a] << b && joins[b] << a if b }
          end
        end
        chains(joins).map { |chain| chain.map { |a, b| crossing(a, b, level) } }.select { _1.size > 2 }
      end

      def height((c, r)) = ground[:z][r][c]

      def crosses?(a, b, level)
        from, to = height(a), height(b)
        from && to && (from < level) != (to < level)
      end

      def crossing(a, b, level)
        share = (level - height(a)) / (height(b) - height(a))
        [ (box[0] + (a[0] + (b[0] - a[0]) * share) * ground[:step]).round(2), (box[1] + (a[1] + (b[1] - a[1]) * share) * ground[:step]).round(2) ]
      end

      def chains(joins)
        left = joins.keys.to_set
        ends, loops = joins.keys.partition { joins[_1].size == 1 }
        (ends + loops).filter_map do |start|
          next unless left.delete?(start)
          chain = [ start ]
          while (following = joins[chain.last].find { left.include?(_1) })
            left.delete(following)
            chain << following
          end
          chain << start if joins[chain.last].include?(start) && chain.size > 2
          chain
        end
      end

      # Which way the ground falls at the middle of the work: { bearing:, pct: }.
      def downhill
        return nil if ground.empty?
        middle = @staking.shape == "points" || @staking.parts? ? stakes[stakes.size / 2] : outline.at(outline.length / 2)
        east, west, north, south = [ [ 3, 0 ], [ -3, 0 ], [ 0, 3 ], [ 0, -3 ] ].map { |dx, dy| heights.between(*Geodesy.travel(middle, dx, dy)) }
        return nil unless east && west && north && south
        dx, dy = (east - west) / 6, (north - south) / 6
        { bearing: (Math.atan2(-dx, -dy) / Geodesy::RAD).round % 360, pct: (Math.hypot(dx, dy) * 100).round(1) }
      end
  end
end
