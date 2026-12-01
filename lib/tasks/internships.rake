# « Stagiaires »: bring a team's would-be interns over from My Semisto.
#
# 1. In My Semisto (Coolify terminal of app.semisto.org), print the people who
#    made themselves available for an internship, as one line of base64:
#
#    bin/rails runner 'require "base64"; rows = Contact.available_interns.includes(:member).map { |c| m = c.member; { email: m.email, name: m.display_name, city: m.city, latitude: m.latitude&.to_f, longitude: m.longitude&.to_f, presentation: m.bio.to_s, locale: m.locale, since: m.internship_available_since&.iso8601 } }.uniq { _1[:email] }; puts Base64.strict_encode64(JSON.dump(rows))'
#
# 2. In Terranova, see what would be imported (nothing is written):
#
#    bin/rails internships:import_my_semisto TEAM=<team slug> DATA=<that line>
#
# 3. Import, and e-mail each person the call to take their card back:
#
#    bin/rails internships:import_my_semisto TEAM=<team slug> DATA=<that line> CONFIRM=1 SEND=1
#
# FILE=path reads the line (or the plain JSON) from a file instead of DATA.
namespace :internships do
  desc "Import a team's would-be interns from My Semisto: TEAM=slug DATA=base64 [CONFIRM=1] [SEND=1]"
  task import_my_semisto: :environment do
    team = Organization.find_by(slug: ENV["TEAM"].to_s.strip) or
      abort "Usage: bin/rails internships:import_my_semisto TEAM=<team slug> DATA=<base64 from My Semisto> [CONFIRM=1] [SEND=1]"

    raw = ENV["FILE"].present? ? File.read(ENV["FILE"]) : ENV["DATA"].to_s
    raw = raw.strip
    abort "Give the export with DATA=… or FILE=…" if raw.empty?
    json = raw.start_with?("[") ? raw : Base64.decode64(raw).force_encoding(Encoding::UTF_8)
    rows = JSON.parse(json)
    abort "The export is not a list of people" unless rows.is_a?(Array)

    confirm = ENV["CONFIRM"] == "1"
    send_claims = ENV["SEND"] == "1"
    abort "#{team.name}'s internship page is offline, and the e-mails link to it: put it online first, or import without SEND=1." if send_claims && !team.internships_live?
    result = Internships::ImportMySemisto.new(team, rows, send_claims:, dry_run: !confirm).call

    puts "#{team.name}: #{rows.size} people in the export"
    puts "#{confirm ? 'Imported' : 'Would import'} #{result.imported.size}:"
    result.imported.each do |c|
      account = c.user ? "account" : "waits for an account"
      puts "  - #{c.display_name} (#{c.city}#{', no point on the map' unless c.located?}) · #{account}"
    end
    if result.skipped.any?
      puts "Skipped #{result.skipped.size}:"
      result.skipped.each { |s| puts "  - #{s[:email]}: #{s[:reason]}" }
    end
    puts confirm ? "#{result.emailed} e-mails queued." : "Nothing written. Add CONFIRM=1 (and SEND=1 for the e-mails) to import."
  end
end
