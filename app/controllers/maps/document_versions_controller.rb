# The versions of one document of a map's library. Everyone on the map reads
# the history (the files the document carried before) and downloads them;
# editors replace the file with a new version (same addresses, private and
# public), propose one first, accept or decline a proposal, restore a former
# file or delete one from the history. Proposals are the editors' only.
module Maps
  class DocumentVersionsController < ApplicationController
    include MapScoped
    include ServesMapDocuments

    before_action :set_map
    before_action :require_editor!, except: %i[index file]
    before_action :set_document
    before_action :set_version, only: %i[file accept decline restore destroy]

    def index
      render json: { document: document_json, versions: versions_json }
    end

    # A new file for the document: it replaces the current one at once, or,
    # with `proposed: true`, waits for an editor to accept it.
    def create
      raw = params.require(:version).permit(:file, :thumbnail, :note, :proposed)
      return render json: { message: t("documents.errors.file_missing") }, status: :unprocessable_entity if raw[:file].blank?
      if ActiveModel::Type::Boolean.new.cast(raw[:proposed])
        @document.propose_version!(raw[:file], by: Current.user, note: raw[:note], thumbnail: raw[:thumbnail].presence)
      else
        @document.replace_file!(raw[:file], by: Current.user, note: raw[:note], thumbnail: raw[:thumbnail].presence)
      end
      render json: { document: document_json, versions: versions_json }, status: :created
    rescue ActiveRecord::RecordInvalid => e
      render json: { message: e.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def accept
      return refuse unless @version.proposed?
      @document.accept_version!(@version, by: Current.user)
      render json: { document: document_json, versions: versions_json }
    end

    def decline
      return refuse unless @version.proposed?
      @document.decline_version!(@version, by: Current.user)
      render json: { document: document_json, versions: versions_json }
    end

    def restore
      return refuse unless @version.past?
      @document.restore_version!(@version, by: Current.user)
      render json: { document: document_json, versions: versions_json }
    end

    # Frees the room a former file or a proposal takes.
    def destroy
      @version.destroy!
      render json: { document: document_json, versions: versions_json }
    end

    def file
      serve_document(@version)
    end

    private
      def editor? = %w[owner editor].include?(@role)

      def set_document
        @document = @map.all_documents.find(params[:document_id])
        raise ActiveRecord::RecordNotFound if !@document.in_library? && !@map.chat_member?(Current.user)
      end

      # A proposal is not shown to readers (often the client) until accepted.
      def set_version
        @version = visible_versions.find(params[:id])
      end

      def visible_versions = editor? ? @document.versions : @document.versions.past

      def refuse
        render json: { message: t("documents.versions.errors.wrong_state") }, status: :unprocessable_entity
      end

      def versions_json
        visible_versions.newest_first.includes(:uploaded_by, :decided_by, file_attachment: :blob, thumbnail_attachment: :blob)
          .map { |version| version.as_inertia(url: ->(v, size) { file_map_document_version_path(@map, @document, v, size:) }) }
      end

      def document_json
        @document.reload.as_inertia(url: ->(doc, size) { file_map_document_path(@map, doc, size:) }, excerpt: true)
      end
  end
end
