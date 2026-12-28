module Teams
  # The team board (« Tableau de l'équipe »), read at the team's operational
  # meeting, top to bottom:
  #
  # 1. the new requests of the team's form, the oldest first;
  # 2. every team map on one timeline, from request to completion, with its
  #    project manager, who works on it and the date promised to the client,
  #    a column split into the team's sections (BoardSection) when it has any;
  # 3. the season: design, work site and planting steps over twelve months;
  # 4. who carries what: how many projects each member is involved in;
  # 5. the team's own places (MapBoard), which have no phase.
  #
  # A few grouped queries for the whole team, never one per map.
  class Board
    # « La charge de chacun » counts the tasks due within these coming days.
    LOAD_DAYS = 28
    # Projects in these phases no longer count in a member's load.
    SETTLED_PHASES = %w[co_management completed].freeze

    def initialize(team, user, today: Date.current)
      @team = team
      @user = user
      @today = today
    end

    def as_json(*)
      {
        team: { id: @team.id, name: @team.name, role: @team.role_for(@user) },
        today: @today.iso8601,
        season: SeasonSteps.window_json(@today),
        requestForm: form && { id: form.id, slug: form.slug, active: form.active },
        requests: requests.map { |r| request_json(r) },
        **settings,
        projects: projects.map { |map| project_json(map) },
        places: places.map { |map| project_json(map) },
        steps: steps.map { |task| step_json(task) },
        people: people,
        interns: interns_summary
      }
    end

    # The board's view of one map, after a change from the board.
    def project(map) = project_json(map)

    # What the project settings need besides the project (map editor).
    def settings
      { members: members_json, phases: MapBoard::PHASES, closedReasons: MapBoard::CLOSED_REASONS, stepKinds: Task::STEP_KINDS,
        sections: sections.map(&:as_board_json) }
    end

    def self.step_json(task) = SeasonSteps.json(task)

    private
      # The team's sections, column by column, in their order.
      def sections = @sections ||= @team.board_sections.ordered.to_a

      def form = defined?(@form) ? @form : (@form = RequestForm.find_by(owner: @team))

      # Requests nobody has turned into a map or declined yet.
      def requests
        @requests ||= form ? form.project_requests.where(map_id: nil).where(status: %w[new called visited offer_sent])
                                 .order(:created_at, :id).with_attached_photos.to_a : []
      end

      # How many messages the team wrote on each request, and when last.
      def request_messages
        @request_messages ||= ProjectRequestMessage.where(project_request_id: requests.map(&:id)).group(:project_request_id)
                                                   .pluck(:project_request_id, Arel.sql("COUNT(*)"), Arel.sql("MAX(created_at)"))
                                                   .to_h { |id, count, last| [ id, { count:, last: } ] }
      end

      def maps
        @maps ||= @team.maps.active.includes(:owner, :region, :lead, :crew).order(:name, :id).to_a
      end

      # Client projects follow the timeline; the team's own places do not.
      def projects = maps.reject(&:own_place)
      def places = maps.select(&:own_place)

      def ids = projects.map(&:id)

      def memberships
        @memberships ||= @team.memberships.includes(:user).to_a
      end

      def person(user) = { id: user.id, name: user.display_name, avatarUrl: user.avatar_url }

      def members_json
        memberships.map(&:user).sort_by { |u| u.display_name.downcase }.map { |u| person(u).merge(you: u.id == @user.id) }
      end

      def sketches = @sketches ||= MapSketch.for(maps)

      def project_json(map)
        step = next_steps[map.id]
        map.as_inertia(@user).merge(
          sketch: sketches[map.id],
          phase: map.board_phase,
          ownPlace: map.own_place,
          sectionId: map.board_section_id,
          phaseChangedAt: (map.phase_changed_at || map.created_at).iso8601,
          lead: map.lead && person(map.lead),
          crew: map.crew.reject { |u| u.id == map.lead_id }.sort_by(&:display_name).map { |u| person(u) },
          promisedOn: map.promised_on&.iso8601,
          promisedWhat: map.promised_what,
          onHoldSince: map.on_hold_since&.iso8601,
          closedAt: map.closed_at&.iso8601,
          closedReason: map.closed_reason,
          closedNote: map.closed_note,
          nextStep: step && { id: step.id, title: step.title, dueOn: step.due_on.iso8601,
                              assignee: step.assignee && person(step.assignee) },
          overdueTasks: overdue_tasks.fetch(map.id, 0),
          leftToInvoiceCents: map.own_place ? nil : left_to_invoice(map),
          interns: interns_by_map.fetch(map.id, [])
        )
      end

      # « Reste à facturer »: what the project's budget (ProjectBudget) has
      # not invoiced to its client yet, before VAT; nil when nothing is left
      # or the plan has no « Temps et dépenses ». The accepted offers and the
      # invoices of every project are read at once.
      # « Stagiaires »: who is waiting for an answer, and the link to the
      # pool. Nothing while the team never had an intern and has no page.
      def interns_summary
        counts = @team.internship_candidacies.group(:status).count
        return nil if counts.empty? && !@team.internships_open?
        { waiting: counts.fetch("interested", 0), total: counts.values.sum, live: @team.internships_live? }
      end

      # The interns welcomed on each project, shown with a « stagiaire » badge.
      def interns_by_map
        @interns_by_map ||= InternshipPlacement.where(map_id: maps.map(&:id)).includes(candidacy: :user)
          .group_by(&:map_id).transform_values { |list| list.map { |p| { id: p.candidacy.id, name: p.candidacy.display_name, avatarUrl: p.candidacy.user&.avatar_url } } }
      end

      def left_to_invoice(map)
        version = accepted_versions[map.id]
        return nil unless version || map.budget_overrides.present?
        left = ProjectBudget.new(map, invoices: invoices.fetch(map.id, []), expenses: [], entries: [], version:).totals[:leftToInvoiceCents]
        left if left.to_i.positive? && TimeEntry.enabled_for?(map)
      end

      def accepted_versions
        @accepted_versions ||= OfferVersion.joins(:offer).where(offers: { map_id: ids }, status: "accepted")
                                           .order(:number).select("offer_versions.*, offers.map_id AS board_map_id")
                                           .index_by(&:board_map_id)
      end

      def invoices = @invoices ||= ProjectInvoice.where(map_id: ids).group_by(&:map_id)

      # Each map's first pending task with a date (MapBoard#next_step_task),
      # for every map at once. Season steps are calendar spans, not steps.
      def next_steps
        @next_steps ||= Task.pending.where(map_id: ids, step_kind: nil).where.not(due_on: nil).includes(:assignee)
                            .order(:map_id, :due_on, :position, :id).to_a.group_by(&:map_id).transform_values(&:first)
      end

      def overdue_tasks
        @overdue_tasks ||= Task.pending.where(map_id: ids, step_kind: nil).where(due_on: ...@today).group(:map_id).count
      end

      # The steps drawn on the twelve months from the start of this month.
      def steps
        @steps ||= SeasonSteps.coming(ids, @today).to_a
      end

      def step_json(task) = SeasonSteps.json(task)

      def request_json(r)
        {
          id: r.id, formId: r.request_form_id, name: r.name, email: r.email, phone: r.phone, address: r.address,
          areaM2: r.area_m2, message: r.message.to_s.first(400), answers: r.answers, status: r.status,
          createdAt: r.created_at.iso8601, photos: r.photos.size,
          messages: request_messages.dig(r.id, :count) || 0, lastMessageAt: request_messages.dig(r.id, :last)&.iso8601,
          boundary: r.boundary && RGeo::GeoJSON.encode(r.boundary),
          center: r.center && [ r.center.x, r.center.y ]
        }
      end

      # The hours the season steps ask of each member, month by month.
      def workload = @workload ||= Workload.new(@team, today: @today)

      # Hours come with « Temps et dépenses » (Pro and Team).
      def hours? = defined?(@hours) ? @hours : (@hours = projects.any? { TimeEntry.enabled_for?(_1) })

      # Who carries what: the projects (still followed, not yet in
      # co-management) each member manages, works on or has a signed step in, the active ones apart
      # from those on hold (which no longer count), and their tasks on the
      # team's maps for the coming four weeks.
      def people
        tasks = Task.pending.where(map_id: ids).where.not(assignee_id: nil)
        soon = tasks.where(due_on: ..(@today + LOAD_DAYS)).group(:assignee_id).count
        overdue = tasks.where(due_on: ...@today).group(:assignee_id).count
        followed = projects.reject { |m| m.closed? || SETTLED_PHASES.include?(m.board_phase) }
        loads = hours? ? workload.people.index_by { _1[:userId] } : {}
        memberships.map(&:user).sort_by { |u| u.display_name.downcase }.map do |user|
          stepping = loads[user.id].to_h.fetch(:steps, []).reject { _1[:pencilled] }.pluck(:mapId)
          involved = followed.select { |m| m.lead_id == user.id || m.crew.any? { |c| c.id == user.id } || stepping.include?(m.id) }
          dormant, active = involved.partition(&:on_hold?)
          person(user).merge(
            you: user.id == @user.id,
            projects: active.map(&:id),
            dormant: dormant.map(&:id),
            tasksSoon: soon.fetch(user.id, 0),
            overdue: overdue.fetch(user.id, 0),
            load: loads[user.id]&.except(:userId)&.merge(canSetHours: user.id == @user.id || @team.admin?(@user))
          )
        end
      end
  end
end
