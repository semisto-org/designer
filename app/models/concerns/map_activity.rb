# Live pages for a map's shelves: a record that includes it tells the map's
# open tabs (MapActivityChannel) that its shelf changed, whoever changed it
# (the website, the phone app, the MCP, a background job).
#
#   include MapActivity
#   map_activity :photos
module MapActivity
  extend ActiveSupport::Concern

  SCOPES = %w[photos documents palette offer tasks project implementation time finances forms sketches variants].freeze

  # For a change that is not a record of its own (the project sheet lives
  # in `maps.project`).
  def self.announce(map, scope:, type:, action:, id:)
    MapActivityChannel.broadcast_to(map, { scope: scope.to_s, type:, action:, id:, actorId: Current.user&.id })
  rescue StandardError => e
    Rails.error.report(e, handled: true)
  end

  class_methods do
    def map_activity(scope)
      raise ArgumentError, "unknown map activity #{scope}" unless SCOPES.include?(scope.to_s)
      after_create_commit { broadcast_map_activity(scope, "create") }
      after_update_commit { broadcast_map_activity(scope, "update") }
      after_destroy_commit { broadcast_map_activity(scope, "destroy") }
    end
  end

  private
    def broadcast_map_activity(scope, action)
      return unless map_id && (target = Map.find_by(id: map_id))
      MapActivityChannel.broadcast_to(target, { scope: scope.to_s, type: model_name.element, action:, id:, actorId: Current.user&.id })
    rescue StandardError => e
      # Never fail a save for a live hint.
      Rails.error.report(e, handled: true)
    end
end
