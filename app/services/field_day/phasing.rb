module FieldDay
  # « Répartir en étapes »: Semisto's phasing of the design
  # (Implementation::Proposal), looked at before it is written, kept when the
  # person says so, and taken back exactly.
  #
  #   phasing = FieldDay::Phasing.new(map, by: user)
  #   phasing.as_json             # the phases as the notebook will list them; nothing is written
  #   made = phasing.keep!(seen)  # writes them, if the plan is still the one that was read
  #   FieldDay::Phasing.new(map).take_back!(made)
  class Phasing
    # The plan is no longer the one the person read.
    class Changed < Error; end

    # The tasks asked from « Par quoi commencer » that wait for the phase of
    # their work. Planting stakes or going to see can be done any day.
    ACTS = %w[dig plant build].freeze

    def self.task_key(act) = ACTS.include?(act.to_s) ? "field_#{act}" : nil

    def initialize(map, by: nil, today: Date.current)
      @map = map
      @by = by
      @today = today
    end

    def as_json(*)
      {
        seen:, phases: supposed[:phases],
        # The pipes and cables take their phase too, and stay on the map.
        networks: proposal.steps.sum { |step| step.items.count { _1.layer == "networks" } },
        moved: moved.map { |task, on| { id: task.id, title: task.title, from: task.due_on.iso8601, to: on.iso8601 } }
      }
    end

    def keep!(seen)
      @map.with_lock do
        raise Changed, I18n.t("field_day.errors.phasing_changed") if seen.to_s != self.seen
        dates = moved.map do |task, on|
          { id: task.id, from: task.due_on.iso8601, to: on.iso8601 }.tap { task.update!(due_on: on) }
        end
        { **proposal.write!.slice(:phases, :taken), tasks: dates }
      end
    end

    # Exactly what `keep!` said it made, unless someone worked on those phases since.
    def take_back!(made)
      made = made.to_h.deep_stringify_keys
      @map.with_lock do
        phases = @map.implementation_phases.where(id: Array(made["phases"]), key: Implementation::Proposal::ORDER).to_a
        raise Changed, I18n.t("field_day.errors.phases_touched") if phases.any? { _1.lock_version.positive? }
        phases.each(&:destroy!)
        made["taken"].to_h.each do |phase_id, ids|
          @map.features.where(id: Array(ids)).where("properties->>'phase_id' = ?", phase_id.to_s).find_each { |f| f.update!(properties: f.properties.except("phase_id"), updated_by: @by) }
        end
        Array(made["tasks"]).each { |date| @map.tasks.find_by(id: date["id"], due_on: date["to"])&.update!(due_on: date["from"]) }
      end
    end

    private
      def proposal = @proposal ||= Implementation::Proposal.new(@map, by: @by, today: @today)

      # What was read, in a word: the same phases, dates, elements and tasks.
      def seen
        @seen ||= Digest::MD5.hexdigest([ proposal.steps.map { [ _1.key, _1.phase&.id, _1.starts_on, _1.ends_on, _1.items.map(&:id) ] }, moved.map { |task, on| [ task.id, task.due_on, on ] } ].to_json)
      end

      # The notebook's own reading of the plan, had the proposal been written.
      def supposed
        @supposed ||= begin
          made = proposal.steps.reject(&:phase).each_with_index.to_h do |step, i|
            [ step.key, ImplementationPhase.new(id: -(i + 1), key: step.key, name: step.name, starts_on: step.starts_on, ends_on: step.ends_on) ]
          end
          held = proposal.steps.each_with_object({}) { |step, all| step.items.each { all[_1.id] = (step.phase || made[step.key]).id } }
          plan = Implementation::Plan.new(@map, networks: false)
          Board.new(@map, today: @today, plan: plan.suppose((plan.phases + made.values).sort_by { [ _1.starts_on, _1.id.abs ] }, held)).as_json
        end
      end

      # [ task, the first Saturday of the phase of its work ], when it was due before that.
      def moved
        @moved ||= @map.tasks.pending.where(key: ACTS.map { self.class.task_key(_1) }).where.not(due_on: nil).includes(:features).order(:id).filter_map do |task|
          about = task.features.map(&:id)
          step = proposal.steps.select { |one| one.items.any? { about.include?(_1.id) } }.min_by(&:starts_on) or next
          on = FieldDay.saturday(step.starts_on)
          [ task, on ] if on > task.due_on
        end
      end
  end
end
