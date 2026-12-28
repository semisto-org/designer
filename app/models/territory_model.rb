# A commune's detailed model: the land at 1.5 m, every building under its own
# roof, every tree at its measured height (Maquette::Build). Built in the
# background when somebody of the team asks, then served as small tiles read
# out of one stored file, and rebuilt on demand.
class TerritoryModel < ApplicationRecord
  include BuiltInBackground

  # The commune's part of the survey, kept for updates and for the storms.
  has_one_attached :terrain
  has_one_attached :surface

  def version = "#{Maquette::TileFiles::VERSION}-#{built_at.to_i}"

  # What the page and the AI are told. A model being updated stays readable:
  # `built_at` says when the one shown was made.
  def state
    figures = built? ? { built_at: built_at.iso8601, buildings: metadata.dig("buildings", "count"), measured: metadata.dig("buildings", "measured"), trees: metadata.dig("trees", "count") } : {}
    { **progress_state, **figures }.compact
  end

  # The bytes of one tile, nil when the model has nothing there.
  def tile(kind, z, x, y) = piece("#{kind}/#{z}/#{x}/#{y}")

  private
    def builder = TerritoryModelJob
end
