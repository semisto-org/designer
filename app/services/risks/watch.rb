module Risks
  # I02 (Eric, December 2026): a risk that appears on a map is told to its
  # designer, the owner, who may not open the « Risques extrêmes » panel
  # every day. Each night (RisksWatchJob), the maps whose drawing changed
  # since their last reading are read again (Risks::Assessment, networks
  # included: the owner sees them); the keys not seen before are sent by
  # e-mail, with a link to the panel. Never to the phone (Michael,
  # December 2026): a push « 3 arbres pourraient tomber sur garage » is
  # alarming out of context; the phone rings for people and frost only.
  # The first reading of a map only remembers what is there, so nobody
  # gets the risks of a map drawn long ago all at once.
  class Watch
    def self.check_all(now: Time.current)
      changed = MapFeature.where("map_features.updated_at > COALESCE(maps.risks_checked_at, '-infinity')").where("map_features.map_id = maps.id").arel.exists
      Map.active.where(changed).find_each.sum { |map| new(map, now:).check.size }
    end

    def initialize(map, now: Time.current)
      @map = map
      @now = now
    end

    # The new risks told this time.
    def check
      items = Assessment.new(@map, include_networks: true).items
      known = @map.risk_keys
      fresh = known.nil? ? [] : items.reject { known.include?(_1.key) }
      @map.update_columns(risk_keys: items.map(&:key), risks_checked_at: @now)
      tell(fresh) if fresh.any?
      fresh
    end

    private
      def tell(items)
        user = @map.owner or return
        RiskMailer.new_risks(user, @map, items.map(&:as_json)).deliver_later
      end
  end
end
