require "test_helper"
require "test_helpers/mcp_test_helper"

# The person's AI reads the walk they compose for their client, and what the
# client answered on the land; never the link that opens it.
class McpClientWalkTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @michael = users(:michael)
    @michael.update!(admin: true)
    @owner = personal_token(@michael)
    @walk = ClientWalk.for(@map)
    view = { "center" => [ 4.9071, 50.3411 ], "zoom" => 19, "bearing" => 10, "pitch" => 55 }
    @walk.keep!({ "id" => "stopone1", "name" => "La terrasse", "sentence" => "D'où tu bois ton café.", "view" => view, "today" => true, "year" => 0, "season" => "winter" })
    @walk.keep!({ "id" => "stoptwo2", "name" => "Le verger", "sentence" => "", "view" => view.merge("center" => [ 4.909, 50.343 ]), "year" => 15, "season" => "summer", "compare" => true, "picture" => "data:image/jpeg;base64,AAAA" })
    @guest = ClientGuest.invite!(ClientChannel.for(@map), name: "Claire", email: "claire@example.org", by: @michael)
    @guest.update!(walk_token: "secret-walk-token-0123456789")
  end

  def answer(body, at) = @guest.client_channel.messages.create!(client_guest: @guest, body:, location: { "type" => "Point", "coordinates" => at })

  test "an admin's AI reads the stops, who has the walk and the answers at their place" do
    message = answer("Un banc ici ?", [ 4.9071, 50.3411 ])
    data, error = call_tool(@owner, "get_map", { map_id: @map.id })
    refute error, data
    walk = data["client_walk"]
    assert_equal [ { "number" => 1, "name" => "La terrasse", "says" => "D'où tu bois ton café.", "looks_at" => [ 4.9071, 50.3411 ], "shows" => { "today" => true } },
                   { "number" => 2, "name" => "Le verger", "looks_at" => [ 4.909, 50.343 ], "shows" => { "year" => 15, "season" => "summer" }, "before_after" => true } ], walk["stops"]
    assert_equal [ "Claire" ], walk["given_to"]
    assert_equal [ message.id, "Claire", "Un banc ici ?", 1, false ], walk["answers"].first.values_at("message_id", "client", "says", "near_stop", "answered")

    task, = Walks::Look.note!(@map, message, by: @michael, url: "https://example.org")
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_equal({ "task_id" => task.id, "done" => false }, data.dig("client_walk", "answers", 0, "to_see_on_the_land"))
  end

  test "the secret link, the e-mail and the small pictures stay out of it" do
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    told = data["client_walk"].to_json
    [ "secret-walk-token", "balade/", "claire@example.org", "base64" ].each { |secret| assert_not_includes told, secret }
  end

  test "nobody else is told of it, and a map without a walk says nothing" do
    @michael.update!(admin: false)
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_not data.key?("client_walk")

    @michael.update!(admin: true)
    @walk.update!(stops: [])
    data, = call_tool(@owner, "get_map", { map_id: @map.id })
    assert_not data.key?("client_walk")
  end
end
