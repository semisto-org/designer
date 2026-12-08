# A plant grown in a pot on the land and taken indoors for the winter
# (Eric, December 2026: « le basilic est en pot et rentre l'hiver »). Its
# cold limit does not make it « à risque » in the climate check: the risk
# is handled by bringing it in, and a frost forecast says so instead
# (« À rentrer : basilic », Climate::ForecastReport, FrostPush).
#
# `properties.potted` is true or absent.
module MapFeature::Potted
  extend ActiveSupport::Concern

  KIND = "plant"
  SQL = "(map_features.properties->>'potted') = 'true'"
  NOT_SQL = "COALESCE(map_features.properties->>'potted', '') <> 'true'"

  included do
    scope :potted, -> { where(kind: KIND).where(SQL) }
    scope :not_potted, -> { where(NOT_SQL) }
    before_validation :normalize_potted, if: -> { kind == KIND }
  end

  def potted? = kind == KIND && properties["potted"] == true

  private
    def normalize_potted
      return unless properties.key?("potted")
      props = properties.dup
      if [ true, "true" ].include?(props["potted"]) then props["potted"] = true
      else props.delete("potted")
      end
      self.properties = props
    end
end
