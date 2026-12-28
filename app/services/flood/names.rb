module Flood
  # What people there call a place: the nearest name on the official map, and
  # the stream a work stands on. A plan is talked about with names, not with
  # numbers.
  #
  # `maps.names` of a region's plan: the layer (Providers::MapShapes), the
  # `field` that holds the name, and `skip`: the words of the names left out,
  # farms above all (they are somebody's).
  class Names
    # How far a name is still that of a place, and a stream that of a work (m).
    PLACE = 900
    STREAM = 60
    SMALL = %w[de du des la le les l d et a à au aux en sur sous van het der den ten ter op aan].freeze

    # A stream's name as its map writes it, in capitals and maybe in two
    # parts, what comes first after the rest: « ESCAILLE », « Ruisseau de l' ».
    def self.stream(last, first = nil)
      last = last.to_s.sub(/\s*\(.*\z|\s+-\s.*\z/, "").strip
      return if last.empty?

      first = first.to_s.strip
      name = last.downcase.gsub(/[[:alpha:]]+/) { |word| SMALL.include?(word) ? word : word.capitalize }
      name = name.sub(/\A[[:alpha:]]/, &:upcase) if first.empty?
      [ first, (" " unless first.empty? || first.end_with?("'")), name ].join
    end

    # `streams`: each name with its points, in the land's own metres.
    def initialize(map, land, streams)
      @streams = streams.select(&:first)
      @places = map ? read(map, land) : []
    end

    # The nearest name; with a block, among those whose point it says yes to, however far.
    def place(x, y, &among)
      near(among ? @places.select { |_, point| among.call(point) } : @places, among ? Float::INFINITY : PLACE) { |_, (px, py)| Math.hypot(px - x, py - y) }
    end

    def stream(x, y) = near(@streams, STREAM) { |_, points| points.each_cons(2).map { |a, b| away(x, y, a, b) }.min || Float::INFINITY }

    # Both, for the figures of a work.
    def at(x, y) = { place: place(x, y), stream: stream(x, y) }.compact

    private
      def read(map, land)
        skip = Array(map["skip"]).map(&:downcase)
        Providers::MapShapes.new(map).points(land.box, srid: land.frame.srid, fields: [ map.fetch("field") ]).filter_map do |said, point|
          name = said[map.fetch("field")].to_s.squish
          [ name, point ] unless name.empty? || name.match?(/\d/) || name.downcase.scan(/[[:alpha:]]+/).intersect?(skip)
        end
      end

      def near(named, most)
        name, distance = named.map { |one| [ one.first, yield(one) ] }.min_by(&:last)
        name if name && distance <= most
      end

      # From a point to a bit of line.
      def away(x, y, (ax, ay), (bx, by))
        dx, dy = [ bx - ax, by - ay ]
        long = (dx * dx) + (dy * dy)
        along = long.zero? ? 0 : ((((x - ax) * dx) + ((y - ay) * dy)) / long).clamp(0, 1)
        Math.hypot(ax + (dx * along) - x, ay + (dy * along) - y)
      end
  end
end
