# A team's channel (TeamChannel), live: tells the tabs that show it that a
# message was posted, edited, applauded or deleted. As on MapChatChannel, no
# content travels: each tab reads the message with its own rights.
class TeamChannelChannel < ApplicationCable::Channel
  def subscribed
    channel = TeamChannel.find_by(id: params[:channel_id])
    if channel&.chat_member?(current_user)
      stream_for channel
    else
      reject
    end
  end
end
