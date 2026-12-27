# One message of a discussion thread. Plain text with a few signs of Markdown
# (Collab::MessageFormat); @mentions are resolved on the server against the
# people who can open the map. Deleting is soft.
#
# The comments on the map itself are its live discussion (« Discussion de la
# carte », `chat?`): only its members read them (Map#chat_member?), they are
# relayed live (MapChatChannel) and e-mailed as a digest (Collab::ChatDigest)
# rather than one by one. Any message can point at the map: elements cited
# with « # » (`feature_ids`), a pinned spot (`location`), a photo and a
# document of any kind (kept out of the library until someone adds it). It
# is also the only one with threads (`parent`, Threaded) and spoken
# messages (`voice`, Voiced).
#
# Messages brought in from elsewhere (Imports::MySemisto::ChatImporter) are
# saved inside `Comment.importing { }`: they keep their original text and
# dates, follow nobody, mention nobody (person or colleague), e-mail nobody,
# ring no bell or phone, wake no colleague and are not relayed live.
class Comment < ApplicationRecord
  include PointLocation
  include Threaded
  include Voiced

  MAX_LENGTH = 5_000
  MAX_FEATURES = 20

  belongs_to :map
  belongs_to :commentable, polymorphic: true
  belongs_to :author, class_name: "User"
  belongs_to :map_photo, optional: true
  belongs_to :map_document, optional: true
  # Written by the team's colleague (TeamAgent) at the request of `author`,
  # the member who mentioned her or gave her the task.
  belongs_to :agent, class_name: "TeamAgent", optional: true
  has_many :applauses, dependent: :destroy
  # « À voir sur place »: the task this message was turned into.
  has_one :field_check, class_name: "Task", dependent: :nullify

  # Keep line breaks, drop control characters and surrounding blank space.
  normalizes :body, with: ->(b) { b.to_s.gsub(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, "").gsub("\r\n", "\n").strip }

  before_validation :set_map, on: :create
  validates :body, length: { maximum: MAX_LENGTH }
  validate :commentable_in_map
  validate :photo_in_map
  validate :document_in_map
  validate :threads_in_chat_only
  validate :voice_in_chat_only
  before_save :keep_features_of_map, if: -> { new_record? || will_save_change_to_feature_ids? }
  before_validation :mark_imported, on: :create
  before_save :resolve_mentions, if: -> { !imported? && (new_record? || will_save_change_to_body?) }
  before_update :stamp_edit, if: :will_save_change_to_body?
  after_save :subscribe_participants, unless: :imported?
  after_create_commit :notify_later, unless: :imported?
  after_create_commit :wake_colleague, if: -> { mentioned_agent_ids.any? && !imported? }
  after_update_commit :notify_new_mentions, if: -> { saved_change_to_body? && !imported? }
  after_commit :relay_live, if: -> { chat? && !imported? }

  thread_mattr_accessor :importing_messages, instance_accessor: false

  # Saves the comments created in the block quietly (see above). The mark
  # stays on each record, so callbacks that run at commit, after the block,
  # stay quiet too.
  def self.importing
    previous = importing_messages
    self.importing_messages = true
    yield
  ensure
    self.importing_messages = previous
  end

  def self.importing? = importing_messages == true

  scope :chronological, -> { order(:created_at, :id) }
  # What `user` did not write themselves: other people's messages, and the
  # colleague's answers to them.
  scope :not_written_by, ->(user) { where("comments.author_id <> ? OR comments.agent_id IS NOT NULL", user.id) }

  def by_agent? = agent_id.present?
  # Who signs the message, and the person who typed it (nobody, for the colleague).
  def author_name = by_agent? ? agent.name : author.display_name
  def human_author_id = by_agent? ? nil : author_id
  def written_by?(user) = !by_agent? && author_id == user&.id

  # Applauds it for `user` (once per person), or takes that back.
  def applaud!(user, clap)
    clap ? applauses.find_or_create_by!(user:) : applauses.where(user:).destroy_all
    reload
  end

  def chat? = commentable_type == "Map"
  # The discussion a chat message belongs to (a TeamMessage's is its channel).
  def room = map
  def edited? = edited_at.present?

  # A photo or a document says enough without a text, as a voice does (Voiced).
  def wordless? = super || map_photo.present? || map_document.present?

  def excerpt(length)
    super.presence || map_document&.title&.truncate(length) || (I18n.t("collab.chat.photo_excerpt") if map_photo) || ""
  end

  def imported? = @imported == true || Comment.importing?
  # A document joined only to this message goes with it; one added to the
  # library stays there.
  def soft_delete!
    transaction do
      update!(deleted_at: Time.current)
      erase_voice
      map_document.destroy! if map_document && !map_document.in_library?
    end
  end

  def mentioned_users
    mention_pool.where(id: mentioned_user_ids)
  end

  # The elements of the map this message cites, in the order of `feature_ids`.
  def cited_features
    return [] if feature_ids.empty?
    by_id = map.features.where(id: feature_ids).index_by(&:id)
    feature_ids.filter_map { |id| by_id[id] }
  end

  # Who a mention can reach: the discussion's members for the map's own
  # discussion, everyone with access for an element's thread.
  def mention_pool = chat? ? map.chat_participants : map.participants

  # A reader's (or a support role's) first message in an element's thread
  # reaches the map's owner, who follows the thread from then on: the first
  # question of a client must not wait for a designer to stumble on it.
  # `except` leaves out the comment being saved.
  def self.alerts_owner?(commentable, author, except: nil)
    map = commentable&.comment_map
    return false if map.nil? || commentable.is_a?(Map) || author.nil? || map.owner_id == author.id
    return false if map.editable_by?(author)
    commentable.comments.visible.where.not(id: except).none?
  end

  # Mentions that appeared in the last edit (new mentions get notified).
  def newly_mentioned_ids
    change = saved_change_to_mentioned_user_ids
    change ? mentioned_user_ids - change.first : []
  end

  # Tells the discussion's open tabs that this message changed (MapChatChannel).
  def relay_live
    MapChatChannel.broadcast_to(map, live_change)
  end

  private
    def mark_imported
      @imported = true if Comment.importing?
    end

    def set_map
      self.map ||= commentable&.comment_map
    end

    def commentable_in_map
      return if commentable.nil? || map.nil?
      errors.add(:commentable, :invalid) unless commentable.comment_map == map
    end

    def photo_in_map
      errors.add(:map_photo, :invalid) if map_photo && map && map_photo.map_id != map.id
    end

    def document_in_map
      errors.add(:map_document, :invalid) if map_document && map && map_document.map_id != map.id
    end

    # An element's discussion is a thread already.
    def threads_in_chat_only
      errors.add(:parent, :invalid) if parent_id && !(chat? && parent&.chat?)
    end

    def voice_in_chat_only
      errors.add(:voice, :invalid) if spoken? && !chat?
    end

    # Cited elements: those of this map only, each once, at most MAX_FEATURES.
    def keep_features_of_map
      ids = Array(feature_ids).map(&:to_i).uniq.first(MAX_FEATURES)
      kept = ids.empty? || map.nil? ? [] : map.features.where(id: ids).pluck(:id)
      self.feature_ids = ids & kept
    end

    def resolve_mentions
      self.mentioned_user_ids = Collab::Mentions.parse(body, mention_pool).map(&:id)
      # Her answer reaches the member who asked, as a mention would.
      self.mentioned_user_ids |= [ author_id ] if by_agent?
      # The colleague is woken by a member of her team, on a new message only
      # (an edit never wakes her), and never by her own words.
      return unless new_record?
      colleague = by_agent? ? nil : map&.colleague_for(author)
      self.mentioned_agent_ids = colleague&.mentioned_in?(body) ? [ colleague.id ] : []
    end

    def wake_colleague
      Agents::Wake.for_comment(self)
    end

    def stamp_edit
      self.edited_at = Time.current
    end

    # The author follows their own thread, and so do the people they mention
    # (and the owner, for a reader's first question: Comment.alerts_owner?).
    # The map's discussion has no follow list: its members get the digest.
    def subscribe_participants
      return if chat?
      ids = [ author_id ] + mentioned_user_ids
      ids << map.owner_id if saved_change_to_id? && Comment.alerts_owner?(commentable, author, except: id)
      User.where(id: ids).find_each do |user|
        CommentSubscription.subscribe(user, commentable)
      end
    end

    # E-mails go out through a job, once the comment is committed.
    def notify_later
      CommentNotificationJob.perform_later(self)
    end

    def notify_new_mentions
      ids = newly_mentioned_ids
      CommentNotificationJob.perform_later(self, only_mentions: ids) if ids.any?
    end
end
