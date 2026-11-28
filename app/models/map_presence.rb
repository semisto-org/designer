# Who is on which map right now, for « Mes cartes »: each open tab of a map
# (MapPresenceChannel) leaves a short note in the cache when it says where
# it is, and takes it back when it closes. A note older than LIFETIME is a
# tab that stopped talking (laptop shut, network gone) and is ignored. Never
# written to the database, never kept longer than a minute.
class MapPresence
  LIFETIME = 45.seconds

  class_attribute :store, default: nil

  class << self
    def cache = store || Rails.cache

    def record(map_id, client:, user:, page:)
      change(map_id) { _1.merge(client => { "user" => user.stringify_keys, "page" => page, "at" => Time.current.to_f }) }
    end

    def forget(map_id, client)
      change(map_id) { _1.except(client) }
    end

    # { map_id => [ { id:, name:, avatarUrl:, page: } ] }: one entry per
    # person (their latest tab), `except` (oneself) left out.
    def on(map_ids, except: nil)
      return {} if map_ids.empty?
      notes = cache.read_multi(*map_ids.map { key(_1) })
      map_ids.each_with_object({}) do |id, out|
        people = live(notes[key(id)] || {}).values
          .reject { _1["user"]["id"] == except }
          .group_by { _1["user"]["id"] }
          .map { |_, tabs| tabs.max_by { _1["at"] } }
          .sort_by { _1["user"]["name"].to_s }
          .map { { id: _1["user"]["id"], name: _1["user"]["name"], avatarUrl: _1["user"]["avatarUrl"], page: _1["page"] } }
        out[id] = people if people.any?
      end
    end

    private
      def key(map_id) = "map_presence/#{map_id}"

      def live(notes)
        since = LIFETIME.ago.to_f
        notes.select { |_, note| note["at"] >= since }
      end

      # Two tabs may write at once: the loser's note comes back with its
      # next heartbeat (15 s), which is all this needs.
      def change(map_id)
        notes = yield(live(cache.read(key(map_id)) || {}))
        notes.empty? ? cache.delete(key(map_id)) : cache.write(key(map_id), notes, expires_in: LIFETIME + 15.seconds)
      rescue StandardError => e
        Rails.error.report(e, handled: true)
      end
  end
end
