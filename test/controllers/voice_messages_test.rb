require "test_helper"
require_relative "../test_helpers/collab_test_helper"

# « Messages vocaux »: spoken in a map's discussion or a team's channel,
# heard by the people of that discussion only.
class VoiceMessagesTest < ActionDispatch::IntegrationTest
  setup do
    @map = maps(:ahinvaux)
    @owner = users(:michael)
    @viewer = users(:alice)
  end

  test "speaks in the map's discussion, in a thread, pinned; its members hear it" do
    first = Comment.create!(commentable: @map, author: @owner, body: "Et la mare ?")
    sign_in_as @owner
    speak lng: 4.88, lat: 50.3, parent_id: first.id
    assert_response :created
    assert_equal "", json["body"]
    assert_equal first.id, json["parentId"]
    assert_equal [ 4.88, 50.3 ], json["location"]
    assert_equal 2, json["voice"]["seconds"]
    assert_equal 100, json["voice"]["peaks"].max

    message = Comment.last
    assert_equal "audio/mp4", message.voice.content_type
    assert_equal "Message vocal (0:02)", message.excerpt(80)

    get json["voice"]["url"]
    assert_response :redirect
    follow_redirect!
    assert_response :success
    assert_equal "audio/mp4", response.media_type

    get voice_map_comment_path(@map, message, format: :json)
    assert_match "voice.m4a", json["url"]
  end

  test "someone outside the discussion hears nothing" do
    message = spoken
    sign_in_as @viewer
    get voice_map_comment_path(@map, message)
    assert_response :forbidden
    sign_in_as users(:bob)
    get voice_map_comment_path(@map, message)
    assert_response :not_found
  end

  test "what is not a sound is refused, and an empty message still is" do
    sign_in_as @owner
    assert_no_difference -> { Comment.count } do
      speak voice: fixture_file_upload("notes.txt", "audio/webm")
      assert_response :unprocessable_entity
      assert_equal I18n.t("collab.chat.errors.voice"), json["message"]
      speak voice: "nothing"
      assert_response :unprocessable_entity
      post map_comments_path(@map), params: { comment: { body: " " } }, as: :json
      assert_response :unprocessable_entity
    end
  end

  test "an element's thread stays written" do
    feature = with_feature(@map)
    sign_in_as @owner
    speak commentable_type: "MapFeature", commentable_id: feature.id
    assert_response :unprocessable_entity
  end

  test "deleted, the sound goes; answered, only its place stays" do
    message = spoken
    Comment.create!(commentable: @map, author: @viewer, body: "Entendu", parent: message)
    sign_in_as @owner
    perform_enqueued_jobs { delete map_comment_path(@map, message), as: :json }
    assert_response :no_content
    assert_not message.reload.voice.attached?
    get map_comment_path(@map, message), as: :json
    assert json["deleted"]
    assert_nil json["voice"]
    get voice_map_comment_path(@map, message)
    assert_response :not_found
  end

  test "lists, e-mails and the AI read « Message vocal » where there are no words" do
    message = spoken(author: @viewer)
    sign_in_as @owner
    get threads_map_comments_path(@map), as: :json
    assert_equal "Message vocal (0:02)", json["threads"].find { _1["type"] == "Map" }["preview"]
    assert_equal "Message vocal (0:02)", Collab::ChatInbox.new(@owner).items.find { _1.map == @map }.as_json[:last][:body]

    mail = CommentMailer.chat_digest(@map, @owner, [ message.id ])
    assert_match "Message vocal (0:02)", mail.html_part.decoded
    assert_match "Message vocal (0:02)", mail.text_part.decoded
  end

  test "speaks in a team's channel; removing the channel removes the sound" do
    team = Organization.create_with_admin!(@owner, name: "Semisto")
    channel = TeamChannel.general_for(team)
    sign_in_as @owner
    post channel_messages_path(channel), params: { comment: { voice: fixture_file_upload("voice.webm", "audio/webm") } }, headers: { "Accept" => "application/json" }
    assert_response :created
    assert_equal 2, json["voice"]["seconds"]
    get json["voice"]["url"]
    assert_response :redirect

    sign_in_as users(:bob)
    get voice_channel_message_path(channel, TeamMessage.last)
    assert_response :not_found
    assert_difference -> { ActiveStorage::Attachment.where(name: "voice").count }, -1 do
      channel.destroy!
    end
  end

  private
    def speak(voice: fixture_file_upload("voice.webm", "audio/webm"), **attributes)
      post map_comments_path(@map), params: { comment: { voice:, **attributes } }, headers: { "Accept" => "application/json" }
    end

    def spoken(author: @owner)
      Comment.new(commentable: @map, author:, body: nil).tap do |message|
        message.voice_recording = Collab::VoiceRecording.read(file_fixture("voice.webm").to_s)
        message.save!
      end
    end
end
