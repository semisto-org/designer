module Ideas
  # What is done to an idea itself in the 3D view (relief/ideas): another one
  # begun from the one looked at, one thrown away or taken back, the one kept
  # as the plan, a name. A step of the same history as the strokes, both ways:
  #
  #   begin { key, from }              another idea, a copy of `from`
  #   throw { id, plan, own }          aside for 30 days. `own` takes back a
  #                                    « begin »: refused once someone else has
  #                                    drawn in it. `plan` was made with it, to
  #                                    hold what there was: it goes too
  #   back  { id, plan, retained }     as it was, the same ids
  #   keep  { id, was }                this one is the plan
  #   name  { id, name, was }
  #
  # `was`, when a step is taken back: what this person had left there. If
  # someone has changed it since, theirs stays (Refused says so in words).
  # `token` as in Arrangement: sent again after a lost answer, done once.
  class Step
    DOES = %w[begin throw back keep name].freeze

    class Unreadable < StandardError; end
    class Refused < StandardError; end

    # `idea`: its id; `plan`: the idea made to hold the plan; `retained`: the
    # one thrown away was the plan.
    Result = Data.define(:features, :removed, :idea, :plan, :retained)

    def initialize(map:, user:)
      @map = map
      @user = user
    end

    def call(token:, act:)
      raise Unreadable unless DOES.include?(act["do"]) && token.present?

      key = "idea_step:#{map.id}:#{token}"
      map.with_lock do
        already_done(key) || send(:"#{act["do"]}!", act).tap do |result|
          IdempotentRequest.forget_old
          IdempotentRequest.create!(user:, key:, status: 200, body: result.to_h.merge(features: result.features.map(&:id)).to_json)
        end
      end
    end

    private
      attr_reader :map, :user

      def begin!(act)
        start = Start.new(map:, by: user)
        idea = start.call(from: act["from"])
        done(idea, features: idea.features.order(:id).to_a, plan: start.plan&.id)
      end

      def throw!(act)
        idea = there(act["id"])
        refuse(:others_drew) if act["own"] && (idea.retained? || touched_by_others?(idea))
        retained = idea.retained?
        removed = idea.throw!(by: user, taken_back: act["own"].present?)
        # What there was before the first idea has no name again, unless something is in it now.
        plan = map.variants.find_by(id: act["plan"]) if act["plan"]
        plan.throw!(by: user, taken_back: true) if plan && map.variants.count == 1 && plan.features.none?
        done(idea, removed:, plan: plan&.id, retained:)
      end

      def back!(act)
        ideas = [ act["plan"], act["id"] ].compact.map { |id| map.variants.unscope(where: :deleted_at).find_by(id:) or refuse(:gone) }
        aside = ideas.select(&:thrown?)
        refuse(:gone) if aside.any? { _1.deleted_at < MapVariant::KEEP_FOR.ago }
        refuse(:too_many, count: MapVariant::MAX_PER_MAP) if map.variants.count + aside.size > MapVariant::MAX_PER_MAP

        features = aside.flat_map { |idea| idea.bring_back!(by: user, retained: act["retained"] == true && idea == ideas.last) }
        done(ideas.last, features:, plan: act["plan"])
      end

      def keep!(act)
        idea = there(act["id"])
        refuse(:kept_since) if act["was"] && !idea.retained? && map.variants.retained.pick(:id) != act["was"]
        idea.retain!
        done(idea)
      end

      def name!(act)
        idea = there(act["id"])
        refuse(:named_since) if act["was"] && [ act["was"], act["name"] ].exclude?(idea.name)
        idea.update!(name: act["name"].to_s)
        done(idea)
      end

      def done(idea, features: [], removed: [], plan: nil, retained: false) = Result.new(features:, removed:, idea: idea.id, plan:, retained:)

      def there(id) = map.variants.find_by(id:) || refuse(:gone)

      def touched_by_others?(idea) = idea.features.where("updated_by_id IS DISTINCT FROM ?", user.id).exists?

      def refuse(why, **values) = raise(Refused, I18n.t("relief_ideas.refused.#{why}", **values))

      def already_done(key)
        done = IdempotentRequest.find_by(user:, key:) or return
        body = JSON.parse(done.body).symbolize_keys
        Result.new(**body, features: map.features.where(id: body[:features]).order(:id).to_a)
      end
  end
end
