module Flood
  # The line along the top of a dam, from the cells it stands on: the longest way
  # through them, smoothed.
  class Crest
    ROUND = 2

    # `cells`: [column, row] of each, with the land's height there.
    def initialize(cells)
      @cells = cells
    end

    # [column, row, height of the land] all along.
    def line
      return [] if @cells.size < 2

      ends = farthest(farthest(@cells.keys.first).last)
      smooth(ends)
    end

    private
      # The way to the cell farthest from one.
      def farthest(from)
        came = { from => nil }
        queue = [ from ]
        queue.each do |col, row|
          (-1..1).to_a.product((-1..1).to_a).sort_by { |x, y| x.abs + y.abs }.each do |x, y|
            cell = [ col + x, row + y ]
            next if came.key?(cell) || !@cells.key?(cell)

            came[cell] = [ col, row ]
            queue << cell
          end
        end
        way = [ queue.last ]
        way.unshift(came[way.first]) while came[way.first]
        way
      end

      def smooth(way)
        way.each_index.map do |k|
          reach = [ ROUND, k, way.size - 1 - k ].min
          near = way[(k - reach)..(k + reach)]
          [ near.sum(&:first) / near.size.to_f, near.sum(&:last) / near.size.to_f, @cells.fetch(way[k]) ]
        end
      end
  end
end
