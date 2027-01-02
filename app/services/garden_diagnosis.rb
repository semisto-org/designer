# The garden diagnosis (« Diagnostic du jardin », Michael, January 2027): the
# plan read again before planting, as a Semisto guide would. It gathers what
# Terranova already computes, each in its corner (Risks::Assessment,
# Sun::PlantSun, soil samples, relief, climate), into one short list of
# remarks: what to correct before planting (`now`), what to keep an eye on,
# and what is already well thought out.
#
# Every remark says why, where Terranova read it (`source`), what to go and
# look at outdoors (`go`) and the gesture that answers it (`action`): the
# decision stays with the person. « J'ai vu » is the same tick as on the
# « Risques extrêmes » panel (MapRiskCheck), by the same stable keys.
#
# The whole diagnosis comes with the paid plans (Entitlements#diagnosis?). On
# the free plan the remarks about safety are read in full, always, and the
# others only by their subject and number (`locked`): the texts never leave
# the server.
#
#   GardenDiagnosis.new(map, include_networks: true).as_json
#   # => { entitled: true, readAt: "…", remarks: [{ key:, theme:, now:, …, seen: }], locked: [], goodPoints: [ … ], plan: { … } }
class GardenDiagnosis
  THEMES = %w[safety sun soil water frost wind climate].freeze
  CACHE_FOR = 12.hours

  Remark = Data.define(:key, :theme, :now, :severity, :feature_ids, :point, :title, :why, :todo, :source, :go, :action) do
    def safety? = theme == "safety"
  end

  def initialize(map, include_networks: false, entitled: Entitlements.for_map(map).diagnosis?, today: Date.current, **reading)
    @map = map
    @include_networks = include_networks
    @entitled = entitled
    @today = today
    @reading = reading
  end

  def as_json(*)
    full = cached
    remarks = full[:remarks].map { _1.merge(seen: seen(_1)) }
    return full.merge(entitled: true, remarks:, locked: []) if @entitled

    safety, others = remarks.partition { _1[:theme] == "safety" }
    full.merge(entitled: false, remarks: safety, locked: others.group_by { _1[:theme] }.map { |theme, list| { theme:, count: list.size } },
               plan: full[:plan].merge(beds: []))
  end

  private
    def cached
      return read if @reading.any?
      Rails.cache.fetch(cache_key, expires_in: CACHE_FOR) { read }
    end

    def read
      sun = @reading[:sun] || Sun::PlantSun.new(@map, today: @today)
      plan = Plan.new(@map, sun:, include_networks: @include_networks)
      remarks = Remarks.new(@map, sun:, plan:, include_networks: @include_networks, today: @today, **@reading.except(:sun)).all
      {
        readAt: Time.current.iso8601,
        remarks: remarks.map { _1.to_h.transform_keys { |key| key.to_s.camelize(:lower).to_sym } },
        goodPoints: GoodPoints.new(@map, sun:, plan:, today: @today, **@reading.slice(:observed)).all,
        plan: plan.as_json
      }
    end

    # Anything drawn, measured or imported since makes a new reading.
    def cache_key
      features = @map.features.pick(Arel.sql("COUNT(*)"), Arel.sql("MAX(map_features.updated_at)"))
      samples = @map.soil_samples.pick(Arel.sql("COUNT(*)"), Arel.sql("MAX(soil_samples.updated_at)"))
      variant = @map.variants.retained.pick(:id)
      [ "garden_diagnosis/1", @map.id, @map.updated_at.to_f, *features.map(&:to_s), *samples.map(&:to_s), variant, @map.terrain&.version,
        @include_networks, Entitlements.for_map(@map).analyses?, I18n.locale, @today.iso8601 ]
    end

    def seen(remark)
      check = checks[remark[:key]]
      check.as_json if check&.covers?(Seen.new(remark[:severity], remark[:featureIds]))
    end

    Seen = Data.define(:severity, :feature_ids)

    def checks = @checks ||= @map.risk_checks.includes(:user).index_by(&:key)
end
