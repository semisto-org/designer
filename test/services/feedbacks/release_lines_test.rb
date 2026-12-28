require "test_helper"

class Feedbacks::ReleaseLinesTest < ActiveSupport::TestCase
  test "reads the feedback ids and the sentence in each language" do
    result = Feedbacks::ReleaseLines.parse(<<~TEXT)
      Plan PDF at scale down to 1:20 (#580)

      Eric's feedback on the plan at scale.

      Feedback: 12, #34
      - feedback-FR: Le plan descend au 1:20.
      Retour-nl:   Het plan gaat tot 1:20.
      Feedback: 12
    TEXT
    assert_equal [ 12, 34 ], result.ids
    sentences = { "fr" => "Le plan descend au 1:20.", "nl" => "Het plan gaat tot 1:20." }
    assert_equal({ 12 => sentences, 34 => sentences }, result.notes)
    assert result.any?
  end

  test "two feedbacks with their own sentences keep them apart" do
    result = Feedbacks::ReleaseLines.parse(<<~TEXT)
      Feedback: 24
      Feedback-fr: Les étiquettes s'impriment.
      Feedback-nl: De labels worden afgedrukt.

      Feedback: 23
      Feedback-fr: Le plan descend au 1:20.
    TEXT
    assert_equal({ 24 => { "fr" => "Les étiquettes s'impriment.", "nl" => "De labels worden afgedrukt." },
                   23 => { "fr" => "Le plan descend au 1:20." } }, result.notes)
  end

  test "a sentence written before the id goes to the first feedback named" do
    result = Feedbacks::ReleaseLines.parse("Feedback-fr: Le plan descend au 1:20.\nFeedback: 12\nFeedback-nl: Het plan gaat tot 1:20.\nFeedback: 34")
    assert_equal({ 12 => { "fr" => "Le plan descend au 1:20.", "nl" => "Het plan gaat tot 1:20." }, 34 => {} }, result.notes)
  end

  test "prose after « Feedback: » is not an id" do
    result = Feedbacks::ReleaseLines.parse("Feedback: 3 points from Eric\nfeedback on the plan: 2 and 5")
    assert_empty result.ids
    assert_not result.any?
  end
end
