module FieldDay
  # What the model is unsure of, about a work or a day: each doubt says what
  # it is, what to go and look at, and when the land answers best. Kept few:
  # the three or four that would change the drawing.
  #
  # The words are in field_day.*.yml, under `doubts.<key>`; here only which
  # ones apply, when, and the figures they need.
  class Doubts
    # `on`: the day to go, nil when only the weather decides; `task`: one that already asks it.
    Doubt = Data.define(:key, :title, :body, :moment, :on, :task_id, :done) do
      def as_json(*) = { key:, title:, body:, moment:, on: on&.iso8601, taskId: task_id, done: }.compact
    end

    KEYS = %w[fixed level soil water_path cables sun walk crown].freeze
    DUG = %w[swale keyline ditch pond basin wetland dry_pond storage_pit lagoon soakaway diversion rain_garden terrace mound half_moon spillway drain].freeze
    HOLDS_WATER = %w[pond basin wetland dry_pond lagoon].freeze
    # The ground water is highest at the end of winter, and a hole tells it then.
    WET_MONTHS = [ 12, 1, 2, 3 ].freeze
    # The sun is as low as at the solstice, to a few degrees.
    LOW_SUN_MONTHS = [ 11, 12, 1 ].freeze

    def initialize(staking, today: Date.current)
      @staking = staking
      @today = today
      @saturday = FieldDay.saturday(today)
    end

    def all
      @all ||= KEYS.select { send(:"#{_1}?") }.map { build(_1) }
    end

    def find(key) = all.find { _1.key == key.to_s }

    def as_json(*) = all.map(&:as_json)

    # The task key of a doubt, one per work.
    def self.task_key(key) = "doubt_#{key}"

    private
      attr_reader :staking

      def kind = staking.feature.kind

      def fixed? = staking.fixed.compact.size == 2
      def level? = staking.tolerance.present? && (staking.level_line? || kind == "ditch" || HOLDS_WATER.include?(kind)) && staking.stakes.size > 1
      def soil? = DUG.include?(kind)
      def water_path? = Earthworks::RainCheck.applies_to?(staking.feature)
      def cables? = DUG.include?(kind) || staking.shape == "corners" || staking.networks.known?
      def sun? = %w[shelter greenhouse shed raised_bed bench light_dwelling tiny_house].include?(kind)
      def walk? = staking.feature.layer == "access" && staking.shape == "line"
      def crown? = staking.feature.layer == "plants" || %w[hedge windbreak].include?(kind)

      def build(key)
        asked = tasks[self.class.task_key(key)]
        asked ||= Earthworks::RainCheck.for_feature(staking.feature) if key == "water_path"
        Doubt.new(key:, title: text(key, :title), body: text(key, :body), moment: text(key, :moment), on: day(key), task_id: asked&.id, done: asked&.done? || nil)
      end

      def tasks
        @tasks ||= Task.where(map_id: staking.map.id, key: KEYS.map { self.class.task_key(_1) }).about(staking.features.map(&:id)).index_by(&:key)
      end

      def text(key, part)
        variant = part == :moment ? moment(key) : body_of(key)
        base = "field_day.doubts.#{key}.#{part}"
        value = I18n.t(base, **figures)
        value.is_a?(Hash) ? I18n.t("#{base}.#{variant}", **figures) : value
      end

      def body_of(key)
        case key
        when "level" then staking.level_line? ? :level_line : (HOLDS_WATER.include?(kind) ? rim : :ditch)
        when "soil" then HOLDS_WATER.include?(kind) ? :holds : :drinks
        # That there is one, never which nor where: these words go into the tasks and on paper.
        when "cables" then staking.networks.known? ? :known : :unknown
        end
      end

      # Water lies flat: a rim that differs by more than the relief's own doubt
      # leaves by its lowest stake, and that is known before going out.
      def rim = staking.shape != "line" && staking.drop.to_f > staking.tolerance.metres * 2 ? :rim_slopes : :rim

      # When it is worth going: this week, or the month that will tell.
      def moment(key)
        case key
        when "soil" then WET_MONTHS.include?(@saturday.month) ? :now : :later
        when "sun" then LOW_SUN_MONTHS.include?(@saturday.month) ? :now : :later
        end
      end

      def day(key)
        case key
        when "fixed", "level", "walk", "crown" then @saturday
        when "soil" then WET_MONTHS.include?(@saturday.month) ? @saturday : nil
        when "sun" then LOW_SUN_MONTHS.include?(@saturday.month) ? @saturday : Date.new(@saturday.year, 12, 21)
        end
      end

      def figures
        @figures ||= begin
          a, b = staking.fixed
          {
            a: a&.label, b: b&.label, between: staking.between,
            cm: staking.tolerance&.centimetres, drop: (staking.drop.to_f * 100).round, lowest: staking.lowest, source: staking.tolerance&.source.to_s
          }
        end
      end
  end
end
