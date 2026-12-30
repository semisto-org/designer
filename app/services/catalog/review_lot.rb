module Catalog
  # The sheets a catalogue reviewer has in hand. They take a few at a time,
  # and what they take is theirs until they finish it, give it back, or leave
  # it untouched for a week (PlantReview.release_stale!).
  #
  # What comes first: a sheet someone started and gave back, then a plant
  # already on a map, then a value a page contradicts, then the oldest. The
  # sheets nothing disputes come last: they can be accepted all at once.
  class ReviewLot
    SIZE = 10
    MAX_HELD = 30

    def initialize(user)
      @user = user
    end

    # What is still to do and what was finished since the lot was taken.
    def reviews
      @reviews ||= begin
        open = PlantReview.unfinished.where(user: @user).to_a
        lot_at = PlantReview.where(user: @user).maximum(:lot_at)
        done = lot_at ? PlantReview.where(user: @user, lot_at:).where.not(finished_at: nil).to_a : []
        (open + done).sort_by(&:id)
      end
    end

    # The questions of the other reviewers, oldest first.
    def questions = PlantReview.asking.where.not(asked_by_id: @user.id).or(PlantReview.asking.where(asked_by_id: nil)).order(:asked_at).to_a

    def self.free = PlantSpecies.proposed.where.not(id: PlantReview.taken.select(:species_id))

    def take!(size = SIZE)
      locked do
        room = [ size, MAX_HELD - PlantReview.held.where(user: @user).count ].min
        hold(self.class.free.order(Arel.sql(ORDER)).limit([ room, 0 ].max).to_a)
      end
    end

    # One species chosen in the stock. Nil when someone else has it.
    def claim!(species)
      locked { hold(self.class.free.where(id: species.id).to_a).first || PlantReview.held.find_by(user: @user, species:) }
    end

    # Gives back what is left, decisions kept for the next person.
    def release!
      @reviews = nil
      PlantReview.where(user: @user, finished_at: nil).update_all(user_id: nil, lot_at: nil, updated_at: Time.current)
    end

    ORDER = <<~SQL.squish.freeze
      EXISTS (SELECT 1 FROM plant_reviews r WHERE r.species_id = plant_species.id AND r.finished_at IS NULL) DESC,
      EXISTS (SELECT 1 FROM palette_items p WHERE p.species_id = plant_species.id) DESC,
      EXISTS (SELECT 1 FROM plant_value_checks c WHERE c.species_id = plant_species.id AND c.verdict = 'contradicted') DESC,
      plant_species.gbif_key IS NULL DESC, plant_species.created_at, plant_species.id
    SQL
    private_constant :ORDER

    private
      # One reviewer at a time picks, so two people never get the same sheet.
      def locked
        PlantReview.transaction do
          PlantReview.connection.execute("SELECT pg_advisory_xact_lock(hashtext('plant_reviews'))")
          PlantReview.release_stale!
          yield
        end
      end

      def hold(species)
        return [] if species.empty?
        @reviews = nil
        now = Time.current
        # Added to the lot in hand rather than starting another one.
        lot_at = PlantReview.held.where(user: @user).maximum(:lot_at) || now
        started = PlantReview.where(species_id: species.map(&:id), finished_at: nil).index_by(&:species_id)
        species.map do |s|
          review = started[s.id] || PlantReview.new(species: s)
          review.update!(user: @user, lot_at:, touched_at: now, latin_name: s.latin_name)
          review
        end
      end
  end
end
