# The public, read-only view of a map: what the owner chose to show, frozen
# at publication time (the snapshot), served without an account at
# /p/:token until unpublished. Publishing again takes a new snapshot at the
# same address.
#
# A map has up to two publications (`kind`): the public view, which its
# people share freely, and the client deliverable (« Livrable client », Pro
# and Team plans), the whole project file of a design office's client: the
# same kind of snapshot of the plan, at a private link (/livrable/:token),
# plus the documents, photos, videos and soil analyses the team marks
# `in_deliverable`. Those are read live, so a file marked today is there
# today; the plan changes for the client only when the team publishes again.
class MapPublication < ApplicationRecord
  TOKEN_PATTERN = /[a-z0-9][a-z0-9-]{8,80}/
  KINDS = %w[public deliverable].freeze

  belongs_to :map
  belongs_to :published_by, class_name: "User", optional: true
  # Who came through this view: the accounts it brought (users.source_publication_id)
  # and the trials started from it (« Et chez toi ? »).
  has_many :sourced_users, class_name: "User", foreign_key: :source_publication_id, inverse_of: :source_publication, dependent: :nullify
  has_many :trials, class_name: "MapTrial", foreign_key: :source_publication_id, inverse_of: :source_publication, dependent: :nullify

  # The link preview (og:image): the garden in year 15, painted in the
  # owner's browser after each publication (collab/preview.ts) and served at
  # /p/:token/preview.png. Terranova's own file: not counted in storage.
  has_one_attached :preview_image
  PREVIEW_MAX_BYTES = 4.megabytes

  validates :kind, inclusion: { in: KINDS }
  validates :title, presence: true, length: { maximum: 120 }
  validates :description, length: { maximum: 2_000 }
  validates :token, presence: true, uniqueness: true, format: { with: /\A#{TOKEN_PATTERN}\z/ }

  before_validation { self.token ||= self.class.generate_token(title) }

  def self.generate_token(title)
    base = title.to_s.parameterize.first(32).sub(/-+\z/, "").presence || "carte"
    "#{base}-#{SecureRandom.alphanumeric(14).downcase}"
  end

  scope :public_views, -> { where(kind: "public") }
  scope :deliverables, -> { where(kind: "deliverable") }

  # What a deliverable shows by default that a public view hides: the client
  # reads their own project, address, names and plan to come included. The
  # team's notes stay out unless asked; networks stay hidden by default.
  DELIVERABLE_DEFAULTS = {
    "hide_address" => false, "show_zone_names" => true, "show_planned" => true, "show_sectors" => true
  }.freeze

  # Which layers a publication shows and which private things it hides.
  # Unknown keys are dropped; privacy flags default to hiding (a deliverable
  # starts from DELIVERABLE_DEFAULTS instead, and never enters the gallery).
  def self.normalize_options(raw, map, kind: "public")
    raw = (raw.respond_to?(:to_unsafe_h) ? raw.to_unsafe_h : raw.to_h).stringify_keys
    deliverable = kind == "deliverable"
    flag = lambda do |key, default|
      default = DELIVERABLE_DEFAULTS.fetch(key, default) if deliverable
      raw.key?(key) ? ActiveModel::Type::Boolean.new.cast(raw[key]) == true : default
    end
    options = {
      "feature_layers" => raw.key?("feature_layers") ? Array(raw["feature_layers"]).map(&:to_s) & MapFeature::LAYERS : MapFeature::LAYERS - %w[networks],
      "region_layers" => Array(raw["region_layers"]).map(&:to_s) & map.region.catalogue.enabled.pluck(:key),
      "hide_networks" => flag.call("hide_networks", true),
      "hide_address" => flag.call("hide_address", true),
      # The place itself veiled (Eric, 3 December 2026): no address, town or
      # region, no photo or region layer under the plan, no 3D of the real
      # relief, and every coordinate moved some kilometres sideways, so a
      # private garden can be shown without saying where it is.
      "hide_place" => flag.call("hide_place", false),
      "show_notes" => flag.call("show_notes", false),
      # Zone and path names often carry the designer's own notes: off unless asked.
      "show_zone_names" => flag.call("show_zone_names", false),
      # What is still a project (buildings to come, plants not planted yet):
      # off, the map shows the land as it is today, unless the owner asks.
      "show_planned" => flag.call("show_planned", false),
      # With the project shown, the plants not in the ground yet stay
      # anonymous: their strata-coloured circles without number nor species,
      # and nothing of them in the palette or the harvest calendar. For a
      # pre-design handed over before the planting plan is drawn
      # (Michael, 2026-12-02).
      "hide_planned_species" => flag.call("hide_planned_species", false),
      # The newest drone view (« Vues drone »), off unless the owner asks.
      "show_aerial_view" => flag.call("show_aerial_view", false),
      # The sector analysis around the terrain (sun, winds, views…), to present the design.
      "show_sectors" => flag.call("show_sectors", false),
      # The years bar and the garden growing on arrival. A planting plan
      # for a commune is read as it is: the owner can turn it off.
      "show_growth" => flag.call("show_growth", true),
      # The owner's consent to « Carnets ouverts » on the public site.
      "in_gallery" => flag.call("in_gallery", false),
      # Which variants of the project it shows (MapVariant ids, the first
      # one on arrival; the visitor switches between them). Empty follows the
      # one retained when publishing. Only variants of this map.
      "variant_ids" => variant_option(raw["variant_ids"], map)
    }
    options["in_gallery"] = false if deliverable
    options
  end

  def self.variant_option(value, map)
    ids = Array(value).map { _1.to_s.strip }.select { _1.match?(/\A\d+\z/) }.map(&:to_i).uniq
    return [] if ids.empty?
    known = map.variants.where(id: ids).pluck(:id)
    ids & known
  end

  # The variants whose project the snapshot shows, in their order (the first
  # on arrival); empty without variants. Those deleted since are left out.
  def shown_variants
    ids = Array(snapshot["variant_ids"])
    return [] if ids.empty?
    found = map.variants.where(id: ids).index_by(&:id)
    ids.filter_map { found[_1] }
  end

  # Creates the publication or refreshes it (new snapshot, same address).
  def self.publish!(map, by:, title: nil, description: nil, options: nil, kind: "public")
    raise ArgumentError, "unknown publication kind #{kind}" unless KINDS.include?(kind)
    publication = kind == "deliverable" ? (map.deliverable || map.build_deliverable(version: 0)) : (map.publication || map.build_publication(version: 0))
    publication.title = title.presence || publication.title.presence || map.name
    publication.description = description unless description.nil?
    publication.options = normalize_options(options || publication.options.presence, map, kind:)
    publication.snapshot = Collab::PublicSnapshot.new(map, publication.options).build
    publication.version += 1
    publication.published_at = Time.current
    publication.unpublished_at = nil
    publication.published_by = by
    publication.save!
    # The old preview may show layers this snapshot no longer does.
    publication.preview_image.purge_later if publication.preview_image.attached?
    # Visitors of the 3D view should not wait on OpenStreetMap.
    BuildingsWarmJob.perform_later(map) if publication.relief?
    publication
  end

  def live? = unpublished_at.nil? && map.archived_at.nil?
  def deliverable? = kind == "deliverable"

  # « Carnets ouverts »: live publications whose owner offered them…
  scope :offered_to_gallery, -> {
    public_views.joins(:map).where(unpublished_at: nil, maps: { archived_at: nil }).where("map_publications.options ->> 'in_gallery' = 'true'")
  }
  # …and that Semisto chose to show, in its order.
  scope :in_gallery, -> { offered_to_gallery.where.not(gallery_position: nil).order(:gallery_position, :id) }

  # The map the features page visits: the one Semisto chose, else the first
  # of the gallery. Nil until a publication is in the gallery.
  def self.site_tour
    in_gallery.where(site_tour: true).first || in_gallery.first
  end

  def offered_to_gallery? = !deliverable? && options["in_gallery"] == true

  # Semisto's choice: shown at the end of the gallery, or taken out of it.
  def choose_for_gallery!
    update!(gallery_position: (self.class.maximum(:gallery_position) || 0) + 1)
  end

  def remove_from_gallery!
    update!(gallery_position: nil, site_tour: false)
  end

  def choose_for_tour!
    transaction do
      self.class.where(site_tour: true).where.not(id:).update_all(site_tour: false)
      update!(site_tour: true, gallery_position: gallery_position || (self.class.maximum(:gallery_position) || 0) + 1)
    end
  end

  # A card of the gallery: the painted preview, the place in a few words and
  # how old the garden is. Built from the snapshot, like the public page.
  def as_gallery_card
    data = snapshot.fetch("map")
    growth = snapshot["growth"] || {}
    {
      token:, title:, path: public_path, previewPath: preview_path,
      regionName: data.dig("region", "name"), locality:, areaM2: data["area_m2"], boundary: data["boundary"],
      origin: growth["origin"], today: growth["today"],
      plants: Array(growth["plants"]).size + Array(growth["patches"]).sum { |patch| Array(patch["lines"]).sum { |line| line["quantity"].to_i } }
    }
  end

  def unpublish!
    update!(unpublished_at: Time.current)
  end

  # A fresh, unguessable address: the old one stops working at once.
  def renew_address!
    update!(token: self.class.generate_token(title))
  end

  # The map changed since the snapshot was taken.
  def stale?
    live? && map.updated_at > published_at
  end

  def features
    list = snapshot.fetch("features", [])
    options["show_planned"] == true ? list : with_planting_dates(list)
  end

  # Region layers to draw: those chosen at publication, still enabled, and
  # (defense in depth) never a sensitive one while networks are hidden.
  def region_layers
    layers = map.region.catalogue.enabled.where(key: snapshot.fetch("region_layer_keys", [])).to_a
    layers = layers.reject { |layer| Collab::PublicSnapshot.sensitive_region_layer?(layer) } if options["hide_networks"]
    covered_photos(layers)
  end

  # A partial flight (Wallonia's summer 2022 and 2025…) chosen as the base
  # but with no photo over the map would leave the visitor on a white page:
  # the region's default photo stands in for it.
  def covered_photos(layers)
    return layers unless layers.any?(&:partial_coverage?)
    uncovered = PhotoArchive::Coverage.uncovered(map)
    return layers if uncovered.empty?
    kept = layers.reject { |layer| uncovered.include?(layer.key) }
    if layers.any? { |layer| layer.base? && uncovered.include?(layer.key) } && kept.none?(&:base?)
      fallback = PhotoArchive.layers(map.region).find(&:default?)
      kept.unshift(fallback) if fallback
    end
    kept
  end

  def region_layer(key) = region_layers.find { |layer| layer.key == key }

  # The drone view frozen at publication, while it still exists and the
  # owner still shows it.
  def aerial_view
    id = snapshot["aerial_view_id"]
    id && options["show_aerial_view"] ? map.aerial_views.ready.find_by(id:) : nil
  end

  # Where the snapshot's own files are served (tiles, drone view, 3D):
  # the same routes for both kinds.
  def public_path = "/p/#{token}"

  # The page a visitor opens: the public view, or the client's deliverable.
  def page_path = deliverable? ? "/livrable/#{token}" : public_path

  # The link preview's address, versioned so that a new snapshot is fetched
  # again by the networks that cache images.
  def preview_path = preview_image.attached? ? "#{public_path}/preview.png?v=#{version}" : nil

  # The town of the published address (« 5530 Yvoir » → « Yvoir »), only when
  # the owner shows the address.
  def locality
    address = snapshot.dig("map", "address").to_s
    return nil if address.blank?
    address.split(",").last.to_s.sub(/\A\s*(?:[A-Z]{1,2}-?)?\d{4,5}\s*/, "").strip.presence
  end

  def as_inertia
    {
      kind:, title:, description:, version:, publishedAt: published_at.iso8601, token:, path: page_path,
      live: live?, stale: stale?, options:, previewPath: preview_path,
      # « 31 personnes ont regardé ton jardin, 2 ont commencé le leur ».
      views: views_count, gardensStarted: sourced_users.count
    }
  end

  # What the public page receives. Built from the snapshot only (plus the
  # region's layer catalogue): never from the live map.
  def as_public
    data = snapshot.fetch("map")
    {
      token:, title:, description:, version:, publishedAt: published_at.iso8601,
      map: {
        areaM2: data["area_m2"], stage: data["stage"], boundary: data["boundary"], center: data["center"],
        zoom: data["zoom"], bbox: data["bbox"], address: data["address"], parcels: data["parcels"],
        regionName: data.dig("region", "name"), locality:
      },
      placeHidden: place_hidden?,
      growth: snapshot["growth"],
      showGrowth: options.fetch("show_growth", true) != false,
      sectors: snapshot["sectors"],
      # Several variants: the visitor switches between them (first on arrival).
      variants: snapshot["variants"],
      features: { type: "FeatureCollection", features: features },
      layers: region_layers.map { |layer| public_layer(layer) },
      aerialView: aerial_view&.as_inertia(archive_url: "#{public_path}/aerial-view"),
      reliefPath: relief? ? "#{public_path}/3d" : nil
    }
  end

  # The simplified 3D view (rain, night, shade, a walk or a drive): when the
  # terrain's relief is imported, on every plan.
  def relief?
    return false if place_hidden?
    map.terrain&.ready? || false
  end

  def place_hidden? = options["hide_place"] == true

  private
    # Snapshots taken before 2026-12-04 without the project left out the
    # planting date of the plants they show, so that « Aujourd'hui » read
    # them all as still to plant. Every one of them is in the ground (a
    # plant to plant never leaves without the project): its date comes back
    # from the published growth, else the garden's first planting.
    def with_planting_dates(list)
      growth = snapshot["growth"] || {}
      dates = Array(growth["plants"]).to_h { |plant| [ plant["id"], plant["plantedOn"] ] }
      fallback = growth["origin"].presence || published_at&.to_date&.iso8601 || Date.current.iso8601
      list.map do |feature|
        properties = feature["properties"] || {}
        next feature unless properties["kind"] == "plant" && properties["layer"] == "plants" && !properties["planted_on"].is_a?(String)
        feature.merge("properties" => properties.merge("planted_on" => dates[properties["id"]].presence || fallback))
      end
    end

    def public_layer(layer)
      {
        key: layer.key, name: layer.name, group: layer.group_name, category: layer.category,
        attribution: layer.attribution, opacity: layer.opacity, legend: layer.legend, legendUrl: layer.legend_url,
        minZoom: layer.min_zoom, maxZoom: layer.max_zoom,
        tiles: "#{public_path}/tiles/#{layer.key}/{z}/{x}/{y}"
      }
    end
end
