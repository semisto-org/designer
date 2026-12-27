module Collab
  # A message on a map of a team linked to My Semisto (HubLink): its members who
  # follow their discussions over there are warned by that app alone (Michael,
  # 2026-12-25), by their level on the map as here. Clients, guests, and members
  # My Semisto does not know are still warned from here; so is everyone while it
  # does not answer.
  #
  # The phones that have this app keep ringing from here (ChatPush): My Semisto
  # is told, and leaves them alone.
  class HubAlert
    EXCERPT = 160

    def initialize(comment, provider: Providers::MySemisto.new)
      @comment = comment
      @map = comment.map
      @provider = provider
    end

    # Hands over those of `users` who read there; returns the ids it warns.
    def deliver(users)
      link = @map.organization&.hub_link
      memberships = link ? @map.organization.memberships.in_hub.where(user_id: users.map(&:id)).index_by(&:user_id) : {}
      people = users.select { |user| memberships.key?(user.id) }
      return [] if people.empty?

      taken = @provider.alert(link, payload(people)) & people.map(&:id)
      # Someone it no longer knows (they changed address) is warned from here again.
      OrganizationMembership.where(id: memberships.except(*taken).values.map(&:id)).update_all(hub_seen_at: nil)
      people.each { |user| told!(user) if taken.include?(user.id) }
      taken
    rescue Providers::MySemisto::Unavailable => error
      Rails.logger.warn("[hub alert] #{error.message}")
      []
    end

    private
      def payload(people)
        with_phone = PushDevice.where(user_id: people.map(&:id)).distinct.pluck(:user_id).to_set
        {
          map: { id: @map.id, name: @map.name },
          message: { id: @comment.id, parent_id: @comment.parent_id, author: @comment.author_name, excerpt: @comment.excerpt(EXCERPT) },
          people: people.map do |user|
            {
              id: user.id, email: user.email_address, mentioned: @comment.mentioned_user_ids.include?(user.id),
              phone: user.chat_notify_push && with_phone.include?(user.id) && Providers::ExpoPush.configured?, emails: user.comment_emails
            }
          end
        }
      end

      # The digest leaves out what they were told of over there.
      def told!(user)
        until_now = @comment.created_at + 0.001
        read = CommentRead.find_by(user:, commentable: @map) || CommentRead.new(user:, commentable: @map, last_read_at: Time.at(0))
        read.update!(emailed_until: until_now) if read.emailed_until.nil? || read.emailed_until < until_now
      end
  end
end
