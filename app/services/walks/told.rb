module Walks
  # The walk as the person's own AI reads it (MCP get_map): what each stop
  # shows and says, who has it, what clients answered on the land and what was
  # made of it. Never the link: it opens the walk to whoever holds it, and
  # only the person gives it.
  class Told
    def initialize(map, user)
      @walk = ClientWalk.find_by(map_id: map.id)
      @map = map
      @user = user
    end

    def as_json(*)
      return if walk.nil?
      desk = Desk.new(walk, channel, user)
      edition = walk.shared
      answers = channel.persisted? ? desk.answers : []
      return if walk.stops.empty? && edition.nil? && answers.empty?
      {
        stops: walk.stops.each_with_index.map { |stop, at| stop_json(stop, at) },
        given_to: walk.guests.map(&:name), given_at: edition&.shared_at&.iso8601,
        changed_since_given: (walk.changed_since_shared? if edition),
        answers: answers.map { answer_json(_1) }
      }.compact
    end

    private
      attr_reader :walk, :map, :user

      def channel = @channel ||= ClientChannel.find_by(map_id: map.id) || ClientChannel.new(map:)

      def stop_json(stop, at)
        {
          number: at + 1, name: stop["name"].presence, says: stop["sentence"].presence, looks_at: stop.dig("view", "center"),
          shows: stop["today"] ? { today: true } : { year: stop["year"], season: stop["season"] },
          before_after: stop["compare"] || nil
        }.compact
      end

      def answer_json(answer)
        stop = walk.stops.index { _1["id"] == answer[:stopId] }
        {
          message_id: answer[:id], client: answer[:author], says: answer[:body], at: answer[:at], location: answer[:location],
          near_stop: stop && stop + 1, answered: answer[:answered],
          to_see_on_the_land: answer[:look] && { task_id: answer[:look][:taskId], done: answer[:look][:done] }
        }.compact
      end
  end
end
