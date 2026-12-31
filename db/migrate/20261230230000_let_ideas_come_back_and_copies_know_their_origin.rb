# `map_variants.deleted_at`: an idea thrown away in the 3D view stays aside
# with the elements that went with it, and can be taken back for 30 days
# (MapVariant::Thrown). `taken_back`: it went with « Annuler » right after it
# was begun: only « Rétablir » brings it back, it is not one of those offered.
# `map_features.origin_id`: a copy in another idea knows the element it was
# first made from, so that two ideas are compared by what things are and not
# by where they stand. Null for all that was drawn or copied before: nobody
# knows, and nothing is guessed. No foreign key: the first one may be erased,
# its number still names the family.
class LetIdeasComeBackAndCopiesKnowTheirOrigin < ActiveRecord::Migration[8.1]
  def change
    add_column :map_variants, :deleted_at, :datetime
    add_column :map_variants, :taken_back, :boolean, default: false, null: false
    add_column :map_features, :origin_id, :bigint
  end
end
