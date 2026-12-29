# Semisto's phasing of a design (« Proposer un phasage »), in the order a
# permaculture designer builds a place: water, earthworks and access in the
# dry season, then the hedges, windbreaks and structure trees with the
# nitrogen fixers that will shelter them in the first dormant season, the
# low layers the following spring, and the fruit trees and shrubs the next
# winter, once the support plants are in. A project to be built « in one go »
# (project sheet) plants every woody plant in the first winter.
#
# Only work still to do and not yet in a phase is placed; a phase that would
# stay empty is not created; phases already made by an earlier proposal
# (same key) are reused, so it can run again after new elements are drawn.
#
#   Implementation::Proposal.new(map, today: Date.current).run! # => { created: 3, assigned: 42 }
#
# `steps` says what it would write without writing it, and `write!` which
# phases it made and what each earlier one took, so it can be taken back
# (FieldDay::Phasing).
module Implementation
  class Proposal
    # key => [first month, last month] of its working window.
    WINDOWS = {
      "earth" => [ 8, 10 ],
      "structure" => [ 11, 3 ],
      "understory" => [ 4, 5 ],
      "fruit" => [ 11, 3 ]
    }.freeze
    ORDER = WINDOWS.keys.freeze
    # A season that ends sooner than this after today waits for next year.
    MIN_DAYS = 28

    # What is built when the soil carries, and what no season asks for: a bench
    # or a fire pit is no work of the planting winter.
    EARTH_STRUCTURES = %w[mound terrace graded_terrace graded_profile raised_bed compost shed greenhouse cold_frame shelter fruit_store playground pontoon
                          herb_spiral sandpit compost_toilet light_dwelling tiny_house living_wagon caravan mobile_home solar_panels wood_store oven gathering_circle treehouse
                          animal_shelter mulch_area bench table fire_pit hammock swing disc_golf insect_hotel wood_pile stone_pile perch].freeze
    STRUCTURE_KINDS = %w[hedge windbreak fence gate hedge_bank dead_hedge].freeze

    attr_reader :map

    def initialize(map, today: Date.current, by: nil)
      @map = map
      @today = today
      @by = by
    end

    # One phase of the proposal: `phase` when an earlier one takes these items.
    Step = Data.define(:key, :phase, :starts_on, :ends_on, :items) do
      def name = phase&.name || I18n.t("implementation.proposal.phases.#{key}")
      def notes = I18n.t("implementation.proposal.notes.#{key}")
    end

    # What it would write, in order.
    def steps
      @steps ||= begin
        plan = Plan.new(map)
        known = plan.phases.map(&:id).to_set
        buckets = plan.items.reject { _1.done || known.include?(_1.phase_id) }.group_by { bucket(_1, plan.sheet[:phasing]) }
        cursor = start_date(plan.sheet[:start_year])
        ORDER.filter_map do |key|
          phase = plan.phases.find { _1.key == key }
          items = Array(buckets[key])
          next if phase.nil? && items.empty?
          starts_on, ends_on = phase ? [ phase.starts_on, phase.ends_on ] : window(key, cursor)
          cursor = ends_on + 1
          Step.new(key:, phase:, starts_on:, ends_on:, items:) if items.any?
        end
      end
    end

    def run! = write!.slice(:created, :assigned)

    # { created:, assigned:, phases: ids made, taken: { id of an earlier phase => element ids } }
    def write!
      phases = []
      taken = {}
      ImplementationPhase.transaction do
        steps.each do |step|
          phase = step.phase || map.implementation_phases.create!(key: step.key, name: step.name, notes: step.notes, starts_on: step.starts_on, ends_on: step.ends_on)
          step.phase ? taken[phase.id] = step.items.map(&:id) : phases << phase.id
          step.items.each do |item|
            feature = map.features.find(item.id)
            feature.update!(properties: feature.properties.merge("phase_id" => phase.id), updated_by: @by)
          end
        end
      end
      { created: phases.size, assigned: steps.sum { _1.items.size }, phases:, taken: }
    end

    private
      def bucket(item, phasing)
        case item.layer
        when "water" then item.kind == "hedge_bank" ? "structure" : "earth"
        when "access", "networks" then "earth"
        when "animals" then phasing == "one_go" ? "structure" : "fruit"
        when "structures"
          return "structure" if STRUCTURE_KINDS.include?(item.kind)
          EARTH_STRUCTURES.include?(item.kind) ? "earth" : "structure"
        else
          plant_bucket(item, phasing)
        end
      end

      def plant_bucket(item, phasing)
        return "understory" unless Plan::WOODY_STRATA.include?(item.strata)
        return "structure" if phasing == "one_go" || item.nitrogen || item.strata == "canopy"
        "fruit"
      end

      # The project sheet's start year when it lies ahead, else today.
      def start_date(start_year)
        start_year.to_i > @today.year ? Date.new(start_year.to_i, 1, 1) : @today
      end

      # The first window of that season that still leaves MIN_DAYS of work
      # after `from`; a window already under way starts on `from`.
      def window(key, from)
        first, last = WINDOWS.fetch(key)
        [ from.year - 1, from.year, from.year + 1 ].each do |year|
          starts_on = Date.new(year, first, 1)
          ends_on = Date.new(last < first ? year + 1 : year, last, 1).end_of_month
          next if ends_on < from + MIN_DAYS
          return [ [ starts_on, from ].max, ends_on ]
        end
      end
  end
end
