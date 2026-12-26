module Maps
  module Comments
    # « À voir sur place »: turns a message of the map's discussion into a
    # task of the map, about the elements it cites, in the list of things to
    # go and see. Asked twice, it stays one task.
    class FieldChecksController < ApplicationController
      include MapScoped
      include CommentScoped

      before_action :set_map
      before_action :set_comment
      before_action :require_editor!

      def create
        unless @comment.field_check
          make_task
          # The other tabs see it on the message too.
          MapChatChannel.broadcast_to(@map, { type: "upsert", id: @comment.id })
        end
        render json: comment_serializer.call(@comment.reload), status: :created
      rescue ActiveRecord::RecordNotUnique
        render json: comment_serializer.call(@comment.reload)
      end

      private
        def set_comment
          @comment = @map.discussion_comments.visible.where(commentable_type: "Map").find(params[:comment_id])
          require_chat_member_for(@comment)
        end

        def make_task
          title = Collab::MessageFormat.excerpt(@comment.body, Task::TITLE_MAX_LENGTH)
          Task.create!(
            map: @map, task_list: TaskList.field!(@map, by: Current.user), comment: @comment, created_by: Current.user, title:,
            notes: t("messages.field.from", author: @comment.author_name, url: messages_map_url(@map, message: @comment.id)),
            features: @comment.cited_features.first(Task::MAX_FEATURES)
          )
        end
    end
  end
end
