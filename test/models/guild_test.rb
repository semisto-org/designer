require "test_helper"

class GuildTest < ActiveSupport::TestCase
  CASES = JSON.parse(Rails.root.join("test/fixtures/files/guild_cases.json").read)

  test "the server reads a guild as the 3D does" do
    travel_to Date.new(2026, 12, 31) do
      CASES.each do |one|
        growing = one["growing"].deep_symbolize_keys
        guild = Guild.new(maps(:ahinvaux), lng: one["point"].first, lat: one["point"].last, growing:, fixes: ->(id) { one["feeds"].include?(id) })
        assert_equal one["expected"]["ids"], guild.ids.sort, one["name"]
        assert_equal one["expected"]["missing"], guild.missing, one["name"]
        one["expected"]["bare"].each { |year, share| assert_in_delta share, guild.bare[year.to_i], 0.04, "#{one["name"]}, year #{year}" }
      end
    end
  end
end
