# Spoken messages in a messages API (Voiced): takes the recording joined to
# a new message (`comment[voice]`, multipart), and gives its sound to whoever
# can read the message.
module VoicedMessages
  extend ActiveSupport::Concern

  # Long enough to pause a message and come back to it.
  VOICE_LINK_LIFETIME = 1.hour

  included do
    include ActiveStorage::SetCurrent
  end

  private
    # False, with the refusal rendered, when no sound can be read in what was sent.
    def take_voice(message)
      upload = params.require(:comment)[:voice].presence or return true
      if (recording = read_voice(upload))
        message.voice_recording = recording
        return true
      end
      refuse_voice
      false
    end

    def read_voice(upload) = (Collab::VoiceRecording.read(upload.tempfile.path) if upload.respond_to?(:tempfile))
    def refuse_voice = render(json: { message: t("collab.chat.errors.voice") }, status: :unprocessable_entity)

    # The browser follows the redirect; the phone app asks for JSON and hands
    # the link, short-lived, to its player.
    def serve_voice(message)
      return head :not_found if message.deleted? || !message.voice.attached?
      url = stored_file_url(message.voice, expires_in: VOICE_LINK_LIFETIME)
      return render(json: { url: }) if request.format.json?
      redirect_to url, allow_other_host: true
    end
end
