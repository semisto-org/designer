module Teams
  # What the team's « Stagiaires » page shows: the pool, nearest place first
  # for each person, with their state, the projects they were welcomed on and
  # how far they live from the team's places; the opportunities and the
  # page's settings; the invitations not answered yet; the team's projects to
  # welcome someone on. The same reading serves the MCP (list_interns).
  class InternsPayload
    def initialize(team, user)
      @team = team
      @user = user
      @admin = team.admin?(user)
    end

    def as_json(*)
      {
        team: { id: @team.id, name: @team.name, slug: @team.slug, admin: @admin },
        page: { open: @team.internships_open?, allowed: @team.internships_allowed?, live: @team.internships_live?,
                intro: @team.internships_intro, url: page_url, introMax: Organization::INTERNSHIPS_INTRO_MAX_LENGTH },
        statuses: InternshipCandidacy::STATUSES,
        candidacies: candidacies.map { candidacy_json(_1) },
        opportunities: opportunities.map(&:as_team_json),
        invitations: invitations.map { { id: _1.id, email: _1.email, sentAt: _1.last_sent_at&.iso8601, by: _1.invited_by&.display_name } },
        maps: maps.map { { id: _1.id, name: _1.name } }
      }
    end

    def candidacies
      @candidacies ||= @team.internship_candidacies.includes(:user, placements: :map)
        .order(Arel.sql("CASE status WHEN 'interested' THEN 0 WHEN 'contacted' THEN 1 WHEN 'interning' THEN 2 ELSE 3 END"), created_at: :desc).to_a
    end

    # Nearest of the team's places, in km (not rounded: the team knows its places).
    def nearest(candidacy)
      from = candidacy.lng_lat
      return nil unless from
      places.filter_map { |map, point| (d = Internships::Distance.km(from, point)) && { mapId: map.id, mapName: map.name, km: d.round } }.min_by { _1[:km] }
    end

    def candidacy_json(c)
      {
        id: c.id, name: c.display_name, email: c.email, avatarUrl: c.user&.avatar_url, hasAccount: c.user_id.present?,
        city: c.city, latitude: c.latitude, longitude: c.longitude, availability: c.availability, presentation: c.presentation,
        opportunityIds: c.opportunity_ids, status: c.status, statusChangedAt: c.status_changed_at&.iso8601, source: c.source,
        teamNote: c.team_note, createdAt: c.created_at.iso8601, nearest: nearest(c),
        projects: c.placements.sort_by(&:created_at).map { { placementId: _1.id, mapId: _1.map_id, name: _1.map.name } }
      }
    end

    private
      def page_url
        options = Rails.application.config.action_mailer.default_url_options || {}
        Rails.application.routes.url_helpers.internship_page_url(@team.slug, **options)
      end

      def opportunities = @opportunities ||= @team.internship_opportunities.includes(:map).ordered.to_a

      def invitations
        claimed = @team.internship_candidacies.pluck(:email)
        @team.internship_invitations.includes(:invited_by).where.not(email: claimed).order(last_sent_at: :desc, id: :desc)
      end

      def maps = @maps ||= @team.maps.active.order(:name, :id).to_a

      def places
        @places ||= maps.filter_map { |map| map.center && [ map, [ map.center.x, map.center.y ] ] }
      end
  end
end
