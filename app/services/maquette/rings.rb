module Maquette
  # Small plane geometry on rings of [x, y] points.
  module Rings
    module_function

    # Even-odd rule; the ring may be closed or not.
    def inside?(ring, x, y)
      inside = false
      previous = ring.last
      ring.each do |point|
        x1, y1 = previous
        x2, y2 = point
        inside = !inside if (y1 > y) != (y2 > y) && x < ((x2 - x1) * (y - y1) / (y2 - y1)) + x1
        previous = point
      end
      inside
    end

    # The stretches of a horizontal line that lie inside the rings (an outer
    # one and its holes): pairs of x.
    def crossings(rings, y)
      found = []
      rings.each do |ring|
        previous = ring.last
        ring.each do |point|
          x1, y1 = previous
          x2, y2 = point
          found << (((x2 - x1) * (y - y1) / (y2 - y1)) + x1) if (y1 > y) != (y2 > y)
          previous = point
        end
      end
      found.sort.each_slice(2).select { |pair| pair.size == 2 }
    end

    def area(ring)
      previous = ring.last
      ring.sum do |point|
        sum = (previous[0] * point[1]) - (point[0] * previous[1])
        previous = point
        sum
      end.abs / 2
    end
  end
end
