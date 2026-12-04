# « Informations », a view of the project (Chris, 4 December 2026: « where is
# this place again? »): the place itself (address, area, parcels, where it
# lies in its region, how to get there) and the people behind the project,
# read from the « Qui » section of the project sheet.
#
# Contacts (phones, e-mails) are personal data of the sheet: only the people
# who write it (owner and editors) read them, as on the sheet itself
# (Maps::ProjectsController). Viewers get names and roles; the AI (get_map)
# never gets contacts. This view is never part of a public link.
class MapInfo
  # Degrees: about 500 m, plenty for a region drawn a few centimetres wide.
  REGION_SIMPLIFY = 0.005
  # Degrees: about 1 cm.
  PRECISION = 7

  def initialize(map, editor:)
    @map = map
    @editor = editor
  end

  # Longitude and latitude to go to: the point the map was placed on, else
  # the middle of its outline. Nil for a map with neither.
  def point
    @point ||= begin
      p = @map.center || @map.boundary&.centroid
      p && [ p.x.round(PRECISION), p.y.round(PRECISION) ]
    end
  end

  # Turn-by-turn directions to the place, from wherever the person stands
  # (OpenStreetMap, as for the works of a territory: no vendor, no account).
  def directions_url
    return nil unless point
    lng, lat = point
    "https://www.openstreetmap.org/directions?to=#{lat}%2C#{lng}#map=16/#{lat}/#{lng}"
  end

  def people
    rows = Array(sheet.dig("who", "people"))
    rows.filter_map do |row|
      next unless row.is_a?(Hash) && row["name"].present?
      person = { name: row["name"], role: row["role"].presence, note: row["note"].presence }
      person.merge!(phone: row["phone"].presence, email: row["email"].presence) if @editor
      person.compact
    end
  end

  # The region's outline, light, to place the dot in it. Nil for a map of
  # the pan-European base (no outline).
  def region_outline
    region = @map.region
    return nil unless region&.outline

    json = Region.where(id: region.id).pick(Arel.sql("ST_AsGeoJSON(ST_SimplifyPreserveTopology(outline, #{REGION_SIMPLIFY}), 4)"))
    json && JSON.parse(json)
  end

  # What the public view keeps quiet (« Publier »), so an editor knows this
  # address does not travel with the public link. Editors only.
  def public_view
    return nil unless @editor
    publication = @map.publication
    return nil unless publication&.live?
    { hidesAddress: publication.options["hide_address"] == true, hidesPlace: publication.place_hidden? }
  end

  def as_inertia
    {
      name: @map.name, address: @map.address.presence, areaM2: @map.area_m2&.to_f,
      parcels: Array(@map.parcels), point:, directionsUrl: directions_url,
      boundary: @map.geometry_geojson(:boundary),
      region: { name: @map.region&.name, outline: region_outline },
      people:, profile: sheet.dig("who", "profile").presence,
      owner: @map.owner.display_name, team: @map.organization&.name,
      createdAt: @map.created_at&.iso8601,
      placeOwners: @map.memberships.where(place_owner: true).includes(:user).order(:created_at).map { _1.user.display_name },
      publicView: public_view
    }
  end

  # For the AI (get_map): where the place is and how to get there, the
  # people by name and role, never their contacts.
  def as_mcp(origin:)
    {
      address: @map.address.presence, point:, directions_url: directions_url,
      people: MapInfo.new(@map, editor: false).people,
      url: "#{origin}/maps/#{@map.id}/info"
    }.compact
  end

  private
    def sheet = @sheet ||= @map.project_sheet.to_h
end
