module Imports
  module MySemisto
    # Brings what a My Semisto project keeps besides its chat into its
    # Terranova map: the files of « Docs et fichiers » (Upload) and those
    # dropped in its documents, the documents' own text (Document), its links
    # (CloudLink) and its to-dos (Todolist, Todo). See lib/tasks/imports.rake.
    #
    # - Dry run unless `confirm`: nothing is written, the report says what
    #   would happen.
    # - Only what is missing: every upstream record is noted in the
    #   ImportRecord ledger (source "my_semisto") and never imported twice.
    #   A file the map already holds (same checksum, or same name and size,
    #   for example one copied from Notion earlier) is not copied again; when
    #   that copy is a chat file out of the library, it is put in the library.
    #   A task the map already has (same title, case and spaces aside) is
    #   left alone.
    # - Files become library documents, tagged with their folder, with their
    #   original date and uploader. Images too: years of pictures would
    #   otherwise flood the map's photos. Each file's download_url is asked
    #   again just before the download, since it lasts 30 minutes.
    # - A document's text becomes a Markdown page of the library; its links
    #   gather in one page « Liens repris de My Semisto ».
    # - To-dos keep their list, due date, completion and first assignee when
    #   that person takes part in the map (by e-mail, as for the chat);
    #   otherwise the names go in the task's notes. Nobody is e-mailed: the
    #   models never mail, only the controllers do.
    class ProjectImporter
      SOURCE = ChatImporter::SOURCE
      LINKS_TYPE = "CloudLinks".freeze
      ROOT_VAULT = "docs et fichiers".freeze
      # Nova's report of the Notion reprise into My Semisto: a log, not content.
      NOTION_JOURNAL = /\AReprise depuis Notion/i

      FilePlan = Data.define(:key, :recording_id, :file, :tags, :at, :uploader) do
        def name = ChatImporter.file_name(file)
        def bytes = file["byte_size"].to_i
      end
      PagePlan = Data.define(:recording, :markdown, :at, :uploader)
      TaskPlan = Data.define(:todo, :list_name, :at)

      class Report
        attr_accessor :map, :project_id, :confirmed, :files, :files_known, :files_to_library, :pages, :links,
                      :tasks, :tasks_known, :pages_known, :already, :fallbacks, :done

        def initialize(**values)
          values.each { |key, value| public_send("#{key}=", value) }
          @files ||= []
          @files_to_library ||= []
          @pages ||= []
          @links ||= []
          @tasks ||= []
          @fallbacks = []
          @files_known ||= 0
          @tasks_known ||= 0
          @pages_known ||= 0
          @already ||= 0
          @done = Hash.new(0)
        end

        def to_s
          t = ->(key, **values) { I18n.t("my_semisto_import.project.#{key}", **values) }
          size = ->(bytes) { ActiveSupport::NumberHelper.number_to_human_size(bytes, locale: :fr) }
          copyable = files.select { ChatImporter.copyable(_1.file).nil? }
          out = []
          out << t.(:title, map: map.name, id: map.id, project: project_id)
          out << (confirmed ? I18n.t("my_semisto_import.report.confirmed") : I18n.t("my_semisto_import.report.dry_run"))
          out << t.(:already, count: already) if already.positive?
          out << t.(:files, count: copyable.size, size: size.(copyable.sum(&:bytes)))
          out << t.(:files_known, count: files_known) if files_known.positive?
          out << t.(:files_to_library, count: files_to_library.size) if files_to_library.any?
          (confirmed ? fallbacks : files.filter_map { |f| (r = ChatImporter.copyable(f.file)) && [ f.name, r ] }).each do |name, reason|
            out << I18n.t("my_semisto_import.report.fallback", name:, reason: I18n.t("my_semisto_import.report.fallback_reasons.#{reason}"))
          end
          out << t.(:pages, count: pages.size)
          out << t.(:pages_known, count: pages_known) if pages_known.positive?
          out << t.(:links, count: links.size) if links.any?
          out << t.(:tasks, count: tasks.size, open: tasks.count { !_1.todo.dig("todo", "completed") })
          out << t.(:tasks_known, count: tasks_known) if tasks_known.positive?
          if confirmed
            out << t.(:done, files: done[:files], size: size.(done[:bytes]), library: done[:library], pages: done[:pages],
                             tasks: done[:tasks], assigned: done[:assigned])
          else
            files.first(5).each { |f| out << t.(:preview_file, name: f.name, tags: f.tags.join(", ").presence || "-") }
            tasks.first(5).each { |p| out << t.(:preview_task, title: p.todo["title"], list: p.list_name) }
            out << I18n.t("my_semisto_import.report.next_step")
          end
          out.join("\n")
        end
      end

      attr_reader :report

      def initialize(map:, client:, project_id:, confirm: false, author_mapping: {})
        @map = map
        @client = client
        @project_id = Integer(project_id)
        @confirm = confirm
        @author_mapping = author_mapping.transform_keys { |key| key.to_s.strip.downcase }
      end

      def call
        @people = @client.people(@project_id).index_by { |person| person["id"] }
        @report = Report.new(map: @map, project_id: @project_id, confirmed: @confirm)
        @ledger = ImportRecord.where(map: @map, source: SOURCE).pluck(:external_type, :external_id).to_set
        plan_files
        plan_pages_and_links
        plan_tasks
        write if @confirm
        report
      end

      private
        def known?(type, id) = @ledger.include?([ type, id.to_s ])

        # --- Planning ---------------------------------------------------------

        def plan_files
          vaults = @client.recordings(@project_id, "Vault").index_by { _1["id"] }
          existing = @map.all_documents.includes(file_attachment: :blob).select { _1.file.attached? }
          by_checksum = existing.index_by { _1.file.blob.checksum }
          by_name = existing.index_by { [ _1.file.blob.filename.to_s.unicode_normalize(:nfc).downcase, _1.file.blob.byte_size ] }
          # A PDF compressed here keeps its name and the size it was sent with.
          existing.select(&:original_byte_size).each { by_name[[ _1.file.blob.filename.to_s.unicode_normalize(:nfc).downcase, _1.original_byte_size ]] ||= _1 }
          seen = Set.new
          candidates = @client.recordings(@project_id, "Upload").filter_map do |upload|
            next unless upload["file"].is_a?(Hash)
            [ "Upload", upload["id"], upload["id"], upload["file"], folder_tags(upload, vaults), upload ]
          end
          @documents = @client.recordings(@project_id, "Document")
          @documents.each do |document|
            Array(document["attachments"]).each_with_index do |file, index|
              candidates << [ "DocumentAttachment", "#{document['id']}-#{index}", document["id"], file, folder_tags(document, vaults), document ]
            end
          end
          candidates.each do |type, key, recording_id, file, tags, recording|
            next report.already += 1 if known?(type, key)
            name_key = [ ChatImporter.file_name(file).to_s.unicode_normalize(:nfc).downcase, file["byte_size"].to_i ]
            twin = by_checksum[file["checksum"]] || by_name[name_key]
            if twin || seen.include?(file["checksum"])
              report.files_known += 1
              report.files_to_library << [ type, key, twin ] if twin && !twin.in_library && report.files_to_library.none? { _1[2] == twin }
              next
            end
            seen << file["checksum"]
            report.files << FilePlan.new(key: [ type, key ], recording_id:, file:, tags:, at: time(recording["created_at"]),
                                         uploader: user_for(recording["creator_id"]))
          end
        end

        def plan_pages_and_links
          titles = @map.all_documents.pluck(:title).map { normalize(_1) }.to_set
          @documents.each do |document|
            next report.already += 1 if known?("Document", document["id"])
            next if document["title"].to_s.match?(NOTION_JOURNAL)
            next report.pages_known += 1 if titles.include?(normalize(document["title"]))
            text = ChatImporter.html_to_text(document["body"].to_s.gsub(%r{<action-text-attachment[^>]*>.*?</action-text-attachment>}m, ""))
            next if text.blank?
            report.pages << PagePlan.new(recording: document, markdown: "# #{document['title']}\n\n#{text}\n",
                                         at: time(document["created_at"]), uploader: user_for(document["creator_id"]))
          end
          known, fresh = @client.recordings(@project_id, "CloudLink").partition { known?("CloudLink", _1["id"]) }
          report.already += known.size
          report.links.concat(fresh)
        end

        def plan_tasks
          lists = @client.recordings(@project_id, "Todolist").index_by { _1["id"] }
          todos = @client.recordings(@project_id, "Todo")
          by_id = todos.index_by { _1["id"] }
          titles = @map.tasks.pluck(:title).map { normalize(_1) }.to_set
          todos.sort_by { [ _1["parent_id"].to_i, _1["position"].to_i, _1["id"] ] }.each do |todo|
            next report.already += 1 if known?("Todo", todo["id"])
            next report.tasks_known += 1 if titles.include?(normalize(todo["title"]))
            titles << normalize(todo["title"])
            parent = todo["parent_id"]
            5.times { by_id[parent] ? parent = by_id[parent]["parent_id"] : break } # a sub-task goes to its to-do's list
            list = lists[parent]&.dig("title").presence || I18n.t("my_semisto_import.project.loose_list")
            report.tasks << TaskPlan.new(todo:, list_name: list.to_s.truncate(TaskList::NAME_MAX_LENGTH), at: time(todo["created_at"]))
          end
        end

        def folder_tags(recording, vaults)
          tags = []
          parent = vaults[recording["parent_id"]]
          while parent && tags.size < 5
            tags.unshift(parent["title"].to_s.strip.truncate(40, omission: "")) unless parent["title"].to_s.strip.downcase == ROOT_VAULT
            parent = vaults[parent["parent_id"]]
          end
          tags.compact_blank.uniq
        end

        # --- Writing ----------------------------------------------------------

        def write
          report.files.each { |plan| copy(plan) }
          report.files_to_library.each do |type, key, document|
            document.update!(in_library: true)
            note!(type, key, document)
            report.done[:library] += 1
          end
          report.pages.each { |plan| page!(plan) }
          links! if report.links.any?
          tasks!
        end

        def copy(plan)
          fresh = fresh_file(plan)
          if (reason = ChatImporter.copyable(fresh))
            return report.fallbacks << [ plan.name, reason ]
          end
          fetched = Mcp::RemoteFile.fetch(fresh["download_url"], max_bytes: MapDocument::MAX_BYTES)
          blob = ActiveStorage::Blob.create_and_upload!(io: fetched.io, filename: plan.name || fetched.filename,
                                                        content_type: fresh["content_type"].presence || fetched.content_type)
          document = @map.all_documents.create!(title: File.basename(plan.name.to_s, ".*").presence&.truncate(200) || plan.name,
                                                tags: plan.tags, uploaded_by: plan.uploader, origin: "library", in_library: true,
                                                skip_storage_quota: true, file: blob, created_at: plan.at, updated_at: plan.at)
          note!(*plan.key, document)
          report.done[:files] += 1
          report.done[:bytes] += blob.byte_size
        rescue Mcp::RemoteFile::Error => error
          report.fallbacks << [ plan.name, error.code == "too_large" ? :too_large : :download ]
        rescue ActiveRecord::RecordInvalid
          blob&.purge_later
          report.fallbacks << [ plan.name, :refused ]
        ensure
          fetched&.io&.close!
        end

        # The same file block, read again for a download_url that has not expired.
        def fresh_file(plan)
          recording = @client.recording(plan.recording_id)
          if plan.key.first == "Upload"
            recording["file"] || plan.file
          else
            Array(recording["attachments"]).find { _1["checksum"] == plan.file["checksum"] } || plan.file
          end
        rescue Error
          plan.file
        end

        def page!(plan)
          document = MapDocument.build_markdown(map: @map, title: plan.recording["title"].to_s.truncate(200).presence || "Document",
                                                content: plan.markdown, by: plan.uploader, tags: [ "My Semisto" ])
          document.assign_attributes(created_at: plan.at, updated_at: plan.at, content_edited_at: plan.at, skip_storage_quota: true)
          document.save!
          note!("Document", plan.recording["id"], document)
          report.done[:pages] += 1
        end

        def links!
          lines = report.links.map { |link| "- [#{link['title'].presence || link.dig('cloud_link', 'url')}](#{link.dig('cloud_link', 'url')})" }
          title = I18n.t("my_semisto_import.project.links_title")
          document = ImportRecord.find_by(map: @map, source: SOURCE, external_type: LINKS_TYPE, external_id: "project-#{@project_id}")&.record
          if document&.editable_markdown?
            document.replace_markdown!("#{document.markdown_content.rstrip}\n#{lines.join("\n")}\n", base: nil, by: nil)
          else
            document = MapDocument.build_markdown(map: @map, title:, content: "# #{title}\n\n#{lines.join("\n")}\n", by: nil, tags: [ "My Semisto" ])
            document.skip_storage_quota = true
            document.save!
            note!(LINKS_TYPE, "project-#{@project_id}", document)
          end
          report.links.each { note!("CloudLink", _1["id"], document) }
          report.done[:pages] += 1
        end

        def tasks!
          lists = {}
          report.tasks.each do |plan|
            todo = plan.todo["todo"] || {}
            list = lists[plan.list_name] ||= @map.task_lists.where("LOWER(name) = ?", plan.list_name.downcase).first ||
                                               @map.task_lists.create!(name: plan.list_name)
            people = Array(todo["assignees"])
            chosen = people.find { (user = user_for(_1["id"], _1["name"])) && @map.participants.exists?(id: user.id) }
            assignee = chosen && user_for(chosen["id"], chosen["name"])
            others = (people - [ chosen ]).filter_map { _1["name"].presence }
            notes = others.any? ? I18n.t("my_semisto_import.project.task_assignees", names: others.to_sentence(locale: :fr), locale: :fr) : nil
            completed_at = todo["completed"] ? (time(todo["completed_at"]) || plan.at) : nil
            task = list.tasks.create!(map: @map, title: plan.todo["title"].to_s.truncate(Task::TITLE_MAX_LENGTH), notes:, assignee:,
                                      due_on: todo["due_on"].presence, completed_at:, created_by: user_for(plan.todo["creator_id"]),
                                      created_at: plan.at, updated_at: completed_at || plan.at)
            note!("Todo", plan.todo["id"], task)
            report.done[:tasks] += 1
            report.done[:assigned] += 1 if assignee
          end
        end

        def note!(type, id, record)
          ImportRecord.create!(map: @map, source: SOURCE, external_type: type, external_id: id.to_s, record:, imported_at: Time.current)
        end

        # --- People -------------------------------------------------------------

        # The Terranova account of a My Semisto person, by e-mail; nil when
        # unknown (never created here: an uploader or an assignee is optional).
        def user_for(id, name = nil)
          @users ||= {}
          return @users[id] if @users.key?(id)
          person = @people[id] || {}
          name ||= person["name"].to_s
          email = (@author_mapping[id.to_s] || @author_mapping[name.to_s.strip.downcase] || person["email"]).to_s.strip.downcase.presence
          @users[id] = email && User.find_by("LOWER(email_address) = ?", email)
        end

        def time(value) = value.present? ? Time.zone.parse(value.to_s) : nil

        def normalize(title) = title.to_s.squish.downcase
    end
  end
end
