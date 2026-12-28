# A past storm replayed on a commune's own land (Flood::Build): the rain that
# was measured, the water worked out hour by hour, and how close that comes
# to what was seen and measured then.
class TerritoryStorm < ApplicationRecord
  include BuiltInBackground

  # The land as it was; the same commune with hedges and ponds (Flood::Works);
  # with its landscape brought back to life; and the same with all the land
  # known around it, the neighbours' (Flood::Plan).
  SCENARIOS = %w[as_is planted regenerated neighbours].freeze
  validates :storm, presence: true, uniqueness: { scope: %i[territory_id scenario] }
  validates :scenario, inclusion: { in: SCENARIOS }

  def version = "#{Flood::Build::VERSION}-#{built_at.to_i}"

  # What the page and the AI are told. No measured value is in there
  # (Providers::RiverGauges says why): shares and gaps only.
  def state
    figures = built? ? { built_at: built_at.iso8601, **metadata.slice("from", "hours", "flooded_ha", "most", "surveyed_share", "check", "to_ask", "works", "change", "pilots", "attribution").symbolize_keys } : {}
    { **progress_state, **figures }.compact
  end

  # What a scenario plants, tile by tile, as the maquette's trees.
  def plants(tile) = piece("plants/#{tile}")

  # The water of one hour, or what else the pack holds (« top », « seen »,
  # « plan »: what goes where; « change »: the highest water against the
  # storm's own, Flood::Change).
  def sheet(name) = piece("sheet/#{name}")

  private
    def builder = TerritoryStormJob
end
