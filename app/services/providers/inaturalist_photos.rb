# Free photos of a species in flower and in fruit, from iNaturalist's
# observations: the gallery a catalogue reviewer can add to a sheet whose
# main photo comes from Wikimedia Commons. Only photos under CC0, CC BY and
# CC BY-SA are asked for (a paid service cannot show the « NC » ones), and
# each is shown with its author and licence.
#
#   photos = Providers::InaturalistPhotos.build
#   photos.for("Mespilus germanica")   # => [Photo(id:, part: "flower", preview_url:, …), …]
#   photos.download(photo)             # => the JPEG bytes
#
# Raises Providers::InaturalistPhotos::Unavailable (timeout, garbled answer).
#
# Configured by ENV:
# - INATURALIST_PROVIDER: inaturalist (default) | none
module Providers
  class InaturalistPhotos
    class Unavailable < StandardError; end

    Photo = Data.define(:id, :part, :preview_url, :large_url, :page_url, :author, :license, :license_url, :width, :height) do
      def as_json(*) = { id:, part:, previewUrl: preview_url, url: large_url, pageUrl: page_url, author:, license:, licenseUrl: license_url }
    end

    API = "https://api.inaturalist.org/v1/observations".freeze
    # iNaturalist's annotation « Flowers and Fruits » and its two values.
    ANNOTATION = 12
    PARTS = { "flower" => 13, "fruit" => 14 }.freeze
    LICENSES = {
      "cc0" => [ "CC0", "https://creativecommons.org/publicdomain/zero/1.0/" ],
      "cc-by" => [ "CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/" ],
      "cc-by-sa" => [ "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/" ]
    }.freeze
    # Where iNaturalist keeps its openly licensed photos.
    HOST = "https://inaturalist-open-data.s3.amazonaws.com/photos/".freeze
    PER_PART = 4
    MAX_BYTES = 15.megabytes
    OPEN_TIMEOUT = 5
    TIMEOUT = 15

    def self.build(env = ENV) = new(available: env.fetch("INATURALIST_PROVIDER", "inaturalist").to_s.strip.downcase == "inaturalist")

    def initialize(available: true, connection: nil)
      @available = available
      @connection = connection
    end

    def available? = @available

    # A few photos of the flower, then of the fruit, each from another
    # observation. Remembered a week.
    def for(latin_name)
      raise Unavailable, "not configured" unless available?
      Rails.cache.fetch([ "inaturalist-photos", latin_name.to_s.downcase ], expires_in: 7.days) do
        PARTS.flat_map { |part, value| search(latin_name, part, value) }.uniq(&:id)
      end
    end

    def download(photo)
      raise Unavailable, "unexpected address" unless photo.large_url.start_with?(HOST)
      response = connection.get(photo.large_url)
      raise Unavailable, "HTTP #{response.status}" unless response.success?
      raise Unavailable, "too large" if response.body.bytesize > MAX_BYTES
      response.body
    rescue Faraday::Error => error
      raise Unavailable, error.class.name
    end

    private
      def search(latin_name, part, value)
        response = connection.get(API, { taxon_name: latin_name, term_id: ANNOTATION, term_value_id: value, photos: true,
                                         photo_license: LICENSES.keys.join(","), order_by: "votes", per_page: PER_PART * 3 })
        raise Unavailable, "HTTP #{response.status}" unless response.success?
        JSON.parse(response.body).fetch("results", []).filter_map { |row| photo(row, part) }.first(PER_PART)
      rescue JSON::ParserError
        raise Unavailable, "garbled answer"
      rescue Faraday::Error => error
        raise Unavailable, error.class.name
      end

      def photo(row, part)
        found = Array(row["photos"]).find { LICENSES.key?(_1["license_code"]) && _1["url"].to_s.start_with?(HOST) } or return
        license, license_url = LICENSES.fetch(found["license_code"])
        user = row["user"].to_h
        Photo.new(id: found["id"], part:, preview_url: found["url"].sub("/square.", "/medium."), large_url: found["url"].sub("/square.", "/large."),
                  page_url: "https://www.inaturalist.org/observations/#{row['id']}", license:, license_url:,
                  author: (user["name"].presence || user["login"]).to_s.squish.truncate(200).presence,
                  width: found.dig("original_dimensions", "width"), height: found.dig("original_dimensions", "height"))
      end

      def connection
        @connection ||= Faraday.new(request: { open_timeout: OPEN_TIMEOUT, timeout: TIMEOUT }) do |f|
          f.headers["User-Agent"] = Gbif::USER_AGENT
        end
      end
  end
end
