module FieldDay
  # Metres on the ground between two WGS84 positions a tape can join (up to
  # a few hundred metres), as PostGIS measures them with ::geography: on the
  # ellipsoid, not on a sphere (30 cm off over 100 m) nor in Web Mercator.
  # The local radii of the ellipsoid at the middle latitude give the same
  # millimetre (test/services/field_day/geodesy_test.rb).
  # Twin: app/frontend/relief/fieldDay/geodesy.ts.
  module Geodesy
    A = 6_378_137.0
    E2 = 0.00669437999014
    RAD = Math::PI / 180

    module_function

    # Metres per radian of latitude and of longitude at a latitude (degrees).
    def radii(lat)
      sin = Math.sin(lat * RAD)
      w = 1 - E2 * sin * sin
      [ A * (1 - E2) / (w * Math.sqrt(w)), A / Math.sqrt(w) * Math.cos(lat * RAD) ]
    end

    def distance(a, b)
      dx, dy = offset(a, b)
      Math.hypot(dx, dy)
    end

    # [metres east, metres north] from a to b.
    def offset(a, b)
      north, east = radii((a[1] + b[1]) / 2.0)
      [ (b[0] - a[0]) * RAD * east, (b[1] - a[1]) * RAD * north ]
    end

    # The position reached from `from`, so many metres east and north.
    def travel(from, dx, dy)
      north, = radii(from[1])
      lat = from[1] + dy / north / RAD
      # The radii hold at the middle of the way, not at its start.
      north, east = radii((from[1] + lat) / 2.0)
      [ from[0] + dx / east / RAD, from[1] + dy / north / RAD ]
    end

    # Which way b lies from a: degrees clockwise from north.
    def bearing(a, b)
      dx, dy = offset(a, b)
      (Math.atan2(dx, dy) / RAD) % 360
    end
  end
end
