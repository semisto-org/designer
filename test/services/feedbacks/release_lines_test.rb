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
    assert_equal({ "fr" => "Le plan descend au 1:20.", "nl" => "Het plan gaat tot 1:20." }, result.note)
    assert result.any?
  end

  test "prose after « Feedback: » is not an id" do
    result = Feedbacks::ReleaseLines.parse("Feedback: 3 points from Eric\nfeedback on the plan: 2 and 5")
    assert_empty result.ids
    assert_not result.any?
  end
end
