# The flat piece of land the pictures of the element library are taken on
# (script/element_pictures.mjs): a map of the dev user, with what grows on it
# already, since hedges and trees are grown by the server. Writes its id to
# tmp/element_pictures.json. Development only.
namespace :elements do
  desc "Make the map the element library's pictures are taken on"
  task gallery: :environment do
    abort "Development only" unless Rails.env.development?

    require Rails.root.join("test/test_helpers/synthetic_terrain_helper")
    extend SyntheticTerrainHelper

    lng, lat = 4.9, 50.34
    metre = [ 1 / (111_320 * Math.cos(lat * Math::PI / 180)), 1 / 111_320.0 ]
    at = ->(x, y) { [ lng + x * metre[0], lat + y * metre[1] ] }
    owner = User.find_or_create_by!(email_address: ENV.fetch("DEV_EMAIL", "dev@semisto.org"))
    name = "Element pictures"
    Map.where(owner:, name:).destroy_all
    ring = [ [ -70, -50 ], [ 70, -50 ], [ 70, 50 ], [ -70, 50 ], [ -70, -50 ] ].map { |x, y| at.(x, y) }
    map = Map.create!(name:, owner:, boundary: { "type" => "Polygon", "coordinates" => [ ring ] })
    synthetic_terrain(map, cell_size_m: 0.5, margin_m: 10) do |x, y|
      # Flat, but for a hillside to the south-west: steps, terraces and swales belong on a slope.
      x < -27 && y < 0 ? 100 + (y + 35).clamp(0, 25) * 0.3 : 100
    end

    planted_on = 9.years.ago.to_date.iso8601
    grown = {
      "existing_tree" => { "type" => "Point", "coordinates" => at.(-50, 25) },
      "existing_hedge" => nil, "hedge" => nil, "windbreak" => nil, "hedge_bank" => nil
    }
    grown.each_with_index do |(kind, geometry), i|
      x = -50 + i * 25
      geometry ||= { "type" => "LineString", "coordinates" => [ at.(x - 6, 24), at.(x + 6, 27) ] }
      spec = MapElements.find(kind)
      map.features.create!(layer: spec.layer, kind:, geometry:, properties: spec.defaults.merge("planted_on" => planted_on), status: "active")
    end
    Rails.root.join("tmp/element_pictures.json").write(JSON.generate(map: map.id, lng:, lat:))
    puts "Map #{map.id}. Now: node script/element_pictures.mjs"
  end
end
