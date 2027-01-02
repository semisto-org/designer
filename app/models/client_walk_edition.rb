# What the clients of a project see of their walk: a frozen copy
# (Walks::Snapshot) and its rasters (Walks::Rasters). It is made when the
# person looks at the walk as their client will; giving it changes nothing in
# it (`share!`), so that what was looked at is what is given.
class ClientWalkEdition < ApplicationRecord
  FILES = %w[grid surface landcover texture].freeze

  belongs_to :client_walk
  has_one_attached :grid
  has_one_attached :surface
  has_one_attached :landcover
  has_one_attached :texture

  scope :shared, -> { where.not(shared_at: nil) }

  # exaggeration: how much the person's view raises the relief, the heights their stops were kept with.
  def self.freeze!(walk, exaggeration: nil)
    rasters = Walks::Rasters.new(walk.map.terrain)
    snapshot = Walks::Snapshot.new(walk.map, stops: walk.stops, terrain: rasters.geometry, exaggeration:).build
    transaction do
      # One is being looked at, one is given: never more.
      walk.editions.where(shared_at: nil).destroy_all
      walk.editions.create!(snapshot:, **rasters.files)
    end
  end

  def shared? = shared_at.present?
  def stops = snapshot["stops"]

  # Given to whoever has a link, in place of the one before it.
  def share!
    transaction do
      update!(shared_at: Time.current)
      client_walk.editions.where.not(id:).destroy_all
    end
  end

  def file(kind) = (public_send(kind) if FILES.include?(kind.to_s)).then { _1 if _1&.attached? }

  # What the page draws first; what stands around the land is asked for after it (`around`).
  def as_page = snapshot.except("around")
  def around(kind) = snapshot.dig("around", kind)
end
