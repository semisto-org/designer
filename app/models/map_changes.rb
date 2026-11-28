# « Ce qui a changé depuis ta visite » : what the others did on a map since
# a person last opened it (MapVisit), for the card the editor shows on
# arrival. Counts and the ids of the elements to light up on the map, with
# the names of who did it; nothing the person did themselves.
class MapChanges
  # Below this, it was the same working session: nothing to tell.
  QUIET = 20.minutes
  MAX_IDS = 500

  def self.since_visit(map, user, visit_at)
    return if visit_at.nil? || visit_at > QUIET.ago
    changes = new(map, user, visit_at)
    changes.as_json if changes.any?
  end

  def initialize(map, user, since)
    @map, @user, @since = map, user, since
  end

  def added_ids = @added_ids ||= others(features.where(created_at: @since..), :created_by_id).limit(MAX_IDS).pluck(:id)
  def changed_ids = @changed_ids ||= others(features.where(created_at: ...@since, updated_at: @since..), :updated_by_id).limit(MAX_IDS).pluck(:id)
  def removed = @removed ||= others(@map.features.trashed.where(deleted_at: @since..), :updated_by_id).count
  def photos = @photos ||= others(@map.photos.where(created_at: @since..), :uploaded_by_id).count
  def documents = @documents ||= others(@map.documents.where(created_at: @since..), :uploaded_by_id).count
  def tasks_added = @tasks_added ||= others(@map.tasks.where(created_at: @since..), :created_by_id).count
  def tasks_done = @tasks_done ||= others(@map.tasks.where(completed_at: @since..), :completed_by_id).count
  def messages = @messages ||= others(Comment.visible.where(map: @map, created_at: @since..), :author_id).count

  def any?
    [ added_ids.size, changed_ids.size, removed, photos, documents, tasks_added, tasks_done, messages ].any?(&:positive?)
  end

  def as_json(*)
    {
      since: @since.iso8601,
      people: people,
      added: added_ids, changed: changed_ids, removed:,
      photos:, documents:, tasksAdded: tasks_added, tasksDone: tasks_done, messages:
    }
  end

  private
    def features = @map.features.where.not(status: "rejected")

    # Done by someone else (or by an AI on their behalf: no person recorded).
    def others(scope, column)
      scope.where.not(column => @user.id).or(scope.where(column => nil))
    end

    def people
      ids = [
        features.where(id: added_ids).pluck(:created_by_id), features.where(id: changed_ids).pluck(:updated_by_id),
        @map.photos.where(created_at: @since..).pluck(:uploaded_by_id), @map.tasks.where(created_at: @since..).pluck(:created_by_id),
        @map.tasks.where(completed_at: @since..).pluck(:completed_by_id), Comment.visible.where(map: @map, created_at: @since..).pluck(:author_id)
      ].flatten.compact.uniq - [ @user.id ]
      User.where(id: ids).limit(6).map { { id: _1.id, name: _1.display_name } }
    end
end
