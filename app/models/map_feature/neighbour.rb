# A tree « chez le voisin » (Eric at Barsy, December 2026: the neighbour's
# copper beech and robinia were counted in the palette): it shades the land,
# shows in the 3D view and in the views from a point, but it is not part of
# the project, so the palette, the plant counts, the budget and the nursery
# order leave it out.
#
# A plant or an existing tree is a neighbour's when it stands more than
# TOLERANCE_M outside the map's boundary (Michael's choice: nobody has to
# think of it), unless its sheet says otherwise: `neighbour: true` for one
# inside the boundary (a shared hedge), `neighbour: false` for one just
# outside that is the project's after all (planted over the line).
#
# Existing trees also name their species from the catalogue (`species_id`,
# Eric: « un arbre existant n'a qu'un champ texte »): the palette then puts
# them on that species' row, and the 3D view can draw them as such.
module MapFeature::Neighbour
  extend ActiveSupport::Concern

  KINDS = %w[plant existing_tree].freeze
  EXISTING_TREE = "existing_tree"
  # GPS and hand placement are not exact: a tree a metre over the line is still ours.
  TOLERANCE_M = 1.0

  # SQL test, true for a neighbour's tree, on a row of map_features aliased `table`.
  def self.sql(table = "map_features")
    <<~SQL.squish
      (CASE WHEN #{table}.properties->>'neighbour' = 'true' THEN true
            WHEN #{table}.properties->>'neighbour' = 'false' THEN false
            WHEN #{table}.kind NOT IN ('plant', 'existing_tree') THEN false
            ELSE EXISTS (SELECT 1 FROM maps neighbour_map
                         WHERE neighbour_map.id = #{table}.map_id AND neighbour_map.boundary IS NOT NULL
                           AND NOT ST_DWithin(neighbour_map.boundary::geography, #{table}.geometry::geography, #{TOLERANCE_M}))
       END)
    SQL
  end

  # The test as fixed SQL, for map_features itself and for the alias `f`
  # (constants, so no query builds it from a value).
  SQL = sql.freeze
  SQL_F = sql("f").freeze

  included do
    scope :of_the_project, -> { where("NOT #{MapFeature::Neighbour::SQL}") }
    scope :at_the_neighbours, -> { where(MapFeature::Neighbour::SQL) }

    before_validation :normalize_neighbour_properties, if: -> { KINDS.include?(kind) }
    validate :validate_tree_species, if: -> { kind == EXISTING_TREE }
  end

  class_methods do
    # Ids of the neighbour's trees among these features (one query).
    def neighbour_ids(features)
      ids = Array(features).select { |f| KINDS.include?(f.kind) }.map(&:id)
      return Set.new if ids.empty?
      unscoped.where(id: ids).where(MapFeature::Neighbour::SQL).pluck(:id).to_set
    end
  end

  def neighbour?
    return false unless KINDS.include?(kind)
    return properties["neighbour"] if [ true, false ].include?(properties["neighbour"])
    return false unless persisted?
    self.class.unscoped.where(id:).where(MapFeature::Neighbour::SQL).exists?
  end

  # The catalogue species an existing tree is linked to, if any.
  def tree_species_id
    value = properties["species_id"]
    value.to_s.match?(/\A\d+\z/) ? value.to_i : nil
  end

  private
    def normalize_neighbour_properties
      props = properties.dup
      case props["neighbour"]
      when true, "true" then props["neighbour"] = true
      when false, "false" then props["neighbour"] = false
      else props.delete("neighbour")
      end
      if kind == EXISTING_TREE
        if props["species_id"].to_s.match?(/\A\d+\z/) then props["species_id"] = props["species_id"].to_i
        else props.delete("species_id")
        end
      end
      self.properties = props
    end

    def validate_tree_species
      id = tree_species_id
      errors.add(:properties, :invalid) if id && !PlantSpecies.exists?(id)
    end
end
