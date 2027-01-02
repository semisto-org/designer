# An idea thrown away in the 3D view (relief/ideas) goes aside with its own
# elements, for as long as an element stays in the trash: « Annuler » or the
# menu of the ideas brings it back whole, the same ids. Aside, it is nowhere
# (default scope). What had been deleted in it before is not of the lot: the
# elements that went with it have the very moment it was thrown away.
module MapVariant::Thrown
  extend ActiveSupport::Concern

  KEEP_FOR = MapFeature::Trash::KEEP_FOR

  included do
    default_scope { where(deleted_at: nil) }
    scope :thrown, -> { unscope(where: :deleted_at).where.not(deleted_at: nil) }
    # Those that can be taken back from the menu of the ideas, the last first.
    scope :offered, -> { thrown.where(taken_back: false, deleted_at: KEEP_FOR.ago..).reorder(deleted_at: :desc) }
  end

  class_methods do
    # Its elements are erased by MapFeature.purge_trash, the same night.
    def purge_thrown(before: KEEP_FOR.ago) = thrown.where(deleted_at: ...before).delete_all
  end

  def thrown? = deleted_at.present?

  # The ids of the elements that went with it. `taken_back`: never wanted, its
  # beginning was undone: it is not offered again.
  def throw!(by: nil, taken_back: false)
    transaction do
      own = features.order(:id).to_a
      # To the microsecond, as the database keeps it: read back, it is the same moment.
      at = Time.current.round(6)
      TiedTasks.withdraw_all!(own, by:)
      own.each { |feature| feature.trash!(by:, at:) }
      kept = retained?
      update!(deleted_at: at, retained: false, taken_back:)
      retain_another if kept
      own.map(&:id)
    end
  end

  # The elements that went with it, there again. `retained`: it was the plan,
  # and is again (« Annuler »); taken back later on, it lets the plan be.
  def bring_back!(by: nil, retained: false)
    transaction do
      own = MapFeature.trashed.where(variant_id: id, deleted_at:).order(:id).to_a
      update!(deleted_at: nil, taken_back: false)
      own.each { |feature| feature.restore!(by:) }
      TiedTasks.bring_all_back!(own)
      retain! if retained || map.variants.retained.none?
      own
    end
  end
end
