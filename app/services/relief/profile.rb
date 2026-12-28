module Relief
  # The slopes along a section's ground (Relief::Section#ground), so an AI
  # reads them instead of working them out over 300 samples: altitude at both
  # ends, rise, mean slope and the steepest stretch. Twin of profileSlopes in
  # map/drawing/profile.ts (« Mesurer »): change both together.
  class Profile
    # A slope is read over a few steps, never from one cell of the relief to the next.
    SLOPE_WINDOW_M = 5

    # `ground`: [{ d:, z: }, …], z nil off the relief.
    def initialize(ground)
      @known = ground.reject { _1[:z].nil? }
    end

    # nil without relief along the line.
    def as_json(*)
      return if @known.size < 2 || @known.last[:d] <= @known.first[:d]

      start, finish = @known.first, @known.last
      steep = steepest
      {
        startM: start[:z].round(2), endM: finish[:z].round(2), riseM: (finish[:z] - start[:z]).round(2),
        meanSlopePct: slope(start, finish).round(1),
        steepest: { slopePct: slope(*steep).round(1), from: steep[0][:d].round(1), to: steep[1][:d].round(1) }
      }
    end

    private
      def slope(a, b) = (b[:z] - a[:z]) / (b[:d] - a[:d]).to_f * 100

      def steepest
        best = [ @known.first, @known.last ]
        j = 0
        @known.each do |a|
          j += 1 while j < @known.size && @known[j][:d] - a[:d] < SLOPE_WINDOW_M - 1e-6
          break if j >= @known.size

          best = [ a, @known[j] ] if slope(a, @known[j]).abs > slope(*best).abs + 1e-9
        end
        best
      end
  end
end
