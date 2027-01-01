# Several elements arranged in one gesture in the 3D view (relief/repair): a
# pond carried with the ditch that leaves it, a guild slid uphill, a patch
# duplicated, the same taken back. Everything is saved, or nothing.
#
# Each change says what it does:
#   save     { id, lock_version, feature: { geometry, properties, … }, keep_links,
#            items, items_were }  `items` is the whole composition of a patch
#            ([{ species_id, variety_id, strata, density, count, position }]);
#            `items_were` the one it was changed from: its sheet saves each line
#            by itself, which the lock of the patch does not see
#   create   { key, feature, copy_of, twin, items }  `key` names the new element
#            in the answer; `copy_of` brings the composition of the patch copied,
#            and with `twin` the copy is the same thing in another idea
#            (MapFeature#first_origin_id); `items` one of its own, which wins over the copied one. One
#            that names another (the pond a ditch leaves) may name an element
#            created before it in the same gesture, by its key
#   trash    { id, lock_version }
#   restore  { id }
# A lock_version left out saves whatever the element became meanwhile.
#
# What an AI proposed (a draft) goes the same way: accepted, its status is
# saved « active »; taken off the land, it is refused rather than thrown in
# the bin, and the AI can read that it was; brought back, it is a proposal
# again.
#
# When someone changed one of these elements since, nothing is saved and
# Conflict says which, how, and who: the person settles it on the land.
#
# `token` is the gesture's own: sent again after a lost answer, or by a
# browser that kept it while the network was down, it is done once
# (IdempotentRequest, kept a week).
class Arrangement
  LIMIT = 400
  # The properties by which an element names another.
  NAMING = %w[from_id to_id topsoil_to subsoil_to climbs_on].freeze
  OPS = %w[save create trash restore].freeze
  # What a change may set: the same as an element saved alone (Maps::FeaturesController).
  COLUMNS = %w[layer kind name notes status variant_id properties style tags geometry].freeze

  class TooMany < StandardError; end
  class Unreadable < StandardError; end

  # `elements`: [{ id:, reason: "changed" | "gone", feature:, was:, by:, own: }];
  # `was` is an element taken away, as the bin still has it: the page no longer
  # knows it, and the person must see what they would bring back.
  class Conflict < StandardError
    attr_reader :elements

    def initialize(elements)
      @elements = elements
      super("conflict")
    end
  end

  Result = Data.define(:features, :removed, :keys)

  # What grows in a patch goes with it: { species_id, variety_id, strata, density, count, position }.
  LINE = %w[species_id variety_id strata density count position].freeze
  LINES = 60

  # An element as the 3D keeps it: a patch or a hedge comes with what grows in it.
  def self.told(feature)
    json = feature.as_geojson
    return json unless feature.composed?
    json.merge(properties: json[:properties].merge("items" => composition(feature)))
  end

  def self.composition(patch)
    patch.patch_items.map { |item| { species_id: item.species_id, variety_id: item.variety_id, strata: item.strata, density: item.density&.to_f, count: item.count, position: item.position } }
  end

  def initialize(map:, user:)
    @map = map
    @user = user
  end

  # Raises Conflict, or ActiveRecord::RecordInvalid with the first element refused.
  def apply!(token:, changes:)
    raise TooMany if changes.size > LIMIT
    raise Unreadable if changes.empty? || changes.any? { |change| OPS.exclude?(change["op"]) }

    key = "arrangement:#{map.id}:#{token}"
    already_done(key) || MapFeature.transaction do
      result = arrange(changes)
      IdempotentRequest.forget_old
      IdempotentRequest.create!(user:, key:, status: 200, body: { saved: result.features.map(&:id), removed: result.removed, keys: result.keys }.to_json)
      result
    end
  rescue ActiveRecord::RecordNotUnique
    # The same gesture, sent twice at the same moment: the other one won.
    already_done(key) or raise
  end

  private
    attr_reader :map, :user

    def arrange(changes)
      there = hold(changes)
      # An element brought back by this very gesture may be changed by it too.
      back = changes.filter_map { |change| change["id"].to_i if change["op"] == "restore" }
      conflicts = changes.filter_map { |change| conflict_of(change, there, back) }
      raise Conflict.new(conflicts) if conflicts.any?

      saved, removed, keys = [], [], {}
      changes.each do |change|
        feature = there[change["id"].to_i]
        case change["op"]
        when "save" then saved << save(feature, change, keys)
        when "create" then saved << (keys[change["key"].to_s] = create(change, keys))
        when "restore" then saved << restore(feature)
        when "trash"
          take_away(feature)
          removed << feature.id
        end
      end
      Result.new(features: saved, removed:, keys: keys.transform_values(&:id))
    end

    # Every element spoken of, held until the end: nobody changes one between
    # the check and the save. In the order of their ids, so that two gestures
    # at the same moment never wait for each other.
    def hold(changes)
      ids = changes.filter_map { |change| change["id"]&.to_i }.uniq
      return {} if ids.empty?
      map.features.unscope(where: :deleted_at).where(id: ids).order(:id).lock.index_by(&:id)
    end

    def conflict_of(change, there, back)
      return if change["op"] == "create"

      feature = there[change["id"].to_i]
      gone = feature.nil? || (back.exclude?(feature.id) && (feature.trashed? || feature.status == "rejected"))
      # What one deletes is already deleted, what one brings back is there: nothing to settle.
      return if gone && change["op"] == "trash" && feature
      stale = feature && (change["lock_version"].present? && feature.lock_version != change["lock_version"].to_i || recomposed?(feature, change))
      return unless gone || stale

      { id: change["id"].to_i, reason: gone ? "gone" : "changed", feature: gone ? nil : self.class.told(feature), was: gone && feature ? self.class.told(feature) : nil,
        by: feature&.updated_by&.name, own: feature&.updated_by_id == user.id }
    end

    # Someone changed what grows in the patch since, on its sheet.
    def recomposed?(patch, change)
      return false unless change.key?("items_were") && patch.composed?
      lines = ->(items) { items.map { |item| LINE.map { |key| item[key].is_a?(Numeric) ? item[key].to_f : item[key].presence } }.sort_by(&:to_s) }
      lines.(self.class.composition(patch).map(&:stringify_keys)) != lines.(lines_of(change["items_were"]))
    end

    def save(feature, change, keys)
      feature.assign_attributes(named(columns(change), keys).merge(updated_by: user, keep_links: change["keep_links"] == true))
      was, is = feature.status_change
      # The composition is part of the patch: whoever has it open must know that it changed.
      feature.updated_at = Time.current if change.key?("items")
      feature.save!
      recompose(feature, lines_of(change["items"])) if change.key?("items") && feature.composed?
      decided(feature) if was == "draft" && is == "active"
      TiedTasks.withdraw!(feature, by: user) if was == "active" && is == "draft"
      feature
    end

    # A proposal accepted: the land has its word to say on a work that moves water, as when one accepts it on the map.
    def decided(feature)
      TiedTasks.bring_back!(feature)
      Earthworks::RainCheck.add!(feature, by: user)
    end

    def take_away(feature)
      return feature.update!(status: "rejected", updated_by: user) if feature.status == "draft"
      TiedTasks.withdraw!(feature, by: user)
      feature.trash!(by: user)
    end

    def create(change, keys)
      source = copied(change, keys)
      feature = map.features.new(named(columns(change), keys).merge(created_by: user, updated_by: user, keep_links: change["keep_links"] == true))
      feature.origin_id = source&.first_origin_id if change["twin"] == true
      feature.save!
      compose(feature, change, source) if feature.composed?
      Earthworks::RainCheck.add!(feature, by: user)
      feature
    end

    # What the new element is a copy of: there, in the bin, or made by this very gesture.
    def copied(change, keys)
      return if change["copy_of"].blank?
      keys[change["copy_of"].to_s] || map.features.unscope(where: :deleted_at).find_by(id: change["copy_of"])
    end

    def restore(feature)
      # Its idea was thrown away since: brought back alone, it would show in every other one.
      if feature.variant_gone?
        feature.errors.add(:base, :idea_gone)
        raise ActiveRecord::RecordInvalid, feature
      end
      if feature.status == "rejected"
        feature.update!(status: "draft", updated_by: user)
      else
        feature.restore!(by: user)
        TiedTasks.bring_back!(feature)
      end
      feature
    end

    # The copy of a ditch leaves the copy of its pond: known by its key until now.
    def named(columns, keys)
      properties = columns["properties"]
      return columns unless properties.is_a?(Hash) && keys.any?

      columns.merge("properties" => properties.to_h { |key, value| [ key, NAMING.include?(key) ? named_value(value, keys) : value ] })
    end

    # A pond's soil may go to several places: [{ "to" => -3 }, { "to" => 14, "m3" => 5 }].
    def named_value(value, keys)
      return value.map { |one| one.is_a?(Hash) && one.key?("to") ? one.merge("to" => named_value(one["to"], keys)) : one } if value.is_a?(Array)
      keys[value.to_s]&.id || value
    end

    # What grows in a new patch: its own composition, or the one of the patch copied.
    def compose(patch, change, source)
      lines = lines_of(change["items"])
      lines = self.class.composition(source).map(&:stringify_keys) if lines.empty? && source&.composed?
      lines.each { |line| patch.patch_items.create!(line) }
    end

    # The whole composition at once: a line that stays keeps its row, so that « Annuler » gives back the very same.
    def recompose(patch, lines)
      there = patch.patch_items.index_by(&:key)
      kept = lines.map { |line| there[key_of(line)] }.compact
      (there.values - kept).each(&:destroy!)
      lines.each { |line| (item = there[key_of(line)]) ? item.update!(line.except("species_id", "variety_id")) : patch.patch_items.create!(line) }
      patch.patch_items.reset
    end

    def key_of(line) = [ line["species_id"].to_i, line["variety_id"].presence&.to_i ]

    def lines_of(items)
      Array(items).first(LINES).map do |item|
        raise Unreadable unless item.is_a?(Hash)
        line = item.slice(*LINE)
        # Without a rank of its own, a line goes after the others (PatchItem).
        line["position"].present? ? line : line.except("position")
      end
    end

    def columns(change)
      asked = change["feature"]
      return {} if asked.is_a?(Hash) && asked.empty? && change.key?("items")
      raise Unreadable unless asked.is_a?(Hash) && asked.present?
      asked.slice(*COLUMNS)
    end

    def already_done(key)
      done = IdempotentRequest.find_by(user:, key:) or return
      body = JSON.parse(done.body)
      there = map.features.where(id: body["saved"]).index_by(&:id)
      Result.new(features: body["saved"].filter_map { there[_1] }, removed: body["removed"], keys: body["keys"])
    end
end
