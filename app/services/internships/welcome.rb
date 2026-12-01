# « Accueillir sur ce projet »: an intern joins one of the team's projects.
# They become an editor of that map only (never a member of the team: they
# see no other client's place), their candidacy moves to « en stage », and
# the project gets its first task: walking the land together, because an
# internship starts outside, on the place.
module Internships
  class Welcome
    class Refused < StandardError; end

    VISIT_IN = 14.days

    def self.call(...) = new(...).call

    def initialize(candidacy, map, by:)
      @candidacy, @map, @by = candidacy, map, by
    end

    def call
      raise Refused, I18n.t("internships.team.errors.no_account") unless @candidacy.user
      raise Refused, I18n.t("internships.team.errors.not_team_map") unless @map.organization_id == @candidacy.organization_id
      ApplicationRecord.transaction do
        placement = @candidacy.placements.find_or_initialize_by(map: @map)
        return placement if placement.persisted?
        membership = @map.memberships.find_by(user: @candidacy.user)
        placement.previous_role = membership&.role
        if membership.nil?
          @map.memberships.create!(user: @candidacy.user, role: "editor", invited_by: @by)
        elsif membership.role == "viewer"
          membership.update!(role: "editor")
        end
        placement.placed_by = @by
        placement.save!
        @candidacy.update!(status: "interning") unless @candidacy.status == "interning"
        visit_task!
        placement
      end
    end

    # Taking an intern off a project takes back what the welcome gave: the
    # map, or the editing of a map they could only read before.
    def self.undo(placement)
      ApplicationRecord.transaction do
        membership = placement.map.memberships.find_by(user_id: placement.candidacy.user_id, role: "editor")
        if membership && placement.previous_role.nil?
          membership.destroy!
        elsif membership && placement.previous_role == "viewer"
          membership.update!(role: "viewer")
        end
        placement.destroy!
      end
    end

    private
      def visit_task!
        key = Teams::BoardProjectsController::FOLLOW_UP_LIST
        list = @map.task_lists.find_by(key:) ||
               @map.task_lists.create!(key:, name: I18n.t("team_board.follow_up_list"), created_by: @by)
        list.tasks.create!(map: @map, title: I18n.t("internships.team.visit_task", name: @candidacy.display_name).truncate(Task::TITLE_MAX_LENGTH),
                           assignee: @by, due_on: VISIT_IN.from_now.to_date, created_by: @by)
      end
  end
end
