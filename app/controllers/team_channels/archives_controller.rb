# Puts a channel away (create) or brings it back (destroy). Its messages
# stay readable; nothing is deleted.
module TeamChannels
  class ArchivesController < ApplicationController
    include TeamChannelScoped

    before_action :set_channel, :require_channel_manager!

    def create
      @channel.update!(archived_at: Time.current)
      head :no_content
    end

    def destroy
      return head(:no_content) if @channel.update(archived_at: nil)
      render_errors @channel
    end
  end
end
