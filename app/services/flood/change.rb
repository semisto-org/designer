module Flood
  # What the works change, place by place: the highest water of the storm with
  # them set over the one without (native/flood/change.c), the houses the
  # water no longer comes to, and where. Said both ways: also where
  # it stands higher.
  #
  # Read by app/frontend/territories/change/*.
  class Change
    # Water felt as lower or higher (m).
    TOLD = 0.03
    # Two houses this near (m) are in the same place; so many places at most, each way.
    NEAR = 250
    PLACES = 8
    # Fewer houses are only told to a hundred metres.
    FEW = 5
    PIXEL = Sheets::PIXEL

    # `before`: the highest sheet of the land as it was; `welcome`: the kinds
    # of works that hold water back; `built`, `lake`: the covers that are
    # streets and houses, and open water.
    def initialize(land, sheets, directory, before:, commune:, welcome: [], names: nil, built: [], lake: nil)
      @land = land
      @sheets = sheets
      @directory = directory
      @before = before
      @commune = commune
      @welcome = welcome
      @names = names
      @built = built
      @lake = lake
      @doors = Doors.new(land, sheets, directory, before)
    end

    def run(engine)
      File.binwrite(path("before.raw"), @before)
      File.binwrite(path("commune.raw"), @commune.ifthenelse(1, 0).cast(:uchar).write_to_memory)
      File.open(path("params.txt"), "a") { |file| file.puts "welcome #{bits(@welcome)}", "built #{bits(@built)}", "lake #{@lake || 255}" }
      engine.run("change") { |said| @said = said }
    end

    # The sheet the map draws it with.
    def bytes = @bytes ||= File.binread(path("change.raw"))

    # The commune's houses the water comes to, before or after: where, and how high (m).
    def houses = @houses ||= @land.houses.filter_map { |house| at_the_door(house) if @land.area(house) >= Doors::SMALLEST }

    # How many of some houses it came to, comes to now, and where it stands lower and higher.
    def self.count(houses)
      { "houses" => houses.count { |house| house[:was] >= Doors::DEEP }, "houses_with" => houses.count { |house| house[:is] >= Doors::DEEP },
        "houses_lower" => houses.count { |house| lower?(house) }, "houses_higher" => houses.count { |house| higher?(house) } }
    end

    def self.lower?(house) = house[:was] >= Doors::DEEP && house[:was] - house[:is] >= TOLD
    def self.higher?(house) = house[:is] >= Doors::DEEP && house[:is] - house[:was] >= TOLD

    def figures
      {
        **@said, **self.class.count(houses),
        "places" => places(houses.select { |house| self.class.lower?(house) }), "higher" => places(houses.select { |house| self.class.higher?(house) }),
        "hit" => places(houses.select { |house| house[:was] >= Doors::DEEP })
      }
    end

    private
      def path(name) = File.join(@directory, name)
      def bits(numbers) = numbers.sum { |number| 1 << number }

      # The highest water around a building, before and after; nil where there is none, or outside the commune.
      def at_the_door(house)
        around = @doors.around(house)
        x, y = around.first
        return unless inside?(x, y)

        found = around.map { |point| water(*point) }
        was, is = [ 0, 1 ].map { |k| found.map { |pair| pair[k] }.max }
        { x:, y:, was:, is: } if [ was, is ].max >= Doors::DEEP
      end

      def inside?(x, y)
        @cells ||= @commune.write_to_memory
        cell = @land.cell_at(x, y) and @cells.getbyte(cell).positive?
      end

      # Metres of water at a point, before and after.
      def water(x, y)
        at = @sheets.pixel_of(*@land.frame.world(x, y)) or return [ 0, 0 ]
        change = bytes.getbyte(at)
        return [ 0, 0 ] if change.zero?

        was = bytes.getbyte(at + @sheets.pixels) * 0.02
        [ was, was + ((change - 128) * 0.01) ]
      end

      # The houses that stand together, and those of one named place as one:
      # where most of them are, how many, how many centimetres.
      def places(houses)
        named = neighbours(houses).map { |group| [ middle(group), group ] }.group_by { |(x, y), _| @names&.place(x, y) }
        found = named.flat_map do |place, groups|
          next groups.map { |at, group| [ nil, at, group ] } unless place

          [ [ place, groups.max_by { |_, group| group.size }.first, groups.flat_map(&:last) ] ]
        end
        found = found.max_by(PLACES) { |_, _, group| group.size }
        Places.transform(found.map { |_, at, _| at }, @land.frame.srid, 4326).zip(found).map do |(lng, lat), (place, _, group)|
          # Which way to look, not whose house it is.
          near = group.size < FEW ? 3 : 5
          { "lng" => lng.round(near), "lat" => lat.round(near), "houses" => group.size, "freed" => group.count { |house| house[:is] < Doors::DEEP },
            "cm" => (group.sum { |house| house[:is] - house[:was] } / group.size * 100).round, "place" => place }.compact
        end
      end

      def neighbours(houses)
        left = houses.dup
        groups = []
        while (first = left.shift)
          near, left = left.partition { |house| Math.hypot(house[:x] - first[:x], house[:y] - first[:y]) <= NEAR }
          groups << [ first, *near ]
        end
        groups
      end

      def middle(group) = %i[x y].map { |axis| group.sum { |house| house[axis] } / group.size }
  end
end
