module Flood
  # A field planted in straight rows, one kind or two a row, after the food
  # forests of Schijndel (Netherlands, 2021): tall nut trees with alders between them
  # that feed the soil, hazels and soft fruit in their half shade, light-loving
  # fruit across a grass lane a machine drives through. The rows lie across the
  # slope, where they slow the rain; on flat land along the field's longest side.
  #
  # `rows` of a region's plan: the metres from the row before, the metres from
  # one plant to the next, and the kinds that take turns in it. `headland_m` is
  # left free at both ends, `flat` is the slope under which the field's side decides.
  class Rows
    # A shorter row is not worth turning a machine for (m).
    SHORTEST = 20

    # `ring`s: the field's outline and holes, in metres; `fall`: which way it goes down (east, south).
    def initialize(rings, fall, values)
      @rings = rings
      @values = values
      east, south = fall
      @along = Math.hypot(east, south) >= values.fetch("flat") ? unit(south, east) : longest_side
      @across = [ -@along[1], @along[0] ]
      @origin = rings.first.first
    end

    # Yields each plant: its kind, where it stands, and the number of its row.
    def each
      return enum_for(:each) unless block_given?

      sides = @rings.flat_map { |ring| ring.map { |point| turn(point) }.each_cons(2).to_a }
      from, to = sides.flatten(1).map(&:last).minmax
      headland = @values.fetch("headland_m")
      pattern = @values.fetch("rows").cycle
      number = 0
      # The first row stands at the headland, not a lane farther.
      at = from + headland - @values.fetch("rows").first.first
      loop do
        gap, step, *kinds = pattern.next
        at += gap
        break if at > to - headland

        crossings(sides, at).each_slice(2) do |start, finish|
          next unless finish && finish - start >= SHORTEST + (2 * headland)

          number += 1
          room = finish - start - (2 * headland)
          count = (room / step).floor
          (0..count).each { |k| yield kinds[k % kinds.size], back(start + headland + ((room - (count * step)) / 2) + (k * step), at), number }
        end
      end
    end

    private
      def unit(x, y) = Math.hypot(x, y).then { |long| [ x / long, y / long ] }

      def longest_side
        (ax, ay), (bx, by) = @rings.first.each_cons(2).max_by { |(ax, ay), (bx, by)| Math.hypot(bx - ax, by - ay) }
        unit(bx - ax, by - ay)
      end

      # Metres along the rows, and across them; and back.
      def turn((x, y)) = [ @along, @across ].map { |way| ((x - @origin[0]) * way[0]) + ((y - @origin[1]) * way[1]) }
      def back(along, across) = [ 0, 1 ].map { |k| @origin[k] + (along * @along[k]) + (across * @across[k]) }

      # Where a row goes in and out of the field.
      def crossings(sides, at)
        sides.filter_map { |(ax, ay), (bx, by)| ax + ((bx - ax) * (at - ay) / (by - ay)) if (ay <= at) != (by <= at) }.sort
      end
  end
end
