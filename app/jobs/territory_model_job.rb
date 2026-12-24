# Builds a commune's detailed model (Maquette::Build).
class TerritoryModelJob < TerritoryBuildJob
  HOPELESS = [ Maquette::Build::Failure, Maquette::Settings::Unavailable ].freeze

  def self.resume = resume_silent(TerritoryModel)

  private
    def build(model) = Maquette::Build.new(model).call
end
