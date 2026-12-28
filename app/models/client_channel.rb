# « Avec le client »: the second conversation of a project, between its team
# and the people it is designed for (Michael, 2026-12-24). On the team's side
# whoever edits the map reads and writes; a reader of the map does not even
# see it. On the other side, guests (ClientGuest) without an account.
#
# It is a discussion room like the map's own discussion and a team's channel
# and answers the same questions (see TeamChannel), for the people of the
# team only: the guests are reached by Clients::Delivery.
#
# It comes with the professional plans (Entitlements#client_channel?), those
# of the map's payer. A client never pays. When the plan ends it stays
# readable on both sides.
class ClientChannel < ApplicationRecord
  # A household, a school's committee: not a mailing list.
  MAX_GUESTS = 8

  belongs_to :map
  # Its messages go in one statement: what was spoken goes first.
  before_destroy -> { messages.with_attached_voice.where.not(voice_seconds: nil).find_each(&:erase_voice) }, prepend: true
  # The messages first: they point at the guests who wrote them.
  has_many :messages, class_name: "ClientMessage", dependent: :delete_all
  has_many :guests, class_name: "ClientGuest", dependent: :delete_all
  has_many :comment_reads, as: :commentable, dependent: :delete_all
  has_many :comment_subscriptions, as: :commentable, dependent: :delete_all

  # The channel of a map, made the first time someone needs it.
  def self.for(map)
    find_by(map_id: map.id) || create!(map:)
  rescue ActiveRecord::RecordNotUnique
    find_by!(map_id: map.id)
  end

  # The maps, among `maps`, whose client channel `user` reads: the ones they
  # edit (their own, by invitation, or through their team).
  def self.maps_read_by(user, maps = Map.active)
    maps.where(id: MapMembership.where(user:, role: %w[owner editor]).select(:map_id))
      .or(maps.where(owner_id: user.id))
      .or(maps.where(organization_id: user.organization_memberships.select(:organization_id)))
  end

  # Whether the map's page and « Messages » offer it to `user`.
  def self.shown_to?(user, map)
    return false if user.nil? || !map.editable_by?(user)
    Entitlements.for_map(map).client_channel? || ClientMessage.visible.joins(:client_channel).exists?(client_channels: { map_id: map.id })
  end

  def name = I18n.t("messages.client.room", map: map.name)
  def archived? = map.archived?

  # Written in, on both sides.
  def chat_open? = !archived? && Entitlements.for_map(map).client_channel?

  def chat_member?(user) = user.present? && map.editable_by?(user)

  def chat_participants
    people = User.where(id: map.memberships.where(role: %w[owner editor]).select(:user_id)).or(User.where(id: map.owner_id))
    return people unless map.organization_id
    people.or(User.where(id: OrganizationMembership.where(organization_id: map.organization_id).select(:user_id)))
  end

  # As for the map's discussion: on a team map whose project team is set, the
  # rest of the team only reads along (Map#chat_audience).
  def chat_audience = chat_participants.where(id: map.chat_audience.select(:id))
  def chat_audience?(user) = user.present? && chat_audience.exists?(id: user.id)
  def chat_messages = messages

  # Who speaks for the team on the guests' side: whoever invited them, while
  # they still work on the map, else its owner.
  def host_for(guest) = (guest.invited_by if chat_member?(guest.invited_by)) || map.owner

  def path = Rails.application.routes.url_helpers.messages_client_path(map_id)
end
