module Clients
  # A guest writes in their project's client channel, from their page or by
  # e-mail: words, a spot on the land, one file, or their voice
  # (`voice`, a Collab::VoiceRecording). A picture or a video joins
  # the project's photos (the team finds it with the others, where it was
  # taken); anything else becomes a document of the message.
  #
  # Raises ActiveRecord::RecordInvalid, or FileRefused with what to tell the
  # guest: nothing about the team's plan or storage.
  class Post
    class FileRefused < StandardError; end

    MAX_FILE_BYTES = 50.megabytes
    # A photo taken at home shows no spot of the land.
    NEARBY_METERS = 500

    def initialize(guest, body:, file: nil, location: nil, voice: nil, parent: nil, email_message_id: nil)
      @guest = guest
      @channel = guest.client_channel
      @body = body
      @file = file
      @location = location
      @voice = voice
      @parent = parent
      @email_message_id = email_message_id
    end

    def call
      ClientMessage.transaction do
        photo, document = store_file
        message = @channel.messages.new(
          client_guest: @guest, body: @body, parent: @parent, email_message_id: @email_message_id,
          location: [ @location, photo&.lnglat ].compact.find { on_the_land?(_1) }, map_photo: photo, map_document: document
        )
        message.voice_recording = @voice if @voice
        message.save!
        message
      end
    end

    private
      def store_file
        return [ nil, nil ] if @file.nil?
        raise FileRefused, I18n.t("messages.client.page.errors.too_large", max: MAX_FILE_BYTES / 1.megabyte) if @file.size > MAX_FILE_BYTES
        media? ? [ photo!, nil ] : [ nil, document! ]
      end

      def type = @type ||= Marcel::MimeType.for(Pathname.new(@file.path), name: @file.original_filename)

      def media?
        MapPhoto::CONTENT_TYPES.include?(type) || MapPhoto::VIDEO_TYPES.include?(type)
      end

      def photo!
        # Sent twice, or one the team already has: the same picture.
        twin = map.photos.find_by(checksum: OpenSSL::Digest::MD5.file(@file.path).base64digest)
        return twin if twin
        exif = MapPhoto::VIDEO_TYPES.include?(type) ? {} : PhotoExif.read(@file.path)
        photo = map.photos.new(
          image: @file, source: "phone", caption: I18n.t("messages.client.photo_caption", name: @guest.name),
          taken_at: exif[:taken_at], heading: exif[:heading], location: exif[:location] || @location
        )
        photo.location_source = exif[:location] ? "exif" : "map" if photo.location
        save!(photo)
      end

      def document!
        save!(map.all_documents.new(file: @file, origin: "chat", in_library: false))
      end

      def save!(record)
        return record if record.save
        key = record.errors.of_kind?(:base, :storage_full) ? "no_room" : "file_refused"
        raise FileRefused, I18n.t("messages.client.page.errors.#{key}")
      end

      def on_the_land?((lng, lat))
        return true if map.boundary.nil?
        Map.where(id: map.id).exists?([ "ST_DWithin(boundary::geography, ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography, ?)", lng.to_f, lat.to_f, NEARBY_METERS ])
      end

      def map = @channel.map
  end
end
