require "test_helper"

class MapInfoTest < ActiveSupport::TestCase
  setup { @map = maps(:ahinvaux) }

  test "a map without a point gives no directions" do
    @map.update_columns(center: nil, boundary: nil)
    info = MapInfo.new(@map.reload, editor: true)
    assert_nil info.point
    assert_nil info.directions_url
  end

  test "people without a name are skipped, blank fields left out" do
    @map.update_columns(project: { "who" => { "people" => [ { "name" => "Ana", "role" => "", "phone" => "" }, { "role" => "lead" } ] } })
    assert_equal [ { name: "Ana" } ], MapInfo.new(@map.reload, editor: true).people
  end

  test "for the AI: the address, the way there and the names, never the contacts" do
    @map.update!(address: "Yvoir", project: { "who" => { "people" => [ { "name" => "Chris", "role" => "lead", "phone" => "0470", "email" => "c@example.org" } ] } })
    data = MapInfo.new(@map, editor: true).as_mcp(origin: "https://terranova.semisto.org")
    assert_equal "Yvoir", data[:address]
    assert_equal "https://terranova.semisto.org/maps/#{@map.id}/info", data[:url]
    assert_equal [ { name: "Chris", role: "lead" } ], data[:people]
    refute_includes data.to_json, "0470"
  end
end
