module Walks
  # « À voir sur place »: a client's answer about a place becomes one thing to
  # go and see there, in the same list as the team's own. Asked twice it stays
  # one task (its `key`), and points back at the message.
  module Look
    KEY = "client_answer:".freeze

    module_function

    # { message id => its task }
    def of(map, message_ids)
      map.tasks.where(key: message_ids.map { "#{KEY}#{_1}" }).order(:id).index_by { |task| task.key.delete_prefix(KEY).to_i }
    end

    # Returns [ task, created ].
    def note!(map, message, by:, url:)
      map.with_lock do
        there = of(map, [ message.id ])[message.id]
        next [ there, false ] if there
        task = TaskList.field!(map, by:).tasks.create!(
          map:, key: "#{KEY}#{message.id}", created_by: by, title: message.excerpt(Task::TITLE_MAX_LENGTH),
          notes: I18n.t("relief_walk.look.notes", name: message.author_name, url:), features: around(map, message)
        )
        [ task, true ]
      end
    end

    # The element spoken of: the closest within a few steps, when there is one.
    def around(map, message)
      lng, lat = message.lnglat
      return [] unless lng
      point = "ST_SetSRID(ST_MakePoint(#{lng.to_f}, #{lat.to_f}), 4326)::geography"
      map.features.in_design.active.where.not(layer: %w[networks notes]).where("ST_DWithin(geometry::geography, #{point}, 6)")
         .order(Arel.sql("ST_Distance(geometry::geography, #{point})")).limit(1).to_a
    end
  end
end
