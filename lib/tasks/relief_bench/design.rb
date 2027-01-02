module ReliefBench
  # Everything drawn on the 3D bench's maps: what is on the land already (both
  # `valley` and `garden`), then a complete forest garden on it (`garden`):
  # water, access, structures, furniture, 300 plants in every layer, part of
  # them in the ground for up to three years, and two variants of what is still
  # to come. The same seed draws the same garden on every run.
  class Design
    SEED = 20_260_721

    # How many plants of each layer, their species, and how far apart they stand (m).
    LAYERS = {
      "canopy" => [ 10, 11.0, [ "Juglans regia", "Castanea sativa", "Tilia cordata", "Prunus avium", "Quercus robur", "Alnus cordata" ] ],
      "sub_canopy" => [ 36, 5.5, [ "Malus domestica", "Pyrus communis", "Prunus domestica", "Prunus cerasus", "Cydonia oblonga", "Mespilus germanica", "Cornus mas", "Amelanchier lamarckii", "Asimina triloba", "Morus nigra", "Sorbus aucuparia" ] ],
      "shrub" => [ 84, 1.7, [ "Corylus avellana", "Ribes nigrum", "Ribes rubrum", "Ribes uva-crispa", "Rubus idaeus", "Aronia melanocarpa", "Lonicera caerulea", "Elaeagnus × ebbingei", "Elaeagnus multiflora", "Amelanchier alnifolia", "Hippophae rhamnoides", "Sambucus nigra", "Rosa canina", "Viburnum opulus" ] ],
      "herbaceous" => [ 90, 0.7, [ "Symphytum × uplandicum", "Achillea millefolium", "Rheum × hybridum", "Foeniculum vulgare", "Levisticum officinale", "Allium schoenoprasum", "Origanum vulgare", "Hemerocallis fulva", "Salvia officinalis", "Asparagus officinalis", "Lavandula angustifolia" ] ],
      "ground_cover" => [ 56, 0.5, [ "Fragaria vesca", "Geranium macrorrhizum", "Allium ursinum", "Galium odoratum", "Ajuga reptans", "Vinca minor", "Trifolium repens" ] ],
      "vine" => [ 14, 1.3, [ "Vitis vinifera", "Actinidia arguta", "Akebia quinata", "Humulus lupulus", "Schisandra chinensis" ] ],
      "root" => [ 10, 0.8, [ "Helianthus tuberosus", "Armoracia rusticana", "Stachys affinis" ] ]
    }.freeze
    PLANTS = LAYERS.sum { |_, (count, _, _)| count }

    # In the ground, by layer: how many three winters ago, two springs ago, last winter.
    PLANTED = { "canopy" => [ 8, 2, 0 ], "sub_canopy" => [ 14, 8, 6 ], "shrub" => [ 6, 18, 20 ], "herbaceous" => [ 0, 10, 20 ], "ground_cover" => [ 0, 8, 12 ], "vine" => [ 0, 2, 4 ] }.freeze
    # Of the plants still to come, one in this many belongs to every variant.
    SHARED_IN = 3
    SECOND_VARIANT = { "sub_canopy" => 9, "shrub" => 22, "herbaceous" => 14 }.freeze

    # What a nursery asks for a young plant of these layers (€, invented); the others have no price yet, as on a real map.
    PRICES = { "canopy" => 32, "sub_canopy" => 24.5, "shrub" => 8.9 }.freeze

    PATH = [ [ -46, 30 ], [ -38, 21 ], [ -24, 13 ], [ -9, 9 ], [ -3, 3 ] ].freeze
    LOOP = [ [ -3, 3 ], [ -1, -13 ], [ 12, -22 ], [ 30, -21 ], [ 47, -8 ], [ 46, 12 ], [ 30, 26 ], [ 8, 28 ], [ -12, 21 ], [ -24, 13 ] ].freeze
    LOWER_PATH = [ [ -24, 13 ], [ -35, -6 ], [ -42, -22 ], [ -28, -33 ], [ -12, -31 ], [ -1, -13 ] ].freeze
    DRIVEWAY = [ [ -61, 66 ], [ -60, 52 ], [ -57, 41 ] ].freeze
    POTAGER = [ [ -74, 34 ], [ -56, 35 ], [ -55, 17 ], [ -74, 16 ] ].freeze
    POND = [ [ 2, -3 ], [ 6, 0.5 ], [ 11, 1 ], [ 16, -1.5 ], [ 17, -6 ], [ 13, -9.5 ], [ 7, -10 ], [ 3, -7.5 ] ].freeze
    TERRACE = [ [ -53, 36 ], [ -39.5, 36.8 ], [ -39.2, 31.8 ], [ -52.7, 31 ] ].freeze
    WIRES = [ [ [ 22, 12 ], [ 36, 10 ] ], [ [ 22, 8.5 ], [ 36, 6.5 ] ] ].freeze

    def initialize(map, land, by:, today: Date.current)
      @map = map
      @land = land
      @by = by
      @today = today
      @random = Random.new(SEED)
      @stands = []
    end

    # The house, its driveway, the trees and the hedge someone finds on arrival.
    def existing
      add("existing", "building", polygon(Land::HOUSE.corners), name: "La maison",
          properties: { "height_m" => Land::HOUSE.ridge, "eaves_m" => Land::HOUSE.eaves, "roof" => "pitched", "ridge" => "long", "floors" => 2, "dwelling" => true })
      add("existing", "path_existing", line(DRIVEWAY), name: "L'allée", properties: { "width_m" => 3, "surface" => "gravel" })
      Land::TREES.each do |tree|
        add("existing", "existing_tree", point(tree.x, tree.y), name: tree.name,
            properties: { "species" => tree.species, "height_m" => tree.height, "crown_diameter_m" => tree.crown, "trunk_circumference_cm" => tree.girth, "health" => "good", "keep" => true })
      end
      add("existing", "existing_hedge", line(Land::HEDGE_WEST), name: "Haie d'aubépines", properties: { "species" => "Crataegus monogyna", "height_m" => 2.8, "width_m" => 2 })
    end

    # The forest garden, in the order of the method: water, access, structures, plants.
    def garden(second_editor:)
      first = @map.variants.create!(name: "Le verger au fil de l'eau", created_by: @by)
      second = @map.variants.create!(name: "Les clairières", created_by: second_editor)
      water(first, second)
      access(second)
      structures
      furniture
      plants(first, second, second_editor)
      palette
      [ first, second ]
    end

    private
      def water(first, second)
        add("water", "swale", line(@land.contour(-66, 3, to: -10)), name: "Baissière haute", properties: built(2).merge("width_m" => 1.2, "depth_m" => 0.4))
        add("water", "swale", line(@land.contour(22, -14, to: 58)), name: "Baissière basse", properties: project("width_m" => 1.2, "depth_m" => 0.4))
        add("water", "pond", polygon(POND), name: "La mare", variant: first, properties: project("depth_m" => 1.2, "purpose" => "wildlife", "liner" => "clay"))
        add("water", "pond", ellipse(-2, -30, 7, 4.5), name: "La mare du bas", variant: second, properties: project("depth_m" => 0.9, "purpose" => "wildlife", "liner" => "clay"))
        add("water", "water_tank", point(-37.5, 38), name: "Citerne", properties: built(3).merge("capacity_l" => 5000, "tank_type" => "above_ground", "above_ground_m" => 2))
      end

      def access(second)
        add("access", "path", line(PATH), name: "Chemin de la maison", properties: built(3).merge("width_m" => 1.4, "surface" => "wood_chips"))
        add("access", "path", line(LOOP), name: "La boucle du verger", properties: built(2).merge("width_m" => 1.2, "surface" => "wood_chips"))
        add("access", "path", line(LOWER_PATH), name: "Chemin du bas", properties: project("width_m" => 1, "surface" => "grass"))
        add("access", "path", line([ [ -35, -6 ], [ -52, -12 ], [ -58, -28 ], [ -42, -22 ] ]), name: "Tour de la clairière", variant: second, properties: project("width_m" => 1, "surface" => "grass"))
        add("access", "steps", line([ [ -36.5, -9 ], [ -38.5, -14 ] ]), properties: project("width_m" => 1.2, "material" => "wood"))
        add("access", "gate", point(-61, 63), properties: built(3).merge("width_m" => 3.5, "gate_type" => "vehicle", "rotation_deg" => 0))
        add("access", "gate", point(-55.5, 26), properties: built(2).merge("width_m" => 1, "gate_type" => "pedestrian", "rotation_deg" => 90))
      end

      def structures
        add("structures", "terrace", polygon(TERRACE), name: "La terrasse", properties: built(3).merge("surface" => "stone", "hinge" => "middle"))
        add("structures", "greenhouse", polygon(rectangle(-67, 31, 7, 3.4)), name: "La serre", properties: built(2).merge("height_m" => 2.6, "covering" => "glass"))
        add("structures", "shed", polygon(rectangle(-71, 41, 4, 3)), name: "L'abri de jardin", properties: built(3).merge("height_m" => 2.6, "roof" => "pitched"))
        6.times do |i|
          add("structures", "raised_bed", polygon(rectangle(-70 + (i % 3) * 5.2, 25.5 - (i / 3) * 3.4, 4, 1.2)), name: "Bac #{i + 1}", properties: built(2).merge("height_m" => 0.4))
        end
        add("structures", "compost", point(-71.5, 18.2), properties: built(3).merge("compost_type" => "bins", "bins" => 3, "rotation_deg" => 0))
        fences
        add("structures", "hedge", line([ [ -38, 58.5 ], [ 0, 62.3 ], [ 38, 64.3 ], [ 63, 62.5 ] ]), name: "Haie gourmande", properties: { "built_on" => day(1), "rows" => 2, "spacing_m" => 1 })
        add("structures", "windbreak", line([ [ 66, 56 ], [ 68, 22 ] ]), name: "Brise-vent", properties: project("rows" => 3, "spacing_m" => 2, "height_m" => 10))
        add("structures", "zone", polygon(POTAGER), name: "Potager")
        add("structures", "solar_panels", point(-34, 47), properties: built(1).merge("rotation_deg" => 180))
        @wires = WIRES.map { |wire| add("structures", "climber_support", line(wire), properties: built(1).merge("support_type" => "wires", "height_m" => 2)) }
      end

      def fences
        edge = Land::OUTLINE.map { |x, y| [ (x * 0.985).round(2), (y * 0.985).round(2) ] }
        add("structures", "fence", line(edge[4..10]), name: "Clôture à chevreuils", properties: built(3).merge("height_m" => 1.8, "fence_type" => "wire_mesh"))
        add("structures", "fence", line([ *POTAGER, POTAGER.first ]), name: "Ganivelle du potager", properties: built(2).merge("height_m" => 1.1, "fence_type" => "chestnut_paling"))
      end

      def furniture
        add("structures", "table", point(-47, 33.8), properties: built(3).merge("table_type" => "garden", "rotation_deg" => 180))
        add("structures", "bench", point(-41, 33), properties: built(3).merge("rotation_deg" => 200))
        add("structures", "bench", point(19.5, -3), name: "Le banc de la mare", properties: project("rotation_deg" => 270))
        add("structures", "bench", point(48.5, 1), properties: project("bench_type" => "log", "rotation_deg" => 260))
        add("structures", "gathering_circle", point(20, 33), name: "Le cercle", properties: project("seating" => "logs", "seats" => 10, "diameter_m" => 5))
        add("structures", "fire_pit", point(20, 33), properties: project("diameter_m" => 1))
        add("structures", "hammock", line([ [ 40, 49.5 ], [ 43.5, 48.6 ] ]), properties: project)
        add("structures", "wood_store", point(-36.6, 44.5), properties: built(3).merge("rotation_deg" => 90))
        add("structures", "insect_hotel", point(-52, 14), properties: built(1).merge("rotation_deg" => 170))
        add("structures", "nest_box", point(-19, 30.7), properties: built(1).merge("nest_type" => "tits"))
      end

      def plants(first, second, second_editor)
        LAYERS.each do |layer, (count, _, _)|
          planted = PLANTED.fetch(layer, []).zip([ day(3, 11, 22), day(2, 3, 14), day(1, 11, 20) ]).flat_map { |number, date| [ date ] * number }
          count.times do |i|
            date = planted[i]
            shared = date || (i % SHARED_IN).zero?
            plant(layer, i, variant: shared ? nil : first, planted_on: date, by: i.odd? ? second_editor : @by)
          end
        end
        patch("Tapis de fraisiers", ellipse(-30, 26, 3, 2), "Fragaria vesca" => 40, "Ajuga reptans" => 20)
        patch("Consoudes au pied des pommiers", ellipse(33, 52, 4, 2), "Symphytum × uplandicum" => 24)
        # The second variant is another idea of the same places: its plants may stand where the first one's do.
        @stands.reject! { |stand| stand[:variant] == first.id }
        SECOND_VARIANT.each { |layer, count| count.times { |i| plant(layer, i, variant: second, planted_on: nil, by: second_editor) } }
      end

      def palette
        PRICES.each do |layer, price|
          LAYERS[layer].last.map { species(_1) }.uniq.each do |chosen|
            @map.palette_items.find_or_create_by!(species: chosen) { |item| item.assign_attributes(strata: layer, unit_price: price) }
          end
        end
      end

      def plant(layer, index, variant:, planted_on:, by:)
        x, y, support = layer == "vine" ? on_the_wires(index) : somewhere(layer)
        @stands << { x:, y:, layer:, variant: variant&.id }
        properties = { "species_id" => species(LAYERS[layer].last[index % LAYERS[layer].last.size]).id, "planted_on" => planted_on, "climbs_on" => support }.compact
        add("plants", "plant", point(x, y), properties:, variant:, by:)
      end

      def patch(name, geometry, composition)
        patch = add("plants", "patch", geometry, name:, properties: project)
        composition.each { |latin, count| patch.patch_items.create!(species: species(latin), count:) }
      end

      # A free place: trees apart from each other all over the land, the lower
      # layers gathered under and between them, as in a forest garden.
      def somewhere(layer)
        apart = LAYERS[layer][1]
        1_000.times do
          x, y = tree?(layer) ? [ @random.rand(-78.0..66.0), @random.rand(-48.0..60.0) ] : beside_a_tree(layer)
          next unless free?(x, y, tree?(layer) ? 2.0 : 0.6)
          next if @stands.any? { |stand| Math.hypot(stand[:x] - x, stand[:y] - y) < (stand[:layer] == layer ? apart : between(layer, stand[:layer])) }
          next if Land::TREES.any? { |tree| Math.hypot(tree.x - x, tree.y - y) < (tree?(layer) ? tree.crown / 2 + 2 : 1) }

          return [ x.round(2), y.round(2) ]
        end
        raise "No room left for the layer #{layer}"
      end

      def beside_a_tree(layer)
        tree = @stands.select { |stand| tree?(stand[:layer]) }.sample(random: @random)
        angle = @random.rand(0.0..2 * Math::PI)
        away = layer == "shrub" ? @random.rand(2.0..6.0) : @random.rand(0.8..5.0)
        [ tree[:x] + away * Math.cos(angle), tree[:y] + away * Math.sin(angle) ]
      end

      # Metres between plants of two different layers.
      def between(layer, other)
        return 6.5 if tree?(layer) && tree?(other)

        [ layer, other ].any? { |one| tree?(one) } ? 0.9 : 0.6
      end

      def on_the_wires(index)
        wire = index % WIRES.size
        from, to = WIRES[wire]
        share = (index / WIRES.size + 0.5) / (LAYERS["vine"].first / WIRES.size)
        [ (from[0] + (to[0] - from[0]) * share).round(2), (from[1] + (to[1] - from[1]) * share + 0.15).round(2), @wires[wire].id ]
      end

      def tree?(layer) = %w[canopy sub_canopy].include?(layer)

      # On the land, and neither in the way nor in the water.
      def free?(x, y, margin)
        inside?(x, y, Land::OUTLINE) && far?(x, y, [ *Land::OUTLINE, Land::OUTLINE.first ], margin + 1) &&
          keep_out.none? { |ring| inside?(x, y, ring) || !far?(x, y, [ *ring, ring.first ], margin) } &&
          lines.all? { |points| far?(x, y, points, margin + 0.6) }
      end

      def keep_out
        @keep_out ||= [ Land::HOUSE.corners, TERRACE, POTAGER, POND, ellipse_ring(-2, -30, 7, 4.5), ellipse_ring(20, 33, 3.5, 3.5), rectangle(-71, 41, 4, 3), rectangle(-34, 47, 5, 4) ]
      end

      def lines
        @lines ||= [ PATH, LOOP, LOWER_PATH, DRIVEWAY, *WIRES, @land.contour(-66, 3, to: -10), @land.contour(22, -14, to: 58) ]
      end

      def inside?(x, y, ring)
        [ *ring, ring.first ].each_cons(2).count { |(x1, y1), (x2, y2)| (y1 > y) != (y2 > y) && x < x1 + (y - y1) * (x2 - x1) / (y2 - y1).to_f }.odd?
      end

      def far?(x, y, points, margin)
        points.each_cons(2).all? { |from, to| Land.distance(x, y, from, to) >= margin }
      end

      # A catalogue without that species (the tests' small one) gives another in turn.
      def species(latin)
        @species ||= {}
        @species[latin] ||= PlantSpecies.find_by(latin_name: latin) || PlantSpecies.order(:id).offset(@species.size % PlantSpecies.count).first
      end

      def add(layer, kind, geometry, name: nil, properties: {}, variant: nil, by: @by)
        properties = MapElements.defaults_for(kind).merge(properties)
        @map.features.create!(layer:, kind:, geometry:, name:, properties:, variant:, created_by: by, updated_by: by)
      end

      def built(years) = { "built_on" => day(years) }
      def project(properties = {}) = properties.merge("planned" => true)
      def day(years, month = 9, date = 15) = Date.new(@today.year - years, month, date).iso8601

      def factory = GeoJsonGeometry::FACTORY
      def point(x, y) = factory.point(*Land.lng_lat(x, y))
      def line(points) = factory.line_string(points.map { |x, y| point(x, y) })
      def polygon(ring) = factory.polygon(factory.linear_ring([ *ring, ring.first ].map { |x, y| point(x, y) }))
      def rectangle(x, y, length, width) = [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, 1 ] ].map { |a, b| [ x + a * length / 2.0, y + b * width / 2.0 ] }
      def ellipse(x, y, rx, ry) = polygon(ellipse_ring(x, y, rx, ry))
      def ellipse_ring(x, y, rx, ry) = Array.new(14) { |i| [ x + rx * Math.cos(i * Math::PI / 7), y + ry * Math.sin(i * Math::PI / 7) ] }
  end
end
