module Internships
  # Brings a team's would-be interns over from My Semisto (Semisto's internal
  # app), where former students made themselves available from their profile.
  # Each person becomes a candidacy of the team with source "my_semisto": their
  # town and its point, their presentation, the day they made themselves
  # available. Someone without a Terranova account keeps the candidacy under
  # their e-mail address until they sign in with it (`InternshipCandidacy.claim!`).
  #
  # `rows` is what the export prints in My Semisto (see
  # `lib/tasks/internships.rake`): [{ email, name, city, latitude, longitude,
  # presentation, locale, since }]. Nothing is ever written to My Semisto.
  #
  # Safe to run twice: an address already in the team's pool is left as it is.
  # With `send_claims`, each newly imported person receives
  # `InternshipMailer#claim` in their language. The team is not e-mailed.
  class ImportMySemisto
    Result = Struct.new(:imported, :skipped, :emailed, keyword_init: true)

    def initialize(organization, rows, send_claims: false, dry_run: false)
      @organization = organization
      @rows = Array(rows).map { |row| row.to_h.transform_keys(&:to_s) }
      @send_claims = send_claims
      @dry_run = dry_run
    end

    def call
      result = Result.new(imported: [], skipped: [], emailed: 0)
      @rows.each do |row|
        email = row["email"].to_s.strip.downcase
        reason = skip_reason(row, email)
        next result.skipped << { email:, reason: } if reason

        candidacy = build(row, email)
        unless candidacy.valid?
          result.skipped << { email:, reason: candidacy.errors.full_messages.to_sentence }
          next
        end

        result.imported << candidacy
        next if @dry_run

        candidacy.save!
        if @send_claims
          I18n.with_locale(locale_for(row, candidacy)) { InternshipMailer.claim(candidacy).deliver_later }
          result.emailed += 1
        end
      end
      result
    end

    private
      def skip_reason(row, email)
        return "no e-mail address" if email.blank?
        return "no town" if row["city"].to_s.strip.blank?
        return "already in the pool" if @organization.internship_candidacies.exists?(email:)
        user = User.find_by(email_address: email)
        "already a member of the team" if user && @organization.member?(user)
      end

      def build(row, email)
        since = Time.zone.parse(row["since"].to_s) if row["since"].present?
        @organization.internship_candidacies.new(
          user: User.find_by(email_address: email),
          email:,
          name: row["name"],
          city: row["city"].to_s.truncate(InternshipCandidacy::CITY_MAX_LENGTH, omission: ""),
          **point(row),
          presentation: plain_text(row["presentation"]),
          source: "my_semisto",
          status: "interested",
          created_at: since && since < Time.current ? since : nil
        )
      end

      # My Semisto writes the presentation with a rich editor: keep the text,
      # one paragraph per line.
      def plain_text(html)
        text = html.to_s.gsub(%r{</p>|<br\s*/?>}i, "\n")
        text = Rails::HTML::FullSanitizer.new.sanitize(text).to_s
        text = CGI.unescapeHTML(text).gsub(/[ \t]+/, " ").gsub(/\n{3,}/, "\n\n").strip
        text.truncate(InternshipCandidacy::TEXT_MAX_LENGTH).presence
      end

      # Both coordinates or neither.
      def point(row)
        latitude = coordinate(row["latitude"], 90)
        longitude = coordinate(row["longitude"], 180)
        latitude && longitude ? { latitude:, longitude: } : {}
      end

      def coordinate(value, max)
        number = Float(value, exception: false)
        number if number && number.abs <= max
      end

      def locale_for(row, candidacy)
        locale = candidacy.user&.locale.presence || row["locale"].to_s
        I18n.available_locales.map(&:to_s).include?(locale) ? locale : I18n.default_locale
      end
  end
end
