# What a walk's page reads (client_walks/show), for the client who has the
# link and for the person who looks at it first as they will: the frozen
# edition and its files, never the map.
module ServesClientWalk
  extend ActiveSupport::Concern

  included do
    before_action { response.set_header("X-Robots-Tag", "noindex, nofollow") }
    # The address opens the walk: it is not told to the sites a link leads to.
    before_action { response.set_header("Referrer-Policy", "no-referrer") }
  end

  private
    # guest: who it is for; host: who speaks for the team; said: what was written from this browser (Walks::Said).
    def walk_props(edition, guest:, host:, open:, file:, around:, said: [])
      {
        walk: edition.as_page, me: guest&.name, host:, open:, said:,
        files: ClientWalkEdition::FILES.index_with { |kind| file.(kind) if edition.file(kind) },
        buildingsUrl: (around.(:buildings) if edition.around("buildings")), roadsUrl: (around.(:roads) if edition.around("roads"))
      }
    end

    # Asked again at each visit, sent again only when it changed: a link
    # taken back leaves nothing that still answers.
    def send_walk_file(edition, kind)
      attachment = edition.file(kind) or return head(:not_found)
      expires_in 0, public: false, must_revalidate: true
      return unless stale?(etag: [ edition.id, attachment.blob.checksum ])
      bytes = attachment.download
      if attachment.content_type == Walks::Rasters::CELLS_TYPE
        response.set_header("Vary", "Accept-Encoding")
        if request.accept_encoding.to_s.include?("gzip")
          response.set_header("Content-Encoding", "gzip")
        else
          bytes = ActiveSupport::Gzip.decompress(bytes)
        end
        return send_data(bytes, type: "application/octet-stream", disposition: "inline")
      end
      send_data bytes, type: attachment.content_type, disposition: "inline"
    end

    def send_walk_around(edition, kind)
      answer = edition.around(kind) or return head(:not_found)
      expires_in 0, public: false, must_revalidate: true
      render json: answer if stale?(etag: [ edition.id, kind ])
    end
end
