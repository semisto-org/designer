# Library documents of the maps.
namespace :documents do
  desc "Unblock PDFs stuck on « compression en cours » (original kept): [IDS=1346,1350] [CONFIRM=oui-debloquer]"
  task release_compressions: :environment do
    ids = ENV["IDS"].to_s.split(",").map(&:strip).reject(&:empty?)
    # Named documents are released at once; otherwise only those lost for an hour.
    scope = ids.any? ? MapDocument.compression_pending.where(id: ids) : MapDocument.compression_stale
    documents = scope.includes(file_attachment: :blob).order(:id).to_a
    confirmed = ENV["CONFIRM"] == "oui-debloquer"
    puts confirmed ? "Unblocking:" : "[dry run] Would unblock (CONFIRM=oui-debloquer to do it):"
    documents.each do |document|
      size = document.file.attached? ? "#{(document.file.blob.byte_size.to_f / 1.megabyte).round(1)} MB" : "no file"
      puts "  ##{document.id} map #{document.map_id} « #{document.title} » #{size}, pending since #{document.updated_at.iso8601}"
    end
    (ids - documents.map { _1.id.to_s }).each { puts "  ##{_1}: not pending, left alone" }
    MapDocument.release_stale_compressions!(scope) if confirmed
    puts "#{documents.size} document(s)#{confirmed ? " unblocked" : ""}."
  end
end
