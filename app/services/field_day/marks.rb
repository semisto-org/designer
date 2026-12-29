module FieldDay
  # Where the stakes of a work go, in the order one meets them: along a line
  # at an even step, with one at each sharp corner; around a pond from where
  # its rim is lowest; at the corners of a shelter; one per plant of a row.
  class Marks
    Stake = Struct.new(:position, :along, :role, :feature_id, :label, keyword_init: true)

    def initialize(features, shape:, outline:, spacing:, heights:)
      @features = features
      @shape = shape
      @outline = outline
      @spacing = spacing
      @heights = heights
    end

    def all
      case @shape
      when "points" then one_each
      when "corners" then corner_marks.map { |along| stake(along, "corner") }.tap { _1.first.role = "lowest" if @features.first.layer == "water" && @heights }
      when "outline" then named(all_around)
      else named(along_the_line)
      end
    end

    # The stakes of a page already taken outside, back on their line.
    def again(positions, alongs) = named(positions.zip(alongs).map { |position, along| Stake.new(position:, along:) })

    private
      attr_reader :outline

      def stake(along, role = nil) = Stake.new(position: outline.at(along).map { _1.round(8) }, along:, role:)

      def named(stakes)
        return stakes if stakes.empty?
        stakes.first.role = @shape == "line" ? "start" : "lowest"
        stakes.last.role = "end" if @shape == "line"
        stakes
      end

      # Both ends, every sharp corner, and between them stakes evenly apart.
      def along_the_line
        marks = [ 0.0, *outline.corners, outline.length ].each_with_object([]) do |mark, kept|
          kept << mark if kept.empty? || mark - kept.last > 1
        end
        marks[-1] = outline.length
        between = marks.each_cons(2).flat_map do |from, to|
          pieces = [ ((to - from) / @spacing - 0.05).ceil, 1 ].max
          (0...pieces).map { |i| from + (to - from) * i / pieces }
        end
        corners = outline.corners.to_set
        [ *between, outline.length ].map { |along| stake(along, corners.include?(along) ? "corner" : nil) }
      end

      def all_around
        count = [ (outline.length / @spacing).ceil, 4 ].max
        start = lowest_along
        (0...count).map { |i| stake((start + outline.length * i / count) % outline.length) }
      end

      # Where the rim is lowest, water leaves first: stake 1 of a pond.
      def lowest_along
        steps = (0...48).map { |i| outline.length * i / 48 }
        steps.min_by { |along| height(along) } || 0
      end

      # In the order they were drawn; a straight-sided pond from its lowest one.
      def corner_marks
        marks = outline.chainage[0..-2]
        return marks unless @features.first.layer == "water" && @heights
        marks.rotate(marks.each_index.min_by { |i| height(marks[i]) })
      end

      def height(along) = @heights&.between(*outline.at(along)) || Float::INFINITY

      # A tree or a plant each, in the order one meets them along the row.
      def one_each
        names = MapFeature.labels_for(@features)
        spots = @features.map { |f| [ f, [ f.geometry.x.round(8), f.geometry.y.round(8) ] ] }
        origin = spots.first.last
        far = spots.max_by { |_, at| Geodesy.distance(origin, at) }.last
        start = spots.max_by { |_, at| Geodesy.distance(far, at) }.last
        along = 0.0
        before = nil
        spots.sort_by { |_, at| Geodesy.distance(start, at) }.map do |f, at|
          along += Geodesy.distance(before, at) if before
          before = at
          Stake.new(position: at, along:, role: "plant", feature_id: f.id, label: names[f.id])
        end
      end
  end
end
