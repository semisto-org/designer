# Discussion e-mails. Both link back to the thread on the map.
class CommentMailer < ApplicationMailer
  helper CommentsHelper

  def mentioned(comment, user)
    prepare(comment, user)
    return if comment.deleted?
    show_place(@map)
    mail to: user.email_address, subject: t(".subject", author: @author_name, title: @title)
  end

  def new_comment(comment, user)
    prepare(comment, user)
    return if comment.deleted?
    show_place(@map)
    mail to: user.email_address, subject: t(".subject", author: @author_name, title: @title)
  end

  # The unread messages of the map's live discussion, gathered an hour after
  # the first one (Collab::ChatDigest).
  def chat_digest(map, user, comment_ids)
    @map = map
    @user = user
    @comments = map.comments.visible.where(id: comment_ids).chronological.includes(:author, :agent, parent: %i[author agent]).to_a
    return if @comments.empty?
    @url = map_url(map, discussion: map.comment_key)
    show_place(map)
    mail to: user.email_address, subject: t(".subject", count: @comments.size, map: map.name)
  end

  # The same two e-mails for a team's channel (TeamChannel).
  def channel_mention(message, user)
    return if message.deleted?
    @comment = message
    @author_name = message.author_name
    @channel = message.team_channel
    @url = messages_channel_url(@channel, message: message.id)
    mail to: user.email_address, subject: t(".subject", author: @author_name, channel: @channel.name)
  end

  def channel_digest(channel, user, message_ids)
    @channel = channel
    @comments = channel.messages.visible.where(id: message_ids).chronological.includes(:author, parent: :author).to_a
    return if @comments.empty?
    @url = messages_channel_url(channel)
    mail to: user.email_address, subject: t(".subject", count: @comments.size, channel: channel.name)
  end

  # And for a project's client channel (ClientChannel): the team's side.
  def client_mention(message, user)
    return if message.deleted?
    @comment = message
    @author_name = message.author_name
    @map = message.client_channel.map
    @url = messages_client_url(@map, message: message.id)
    show_place(@map)
    mail to: user.email_address, subject: t(".subject", author: @author_name, map: @map.name)
  end

  def client_digest(channel, user, message_ids)
    @map = channel.map
    @comments = channel.messages.visible.where(id: message_ids).chronological.includes(:author, :client_guest, parent: %i[author client_guest map_photo map_document]).to_a
    return if @comments.empty?
    @url = messages_client_url(@map)
    show_place(@map)
    mail to: user.email_address, subject: t(".subject", count: @comments.size, map: @map.name)
  end

  private
    def prepare(comment, user)
      @comment = comment
      @user = user
      @author_name = comment.author_name
      @map = comment.map
      @title = comment.commentable.comment_title
      @thread_title = comment.commentable.is_a?(Map) ? "« #{@map.name} »" : t("comment_mailer.on_element", title: @title, map: @map.name)
      @url = URI.join(root_url, comment.commentable.comment_path(anchor: "comment-#{comment.id}")).to_s
    end
end
