# The maps the 3D view is measured and judged on
# (script/relief_bench.mjs), always the same, on accounts of their own:
#
#   nowhere a name and nothing else: no address, no outline, no terrain
#   bare    an address and a centre: no outline, no terrain
#   valley  1.6 ha on the side of a Belgian valley, with its relief, its
#           surface, its land cover and its ortho; a house, trees and a hedge,
#           nothing designed
#   garden  the same land with a complete design: two variants, 300 plants
#           (a part in the ground for up to three years), water, paths,
#           fences, furniture, and a second editor
#
# The land is invented and computed here (lib/tasks/relief_bench/land.rb):
# nothing is downloaded. Every run starts over: only the maps of the
# @bench.test accounts are deleted, then made again.
#
# Writes the ids to tmp/relief_bench/ids.json, or OUT (and prints them), with
# buildings.json and roads.json beside it: the neighbourhood OpenStreetMap
# would have given, that the script serves to the page. A server started with
# RELIEF_BENCH=1 answers in the same way for the address search, the
# elevation service and the cadastre (lib/tasks/relief_bench/world.rb).
# Development and test only.

namespace :relief do
  desc "Development only: make the maps of the 3D bench again (nowhere, bare, valley, garden)"
  task bench: :environment do
    abort "Development or test only" unless Rails.env.local?
    abort "No plant species: run bin/rails db:seed first" unless PlantSpecies.exists?

    require_relative "relief_bench/land"
    require_relative "relief_bench/design"

    # No job leaves from here (asking OpenStreetMap for the buildings, telling
    # people about a new plant…): the bench stands on its own.
    adapter = ActiveJob::Base.queue_adapter
    ActiveJob::Base.queue_adapter = :test
    begin
      designer, editor = [ [ "designer@bench.test", "Camille" ], [ "editor@bench.test", "Dominique" ] ].map do |email, name|
        User.find_or_create_by!(email_address: email) do |user|
          user.assign_attributes(name:, account_kind: "professional", tour_seen_at: Time.current)
        end
      end
      # The admins try the new hand of the 3D view; the editor sees what everyone sees.
      designer.update!(admin: true)
      Map.where(owner: [ designer, editor ]).destroy_all

      factory = GeoJsonGeometry::FACTORY
      land = ReliefBench::Land.new
      outline = ReliefBench::Land::OUTLINE.map { |x, y| factory.point(*ReliefBench::Land.lng_lat(x, y)) }
      place = { owner: designer, zoom: 18, center: factory.point(*ReliefBench::Land::CENTER), address: ReliefBench::Land::ADDRESS, first_hour_started_at: Time.current }
      boundary = factory.multi_polygon([ factory.polygon(factory.linear_ring([ *outline, outline.first ])) ])

      nowhere = Map.create!(owner: designer, name: "Banc 3D : sans adresse", first_hour_started_at: Time.current)
      bare = Map.create!(**place, name: "Banc 3D : terrain nu")
      valley, garden = [ "Banc 3D : la vallée", "Banc 3D : le jardin" ].map do |name|
        map = Map.create!(**place, name:, boundary:)
        ReliefBench::Design.new(map, land, by: designer).existing
        # The real import, fed by the invented land: the same files as anywhere.
        terrain = map.create_terrain!
        Relief::TerrainImport.new(terrain, provider: land).call
        abort "The terrain of « #{name} » is not ready: #{terrain.reload.error}" unless terrain.reload.ready?
        # As a LiDAR survey would state it (Relief::Tolerance).
        terrain.update!(metadata: terrain.metadata.merge("tolerance" => { "tolerance_m" => 0.10 }))
        map
      end
      garden.memberships.create!(user: editor, role: "editor")
      variants = ReliefBench::Design.new(garden, land, by: designer).garden(second_editor: editor)

      ids = { nowhere: nowhere.id, bare: bare.id, valley: valley.id, garden: garden.id, garden_variants: variants.map(&:id),
              accounts: { owner: designer.email_address, editor: editor.email_address } }
      path = Pathname(ENV.fetch("OUT") { Rails.root.join("tmp/relief_bench/ids.json") })
      FileUtils.mkdir_p(path.dirname)
      File.write(path, JSON.pretty_generate(ids))
      File.write(path.dirname.join("buildings.json"), JSON.generate(land.buildings_json))
      File.write(path.dirname.join("roads.json"), JSON.generate(land.roads_json))
      puts JSON.generate(ids)
    ensure
      ActiveJob::Base.queue_adapter = adapter
    end
  end
end
