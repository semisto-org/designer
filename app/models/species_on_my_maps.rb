# A species against the person's own maps, for its page in the catalogue:
# the maps it can be added to, and whether it suits one of them (PlantFit),
# the one asked for or else the last one they worked on.
class SpeciesOnMyMaps
  EDITOR_ROLES = %w[owner editor].freeze

  def initialize(species, user, map_id: nil)
    @species = species
    @user = user
    @map_id = map_id.presence&.to_i
  end

  # The maps they can change, last touched first (one beyond their plan is
  # read-only and left out).
  def maps_json
    in_palette = PaletteItem.active.where(species_id: @species.id, map_id: maps.map(&:id)).distinct.pluck(:map_id).to_set
    maps.select { editable_ids.include?(_1.id) && !_1.read_only_by_plan? }.map { |map| { id: map.id, name: map.name, inPalette: in_palette.include?(map.id) } }
  end

  # nil without a map.
  def fit_json
    map = maps.find { _1.id == @map_id } || maps.first
    return nil unless map
    site = PlantFit::Site.new(map)
    {
      map: { id: map.id, name: map.name },
      maps: maps.map { |m| { id: m.id, name: m.name } },
      excludedBy: site.excluded_by(@species),
      **site.fit(@species).as_json
    }
  end

  private
    def maps = @maps ||= @user.openable_maps.order(updated_at: :desc).to_a

    def editable_ids
      @editable_ids ||= begin
        shared = @user.map_memberships.where(role: EDITOR_ROLES).pluck(:map_id)
        teams = @user.organization_memberships.pluck(:organization_id).to_set
        (shared + maps.select { _1.owner_id == @user.id || teams.include?(_1.organization_id) }.map(&:id)).to_set
      end
    end
end
