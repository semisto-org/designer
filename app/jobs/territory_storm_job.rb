# Replays a past storm on a commune's land (Flood::Build).
class TerritoryStormJob < TerritoryBuildJob
  HOPELESS = [ Flood::Build::Failure, Flood::Engine::Missing ].freeze

  def self.resume = resume_silent(TerritoryStorm)

  private
    def build(storm) = Flood::Build.new(storm).call
end
