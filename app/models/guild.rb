# A guild read on the map: the plants of the project around one spot whose
# grown crowns come close to each other, the layer each one holds, what is
# still missing with the species that could hold it here (GuildOffers), and
# how much of the soil stays bare year after year.
#
# The 3D reads the same thing under one's eyes (relief/guild/guild.ts): both
# sides are checked against test/fixtures/files/guild_cases.json (written by
# script/guild_cases.ts); a change to one must be made to the other.
#
#   Guild.new(map, lng:, lat:).as_json
class Guild
  # Two grown crowns this near (m) belong together; a climber stands where its support is.
  LINK_M = 1.5
  SUPPORT_M = 15
  # A guild reaches at most this far (m) from the spot, and holds this many of its plants.
  REACH_M = 22
  MOST = 200
  # The soil is read in about this many squares, of at least this side (m).
  SQUARES = 2500
  FINE_M = 0.25
  YEARS = [ 0, 5, 15, 30 ].freeze
  # What keeps the rain and the sun off the soil: leaves near the ground.
  LOW = %w[shrub herbaceous ground_cover root].freeze
  OFFERS = 3

  Member = Data.define(:row, :x, :y, :radius, :roles) do
    def id = row[:id]
    def climbs? = row[:strata] == "vine"
  end
  Carpet = Data.define(:row, :ring, :roles) do
    def id = row[:id]
    def climbs? = false
    def area = ring.each_cons(2).sum { |(ax, ay), (bx, by)| (ax * by) - (bx * ay) }.abs / 2
  end

  # `growing`: Relief::GrowingPlants#as_json; `fixes`: whether a species feeds the soil, by its id.
  def initialize(map, lng:, lat:, user: nil, growing: nil, fixes: nil)
    @map = map
    @user = user
    @lng, @lat = lng.to_f, lat.to_f
    @growing = growing || Relief::GrowingPlants.new(map).as_json
    @fixes = fixes || ->(id) { feeders.include?(id) }
  end

  # The one nearest the spot, and all that their crowns link: [Member | Carpet].
  def held
    @held ||= begin
      all = members + carpets
      first = all.min_by { |one| away(one) }
      first && away(first) <= REACH_M / 2.0 ? linked(first, all) : []
    end
  end

  def empty? = held.empty?
  def ids = held.map(&:id)

  # The roles somebody holds, and those nobody does.
  def filled = GuildOffers::ROLES & held.flat_map(&:roles)
  def missing = GuildOffers::ROLES - filled

  # Share of the guild's ground that no low leaves cover, { year from today => 0..1 }.
  def bare = @bare ||= YEARS.index_with { |year| share_bare(year) }

  def as_json(*)
    { point: [ @lng, @lat ], plants: held.select { Member === _1 }.map { plant_json(_1) }, patches: held.select { Carpet === _1 }.map { patch_json(_1) },
      filled:, missing: missing.map { |role| { role:, name: I18n.t("relief_guild.roles.#{role}"), offers: offers_for(role) } },
      bare_soil: bare.transform_values { _1.round(2) } }
  end

  private
    # The species already there are not offered again.
    def offers_for(role)
      there = held.flat_map { |one| [ one.row, *one.row[:lines] ] }.filter_map { _1[:speciesId] }
      catalogue.offers(role, limit: OFFERS, without: there).map do |offer|
        size = PlantGrowth.inputs(strata: offer.item.effective_strata, species: offer.species, variety: offer.item.variety)
        { species_id: offer.species.id, variety_id: offer.item.variety_id, name: offer.item.display_name, latin_name: offer.item.latin_name, why: offer.why,
          in_palette: offer.chosen, height_m: size[:heightM], crown_m: size[:spreadM], size_indicative: size[:indicative] }.compact.merge(source: offer.source)
      end
    end

    def catalogue = @catalogue ||= GuildOffers.new(@map, user: @user)

    def plant_json(one)
      { id: one.id, name: one.row[:ownName] || one.row[:name] || one.row[:latinName], species_id: one.row[:speciesId], strata: one.row[:strata], roles: one.roles,
        height_m: one.row[:heightM], crown_m: (one.radius * 2).round(1) }.compact
    end

    def patch_json(one)
      { id: one.id, name: one.row[:name], area_m2: one.area.round(1), roles: one.roles, species: one.row[:lines].map { { species_id: _1[:speciesId], name: _1[:name], quantity: _1[:quantity] } } }.compact
    end

    # ---- Who is there

    def members
      @growing[:plants].reject { _1[:existing] || _1[:draft] }.filter_map do |row|
        x, y = metres(row[:lng], row[:lat])
        next if Math.hypot(x, y) > REACH_M
        Member.new(row:, x:, y:, radius: [ 30, 15, 5 ].filter_map { size(row, _1)&.fetch(:spread) }.max.to_f / 2, roles: roles_of(row))
      end
    end

    def carpets
      @growing[:patches].filter_map do |row|
        ring = row[:ring].map { |lng, lat| metres(lng, lat) }
        next if ring.size < 4 || from_ring(0, 0, ring) > REACH_M
        Carpet.new(row:, ring:, roles: row[:lines].flat_map { roles_of(_1) }.uniq)
      end
    end

    # A plant holds the layer its sheet gives it, and nothing more (GuildOffers.holds?).
    def roles_of(row)
      own = GuildOffers::STRATA.find { |_, strata| strata.include?(row[:strata]) }&.first
      return [ own ].compact unless row[:speciesId] && @fixes.(row[:speciesId])
      [ "nitrogen", (own unless own == "shrub") ].compact
    end

    def feeders
      @feeders ||= PlantSpecies.where(id: @growing[:plants].pluck(:speciesId) + @growing[:patches].flat_map { _1[:lines].pluck(:speciesId) })
                               .where("eco_services && ARRAY[?]::varchar[]", GuildOffers::SERVICES["nitrogen"]).ids.to_set
    end

    def linked(first, all)
      kept = [ first ]
      if first.climbs?
        # From the pergola one looks back at the plants it goes with, not at all that grows around it.
        own = all.reject(&:climbs?).min_by { gap(first, _1) }
        kept << own if own && gap(first, own) <= SUPPORT_M
      end
      left = all - kept
      kept.each do |one|
        break if kept.size >= MOST
        next if one.climbs?
        near, left = left.partition { |other| gap(one, other) <= (other.climbs? ? SUPPORT_M : LINK_M) }
        kept.concat(near)
      end
      kept
    end

    def gap(a, b)
      a, b = b, a if Member === a && Carpet === b
      return Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius if Member === a
      return from_ring(b.x, b.y, a.ring) - b.radius if Member === b
      [ *b.ring.map { |x, y| from_ring(x, y, a.ring) }, *a.ring.map { |x, y| from_ring(x, y, b.ring) } ].min
    end

    def away(one) = Carpet === one ? from_ring(0, 0, one.ring) : Math.hypot(one.x, one.y)

    # ---- The soil

    def share_bare(year)
      squares = ground
      return 1.0 if squares.empty?
      leaves = rooted.select { LOW.include?(_1.row[:strata]) }.map { |one| [ one.x, one.y, (size(one.row, year)&.fetch(:spread).to_f / 2)**2 ] }
      open = carpets_held.to_h { |carpet| [ carpet, carpet.row[:lines].reduce(1.0) { |bare, line| bare * (1 - cover_of(line, carpet.area, year)) } ] }
      squares.sum do |x, y, carpet|
        next 0 if leaves.any? { |cx, cy, reach| ((x - cx)**2) + ((y - cy)**2) <= reach }
        carpet ? open[carpet] : 1
      end / squares.size.to_f
    end

    # What a line of a patch covers of it: its plants, or its carpet once a ground cover has run.
    def cover_of(line, area, year)
      return 0 unless LOW.include?(line[:strata])
      wide = size(line, year)&.fetch(:spread).to_f
      density = line[:quantity] / [ area, 0.1 ].max
      runs = line[:strata] == "ground_cover" ? [ 1, density / StrataDensity.default_for("ground_cover") ].min / ([ size(line, 30)&.fetch(:spread).to_f, 0.01 ].max**2) : 0
      [ 1, [ density, runs ].max * (wide**2) ].min
    end

    # Its squares under a grown crown or in a patch: [x, y, the patch it is in].
    def ground
      @ground ||= begin
        spots = rooted.flat_map { |one| [ [ one.x - one.radius, one.y - one.radius ], [ one.x + one.radius, one.y + one.radius ] ] } + carpets_held.flat_map(&:ring)
        if spots.empty? then []
        else
          (left, right), (top, bottom) = spots.map(&:first).minmax, spots.map(&:last).minmax
          cell = [ FINE_M, Math.sqrt((right - left) * (bottom - top) / SQUARES) ].max
          ((right - left) / cell).ceil.times.flat_map do |col|
            ((bottom - top) / cell).ceil.times.filter_map do |row|
              x, y = left + ((col + 0.5) * cell), top + ((row + 0.5) * cell)
              carpet = carpets_held.find { inside?(x, y, _1.ring) }
              [ x, y, carpet ] if carpet || rooted.any? { ((x - _1.x)**2) + ((y - _1.y)**2) <= _1.radius**2 }
            end
          end
        end
      end
    end

    # Up a wall, a climber takes no ground.
    def rooted = held.select { Member === _1 && !_1.climbs? }
    def carpets_held = held.select { Carpet === _1 }

    # A planned plant goes into the ground today.
    def size(row, year) = Relief::GrowingPlants.size_at(row, target: Date.current + (year * 365.25).round)

    # ---- The ground, in metres around the spot

    def metres(lng, lat) = [ (lng - @lng) * 111_320 * Math.cos(@lat * Math::PI / 180), (lat - @lat) * 111_195 ]

    def inside?(x, y, ring)
      ring.each_cons(2).count { |(ax, ay), (bx, by)| (ay > y) != (by > y) && x < ((bx - ax) * (y - ay) / (by - ay)) + ax }.odd?
    end

    def from_ring(x, y, ring)
      return 0 if inside?(x, y, ring)
      ring.each_cons(2).map do |(ax, ay), (bx, by)|
        ux, uy = bx - ax, by - ay
        long = (ux**2) + (uy**2)
        t = long.zero? ? 0 : (((x - ax) * ux + (y - ay) * uy) / long).clamp(0, 1)
        Math.hypot(x - ax - (ux * t), y - ay - (uy * t))
      end.min
    end
end
