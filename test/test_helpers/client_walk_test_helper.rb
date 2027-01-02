require_relative "relief_test_helper"
require_relative "billing_test_helper"
require_relative "client_channel_test_helper"

# « La balade »: a small map with its relief, an admin, stops to keep on it.
module ClientWalkTestHelper
  include ReliefTestHelper
  include BillingTestHelper
  include ClientChannelTestHelper

  # A real picture, with what a camera writes in it.
  PICTURE = File.binread(Rails.root.join("test/fixtures/files/terrain_gps.jpg")).freeze

  # The map of an admin with the stroke hand, its relief imported.
  def walking_map(owner: users(:michael))
    configure_relief_region
    owner.update!(admin: true)
    map = small_map(owner:)
    stub_spw
    stub_request(:get, %r{#{Regexp.escape(ReliefTestHelper::ORTHO)}/export}).to_return(status: 200, body: PICTURE, headers: { "Content-Type" => "image/jpeg" })
    Relief::TerrainImport.new(map.create_terrain!, provider: instant_provider).call
    stub_request(:any, /overpass/).to_return(status: 200, body: { elements: [] }.to_json)
    map.reload
  end

  def stop(id = "halte1", **rest)
    { "id" => id, "name" => "La mare", "sentence" => "Ici, l'eau reste.", "year" => 5, "season" => "summer", "today" => false, "compare" => true,
      "view" => { "center" => [ 4.9001, 50.3401 ], "zoom" => 19.2, "bearing" => 12.0, "pitch" => 55.0 } }.merge(rest.stringify_keys)
  end

  # A walk given to a client: [ guest, edition ].
  def given_walk(map, stops: [ stop ], guest: invite_client(map))
    walk = ClientWalk.for(map)
    stops.each { walk.keep!(_1) }
    edition = ClientWalkEdition.freeze!(walk)
    edition.share!
    guest.open_walk!
    [ guest.reload, edition ]
  end
end
