require "test_helper"

class Collab::MessageFormatTest < ActiveSupport::TestCase
  CASES = JSON.parse(Rails.root.join("test/fixtures/files/message_format_cases.json").read)

  # « les deux » tags of neighbouring stretches count as one.
  def merged(html) = html.gsub(%r{</(strong|em|s)>(<(?!/)[^>]+>)?<\1>}, '\2').gsub("&#39;", "'")

  test "reads the shared cases as the website and the phone app do" do
    CASES.each do |example|
      assert_equal merged(example["html"]), merged(Collab::MessageFormat.html(example["body"])), example["body"]
      assert_equal example["plain"], Collab::MessageFormat.plain(example["body"]), example["body"]
    end
  end

  test "an excerpt is one line without signs" do
    assert_equal "À prendre : - bêches - gants", Collab::MessageFormat.excerpt("À prendre :\n- bêches\n- **gants**", 80)
  end

  test "the block draws the text inside the marks" do
    html = Collab::MessageFormat.html("**@Lou** vient") { |text| ERB::Util.html_escape(text.upcase) }
    assert_equal "<p><strong>@LOU</strong> VIENT</p>", html
  end

  test "never lets HTML through" do
    html = Collab::MessageFormat.html("**<script>x</script>**\n- <img src=x>")
    assert_no_match(/<script|<img/, html)
    assert html.html_safe?
  end

  test "a long message full of signs stays quick" do
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    Collab::MessageFormat.html("*é " * 1_600)
    assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - started, :<, 2
  end
end
