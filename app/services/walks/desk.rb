module Walks
  # The walk for the person who composes it in 3D (relief/walk): its stops,
  # who has the link, what clients answered on the land and what became of it.
  class Desk
    # Older, or more than that, belongs to the conversation, not to the land.
    ANSWERS_FOR = 90.days
    ANSWERS = 30

    def initialize(walk, channel, user)
      @walk = walk
      @channel = channel
      @user = user
    end

    def as_json(*)
      edition = walk.shared
      retained = map.variants.retained.first
      {
        stops: walk.stops, max: ClientWalk::MAX_STOPS, open: channel.chat_open?,
        shared: edition && { at: edition.shared_at.iso8601, changed: walk.changed_since_shared? },
        links: walk.guests.map { |guest| { guestId: guest.id, name: guest.name, path: guest.walk_path } },
        guests: channel.guests.active.order(:id).map { |guest| { id: guest.id, name: guest.name, email: guest.email } },
        suggestions: suggestions, answers:,
        # The idea a client sees, said when there are several: never the others.
        idea: (retained&.name if map.variants.many?)
      }
    end

    # What clients wrote about a place, the latest first.
    def answers
      found = channel.messages.visible.where.not(client_guest_id: nil).where.not(location: nil).where(created_at: ANSWERS_FOR.ago..)
                     .includes(:client_guest).order(created_at: :desc, id: :desc).limit(ANSWERS).to_a
      ids = found.map(&:id)
      answered = channel.messages.visible.where(parent_id: ids).where.not(author_id: nil).distinct.pluck(:parent_id).to_set
      looks = Walks::Look.of(map, ids)
      found.map do |message|
        { id: message.id, body: message.body, author: message.author_name, at: message.created_at.iso8601, location: message.lnglat,
          stopId: nearest(message.lnglat), answered: answered.include?(message.id), look: looks[message.id]&.then { |task| { taskId: task.id, done: task.done? } } }
      end
    end

    private
      attr_reader :walk, :channel, :user

      def map = channel.map

      # The people behind the project, as its sheet names them.
      def suggestions
        known = channel.guests.active.pluck(:email)
        Array(map.project_sheet.section("who")["people"]).filter_map do |person|
          email = person["email"].to_s.strip.downcase
          { name: person["name"], email: } if email.match?(URI::MailTo::EMAIL_REGEXP) && known.exclude?(email)
        end.uniq { _1[:email] }
      end

      # The stop that looks at this place, when one does (within 40 m).
      def nearest((lng, lat))
        metres = ->(stop) { Math.hypot((stop.dig("view", "center", 0) - lng) * 111_320 * Math.cos(lat * Math::PI / 180), (stop.dig("view", "center", 1) - lat) * 110_574) }
        stop = walk.stops.min_by(&metres)
        stop["id"] if stop && metres.(stop) <= 40
      end
  end
end
