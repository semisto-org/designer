# Reads a latitude and a longitude typed in the address search, as a GPS,
# Google Maps or a phone shows them:
#
#   "50.3271, 4.8889"   "50,3271 4,8889"   "50.3271;4.8889"
#   "50°19'37.6\"N 4°53'20.0\"E"   "N 50° 19.627' E 4° 53.333'"
#
# Latitude first (the usual order); when the first number cannot be a
# latitude and the second can, they are swapped. Returns [lat, lng] or nil.
module Providers
  class Geocoder
    module Coordinates
      # Both with decimals, as every GPS gives them: « 12 3 » stays an address.
      DECIMAL = /\A\s*(-?\d{1,3}[.,]\d+)\s*(?:[,;]\s*|\s+)(-?\d{1,3}[.,]\d+)\s*\z/
      # One axis in degrees, minutes, seconds; its hemisphere after (or before, HEMISPHERE_FIRST).
      ANGLE = %q{(\d{1,3}(?:[.,]\d+)?)\s*°\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['′]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*["″]\s*)?}
      DMS_AFTER = /#{ANGLE}([NSEWO])?/i
      DMS_BEFORE = /([NSEWO])\s*#{ANGLE}/i
      HEMISPHERE_FIRST = /\A\s*[NSEWO]\s*\d/i

      module_function

      def parse(text)
        text = text.to_s.strip
        point = decimal(text) || dms(text)
        point if point && valid?(*point)
      end

      def label(lat, lng) = format("%.6f, %.6f", lat, lng)

      def decimal(text)
        match = DECIMAL.match(text) or return
        # « 50,3 4,8 »: commas as decimal marks only when a space separates the two.
        a, b = match.captures.map { |n| n.tr(",", ".").to_f }
        return [ a, b ] if a.abs <= 90
        [ b, a ] if b.abs <= 90 && a.abs <= 180
      end

      def dms(text)
        return unless text.include?("°")
        rows = if HEMISPHERE_FIRST.match?(text)
          text.scan(DMS_BEFORE).map { |hemisphere, deg, min, sec| [ deg, min, sec, hemisphere ] }
        else
          text.scan(DMS_AFTER)
        end
        axes = rows.map do |deg, min, sec, hemisphere|
          value = deg.tr(",", ".").to_f + min.to_s.tr(",", ".").to_f / 60 + sec.to_s.tr(",", ".").to_f / 3600
          hemisphere = hemisphere.to_s.upcase
          value = -value if %w[S W O].include?(hemisphere)
          [ value, hemisphere ]
        end
        return unless axes.size == 2
        lat = axes.find { |_, h| %w[N S].include?(h) } || axes[0]
        lng = (axes - [ lat ]).first
        [ lat.first, lng.first ]
      end

      def valid?(lat, lng) = lat.abs <= 90 && lng.abs <= 180 && !(lat.zero? && lng.zero?)
    end
  end
end
