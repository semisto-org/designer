module Maps
  # Notes pinned on the pages of a document of the library (« Commenter un
  # PDF »). Everyone who opens the document reads them and writes one, viewers
  # included, as on a feature's thread; answers go through the comments API
  # (commentable DocumentAnnotation). Marking a note « Résolu » is for its
  # author and the map's editors; deleting it, for its author while nobody
  # answered, and for the owner.
  class DocumentAnnotationsController < ApplicationController
    include MapScoped

    before_action :set_map
    before_action :set_document
    before_action :set_annotation, only: %i[update destroy]

    # The document's notes in reading order, each with its discussion.
    def index
      annotations = @document.annotations.in_reading_order.includes(:author, :resolved_by)
      serializer = Collab::CommentSerializer.new(@map, Current.user)
      render json: {
        annotations: annotations.map { |a| a.as_inertia(serializer:, user: Current.user, role: @role) },
        members: serializer.mentionable,
        notified: DocumentAnnotation.notified_for(@document, Current.user).map(&:display_name)
      }
    end

    # A new note: the box, the text it covers and the first message, saved together.
    def create
      annotation = @document.annotations.new(annotation_params.merge(author: Current.user))
      DocumentAnnotation.transaction do
        annotation.save!
        annotation.comments.create!(body: params.require(:annotation)[:body], author: Current.user)
      end
      render json: json_for(annotation), status: :created
    rescue ActiveRecord::RecordInvalid => e
      render_errors e.record
    end

    # « Résolu » / « Rouvrir ».
    def update
      unless @annotation.resolvable_by?(Current.user, @role)
        return render json: { message: t("documents.annotations.errors.cannot_resolve") }, status: :forbidden
      end
      ActiveModel::Type::Boolean.new.cast(params.require(:annotation)[:resolved]) ? @annotation.resolve!(Current.user) : @annotation.reopen!
      render json: json_for(@annotation)
    end

    def destroy
      unless @annotation.deletable_by?(Current.user, @role)
        return render json: { message: t("documents.annotations.errors.cannot_delete") }, status: :forbidden
      end
      @annotation.destroy!
      head :no_content
    end

    private
      def json_for(annotation)
        annotation.as_inertia(serializer: Collab::CommentSerializer.new(@map, Current.user), user: Current.user, role: @role)
      end

      # Notes hang on the library's documents only.
      def set_document
        @document = @map.documents.find(params[:document_id])
      end

      def set_annotation
        @annotation = @document.annotations.find(params[:id])
      end

      def annotation_params
        attrs = params.require(:annotation).permit(:page, :quote, rect: %i[x y w h])
        rect = attrs[:rect].to_h.transform_values { |v| Float(v, exception: false) }
        { page: attrs[:page].to_i, quote: attrs[:quote], rect: }
      end
  end
end
