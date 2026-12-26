require "test_helper"

class Collab::VoiceRecordingTest < ActiveSupport::TestCase
  test "what a browser or a phone records becomes one light sound, with its length and outline" do
    recording = read("voice.webm")
    assert_equal 2, recording.seconds
    assert_operator recording.peaks.size, :<=, Collab::VoiceRecording::BARS
    assert_equal 100, recording.peaks.max
    # Loud, then almost silent.
    assert_operator recording.peaks.first(20).min, :>, 50
    assert_operator recording.peaks.last(20).max, :<, 30
    assert_equal "ftyp", recording.data.byteslice(4, 4)

    assert_equal 1, read("visit.m4a").seconds
  end

  test "anything else is no recording" do
    assert_nil read("notes.txt")
    assert_nil read("terrain.jpg")
  end

  test "a playlist cannot make the server open another file" do
    Tempfile.create([ "list", ".m3u8" ]) do |list|
      list.write("#EXTM3U\n#EXTINF:2,\n#{file_fixture("voice.webm").expand_path}\n#EXT-X-ENDLIST\n")
      list.flush
      assert_nil Collab::VoiceRecording.read(list.path)
    end
  end

  private
    def read(name) = Collab::VoiceRecording.read(file_fixture(name).to_s)
end
