module Mcp
  module Tools
    # « Relecture du catalogue », for the catalogue reviewers: how many sheets
    # wait, the ones this person has in hand with what is left to settle, and
    # the questions of their colleagues. With plant_id, one proposed species
    # value by value, with what each page says of it. Read only: a person
    # settles the values and publishes the sheet, on the screen.
    class GetPlantReviews < Base
      arguments(properties: { plant_id: { type: "integer", minimum: 1, description: :plant_id } })
      hints

      def perform(plant_id: nil)
        raise ToolError, t("errors.not_a_reviewer") unless user.can_review_catalogue?
        return one(plant_id) if plant_id

        lot = Catalog::ReviewLot.new(user)
        {
          free: Catalog::ReviewLot.free.count, corrections: PlantCorrection.pending.count,
          in_hand: sheets(lot.reviews.reject(&:finished?)), questions: sheets(lot.questions), url: "#{origin}/plants/review"
        }
      end

      private
        def one(id)
          species = PlantSpecies.proposed.find_by(id:) or raise ToolError, t("errors.plant_review_not_found", id:)
          sheet = Catalog::ReviewSheet.for_reviews([ PlantReview.unfinished.find_by(species:) || PlantReview.new(species:, latin_name: species.latin_name) ]).first
          data = sheet.as_json
          data.slice(:id, :latinName, :commonName, :family, :otherNames, :proposedBy, :mapsCount, :naming, :question)
              .merge(toDecide: sheet.undecided, decided: data[:decisions], fields: data[:fields], url: url(species.id)).compact_blank
        end

        def sheets(reviews)
          Catalog::ReviewSheet.for_reviews(reviews).select(&:species).map do |sheet|
            { id: sheet.species.id, latin_name: sheet.species.latin_name, common_name: sheet.species.common_name,
              to_decide: sheet.undecided, question: sheet.review.question, answer: sheet.review.answer, url: url(sheet.species.id) }.compact
          end
        end

        def url(id) = "#{origin}/plants/review?sheet=#{id}"

        def summarize_result(data) = data[:fields] ? { plant_id: data[:id] } : { in_hand: data[:in_hand].size }
    end
  end
end
