require "test_helper"
require_relative "../test_helpers/collab_test_helper"

class CommentTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper
  setup do
    @map = maps(:ahinvaux)
    @owner = users(:michael)
    @alice = users(:alice) # viewer
    @feature = with_feature(@map)
  end

  test "Comment.importing saves quietly: no mention, follow, e-mail or live relay" do
    map = maps(:ahinvaux)
    assert_no_enqueued_jobs do
      assert_no_difference -> { CommentSubscription.count } do
        Comment.importing do
          comment = Comment.create!(commentable: map, author: users(:michael), body: "Bonjour @Alice", created_at: 2.years.ago)
          assert comment.imported?
          assert_empty comment.mentioned_user_ids
        end
      end
    end
    assert_not Comment.importing?
    assert_not Comment.new.imported?
  end

  test "a comment hangs on the map or on a feature and keeps the map it belongs to" do
    on_map = Comment.create!(commentable: @map, author: @owner, body: "Bonjour")
    on_feature = Comment.create!(commentable: @feature, author: @alice, body: "Beau noyer")
    assert_equal @map, on_map.map
    assert_equal @map, on_feature.map
    assert_equal [ on_feature ], @feature.comments.to_a
    assert_equal 2, @map.discussion_comments.count
  end

  test "a feature of another map is refused" do
    other = Map.create!(name: "Autre", owner: users(:bob), region: regions(:wallonia))
    foreign = with_feature(other)
    comment = Comment.new(commentable: foreign, map: @map, author: @owner, body: "x")
    assert_not comment.valid?
    assert comment.errors.of_kind?(:commentable, :invalid)
  end

  test "body is required, trimmed, bounded and cleaned of control characters" do
    assert_not Comment.new(commentable: @map, author: @owner, body: "   ").valid?
    assert_not Comment.new(commentable: @map, author: @owner, body: "a" * 5001).valid?
    comment = Comment.create!(commentable: @map, author: @owner, body: "  ligne 1\r\nligne\u0000 2  ")
    assert_equal "ligne 1\nligne 2", comment.body
  end

  test "mentions are resolved on the server against the people who can open the map" do
    comment = Comment.create!(commentable: @feature, author: @owner, body: "@Alice peux-tu regarder ? cc @Bob")
    assert_equal [ @alice.id ], comment.mentioned_user_ids, "Bob has no access, he cannot be mentioned"
  end

  test "in the map's discussion, only its members can be mentioned" do
    comment = Comment.create!(commentable: @map, author: @owner, body: "@Alice peux-tu regarder ?")
    assert_empty comment.mentioned_user_ids, "a viewer outside the discussion is not reachable there"
    @map.memberships.find_by(user: @alice).update!(chat_access: true)
    comment.update!(body: "@Alice et maintenant ?")
    assert_equal [ @alice.id ], comment.mentioned_user_ids
  end

  test "team members can be mentioned too" do
    team = Organization.create!(name: "Semisto")
    team.memberships.create!(user: users(:bob), role: "designer")
    @map.update!(organization: team)
    comment = Comment.create!(commentable: @map, author: @owner, body: "Salut @Bob")
    assert_equal [ users(:bob).id ], comment.mentioned_user_ids
  end

  test "authors and mentioned users are subscribed automatically" do
    Comment.create!(commentable: @feature, author: @owner, body: "Pour @Alice")
    assert CommentSubscription.subscribed?(@owner, @feature)
    assert CommentSubscription.subscribed?(@alice, @feature)
    assert_not CommentSubscription.subscribed?(@alice, @map)
  end

  test "editing sets edited_at, re-resolves mentions and subscribes new ones" do
    comment = Comment.create!(commentable: @feature, author: @owner, body: "Hello")
    assert_not comment.edited?
    comment.update!(body: "Hello @Alice")
    assert comment.edited?
    assert_equal [ @alice.id ], comment.mentioned_user_ids
    assert_equal [ @alice.id ], comment.newly_mentioned_ids
    assert CommentSubscription.subscribed?(@alice, @feature)
  end

  test "soft delete keeps the row and hides it" do
    comment = Comment.create!(commentable: @map, author: @owner, body: "Oups")
    comment.soft_delete!
    assert comment.deleted?
    assert_not_includes Comment.visible, comment
    assert Comment.exists?(comment.id)
  end

  test "applause: one per user per comment" do
    comment = Comment.create!(commentable: @map, author: @owner, body: "Bravo")
    comment.applauses.create!(user: @alice)
    assert_not comment.applauses.build(user: @alice).valid?
    assert_raises(ActiveRecord::RecordNotUnique) do
      Applause.transaction(requires_new: true) { comment.applauses.new(user: @alice).save!(validate: false) }
    end
    comment.applauses.create!(user: @owner)
    assert_equal 2, comment.applauses.count
  end

  test "deleting a feature deletes its discussion" do
    Comment.create!(commentable: @feature, author: @owner, body: "Bye")
    assert_difference -> { Comment.count }, -1 do
      @feature.destroy!
    end
  end

  test "subscription: one per user and thread; subscribe is idempotent" do
    CommentSubscription.subscribe(@alice, @map)
    assert_no_difference -> { CommentSubscription.count } do
      CommentSubscription.subscribe(@alice, @map)
    end
    CommentSubscription.unsubscribe(@alice, @map)
    assert_not CommentSubscription.subscribed?(@alice, @map)
  end

  test "reads: mark! upserts one row per user and thread" do
    CommentRead.mark!(@alice, @map, at: 2.hours.ago)
    CommentRead.mark!(@alice, @map, at: 1.hour.ago)
    assert_equal 1, CommentRead.where(user: @alice).count
    assert_in_delta 1.hour.ago, CommentRead.find_by(user: @alice).last_read_at, 5
  end

  test "Commentable only resolves whitelisted types of the map" do
    assert_equal @feature, Commentable.find_in_map(@map, "MapFeature", @feature.id)
    assert_equal @map, Commentable.find_in_map(@map, "Map", @map.id)
    assert_nil Commentable.find_in_map(@map, "User", @alice.id)
    assert_nil Commentable.find_in_map(@map, "Kernel", 1)
    other = Map.create!(name: "Autre", owner: users(:bob), region: regions(:wallonia))
    assert_nil Commentable.find_in_map(@map, "MapFeature", with_feature(other).id)
    assert_nil Commentable.find_in_map(@map, "Map", other.id)
  end

  test "a thread has one level, inside one live discussion" do
    first = Comment.create!(commentable: @map, author: @owner, body: "La mare déborde")
    answer = Comment.create!(commentable: @map, author: @owner, body: "Depuis hier", parent: first)
    again = Comment.create!(commentable: @map, author: @owner, body: "Oui", parent: answer)
    assert_equal first, again.parent, "answering an answer joins the same thread"

    feature = with_feature(@map)
    remark = Comment.create!(commentable: feature, author: @owner, body: "Sur l'élément")
    assert_not Comment.new(commentable: feature, author: @owner, body: "Non", parent: remark).valid?
    assert_not Comment.new(commentable: @map, author: @owner, body: "Non", parent: remark).valid?
  end

  test "a deleted message is shown while someone's answer to it is" do
    first = Comment.create!(commentable: @map, author: @owner, body: "La mare déborde")
    answer = Comment.create!(commentable: @map, author: @owner, body: "Depuis hier", parent: first)
    first.soft_delete!
    assert_equal [ first, answer ], @map.discussion_comments.shown.order(:id).to_a
    assert_equal "upsert", first.live_change[:type]
    answer.soft_delete!
    assert_empty @map.discussion_comments.shown
    assert_equal "delete", first.reload.live_change[:type]
  end
end
