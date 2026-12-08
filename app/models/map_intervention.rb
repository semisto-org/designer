# A half-day of work on the land (« intervention »: Eric, December 2026,
# « tel jour, on a repositionné tous les ligneux »): someone starts it on
# arrival, everything done on the map meanwhile belongs to it (elements
# drawn, moved or planted, tasks ticked, photos, plant observations), and
# « Terminer » closes it. Closing files a report in the map's documents,
# filled from those gestures plus the notes typed on the way; the designer
# rereads it and ticks it for the client's deliverable (nothing is ever
# sent on its own). An intervention left open closes itself at midnight
# (`auto_closed`, FrostPush's sibling MapInterventionsCloseJob) with the
# same report, to reread.
#
# At most one intervention under way per map; the next visit sees « Depuis
# la dernière intervention » from its end.
class MapIntervention < ApplicationRecord
  include MapActivity
  map_activity :tasks

  TITLE_MAX_LENGTH = 120
  NOTES_MAX_LENGTH = 5000
  MAX_IDS = 500
  REPORT_TAG_KEY = "interventions.report.tag"

  belongs_to :map
  belongs_to :started_by, class_name: "User", optional: true
  belongs_to :closed_by, class_name: "User", optional: true
  belongs_to :map_document, optional: true

  normalizes :title, with: ->(title) { title.to_s.squish }
  normalizes :notes, with: ->(notes) { notes.to_s.strip.presence }

  validates :title, presence: true, length: { maximum: TITLE_MAX_LENGTH }
  validates :notes, length: { maximum: NOTES_MAX_LENGTH }
  validates :started_at, presence: true
  validate :ends_after_it_starts
  validate :people_take_part, if: :will_save_change_to_person_ids?

  scope :chronological, -> { order(:started_at, :id) }
  scope :open, -> { where(ended_at: nil) }
  scope :closed, -> { where.not(ended_at: nil) }

  before_validation { self.person_ids = Array(person_ids).map(&:to_i).select(&:positive?).uniq }

  def self.default_title(map, at = Time.current)
    I18n.t("interventions.default_title", map: map.name, date: I18n.l(at.to_date, format: :long))
  end

  def open? = ended_at.nil?
  def closed? = !open?

  def people = User.where(id: person_ids).order(:id)

  # Ends it now (or at `ended_at`) and files its report once.
  def close!(by:, ended_at: Time.current, notes: nil, auto: false)
    transaction do
      self.ended_at = [ ended_at, started_at ].max
      self.closed_by = by
      self.notes = notes unless notes.nil?
      self.auto_closed = auto
      save!
      file_report!(by: by || started_by) unless map_document
    end
    self
  end

  # What was done on the map between its start and its end (or now).
  def gestures
    @gestures ||= Gestures.new(self)
  end

  def report_markdown
    g = gestures
    lines = [ "# #{title}", "", summary_line, "" ]
    lines << I18n.t("interventions.report.auto_closed") << "" if auto_closed?
    if notes.present?
      lines << "## #{I18n.t('interventions.report.notes')}" << "" << notes << ""
    end
    sections = {
      "planted" => g.planted.map { feature_label(_1) },
      "added" => g.added.map { feature_label(_1) },
      "changed" => g.changed.map { feature_label(_1) },
      "tasks_done" => g.tasks_done.map(&:title),
      "observations" => g.observations.map { |o| [ feature_label(o.map_feature), o.notes.presence ].compact.join(" — ") }
    }
    sections.each do |key, items|
      next if items.empty?
      lines << "## #{I18n.t("interventions.report.sections.#{key}", count: items.size)}" << ""
      items.first(60).each { lines << "- #{_1}" }
      lines << I18n.t("interventions.report.more", count: items.size - 60) if items.size > 60
      lines << ""
    end
    lines << I18n.t("interventions.report.photos", count: g.photos) << "" if g.photos.positive?
    lines << I18n.t("interventions.report.nothing") << "" if g.empty? && notes.blank?
    lines.join("\n")
  end

  def as_json(*)
    {
      id:, title:, notes:, startedAt: started_at.iso8601, endedAt: ended_at&.iso8601, autoClosed: auto_closed?,
      startedBy: started_by&.display_name, people: people.map { { id: _1.id, name: _1.display_name } },
      documentId: map_document_id, gestures: gestures.counts
    }
  end

  # The gestures of an intervention, read from the map at any time.
  class Gestures
    def initialize(intervention)
      @i = intervention
      @map = intervention.map
      @range = intervention.started_at..(intervention.ended_at || Time.current)
    end

    def features = @map.features.where.not(status: "rejected")

    def added = @added ||= features.where(created_at: @range).order(:id).limit(MAX_IDS).to_a - planted

    # Plants whose planting date falls in the intervention and that were noted during it.
    def planted
      @planted ||= features.where(kind: "plant", updated_at: @range)
        .where("map_features.properties->>'planted_on' BETWEEN ? AND ?", @range.begin.to_date.iso8601, @range.end.to_date.iso8601)
        .order(:id).limit(MAX_IDS).to_a
    end

    def changed
      @changed ||= features.where(created_at: ...@range.begin, updated_at: @range).order(:id).limit(MAX_IDS).to_a - planted
    end

    def tasks_done = @tasks_done ||= @map.tasks.where(completed_at: @range).order(:completed_at).to_a
    def observations = @observations ||= PlantObservation.where(map_id: @map.id, created_at: @range).includes(:map_feature).order(:id).to_a
    def photos = @photos ||= @map.photos.where(created_at: @range).count

    def feature_ids = (added + planted + changed).map(&:id).uniq

    def empty? = counts.values.all?(&:zero?)

    def counts
      { planted: planted.size, added: added.size, changed: changed.size, tasksDone: tasks_done.size,
        observations: observations.size, photos: photos }
    end
  end

  private
    def file_report!(by:)
      document = MapDocument.build_markdown(map:, title:, content: report_markdown, by:, tags: [ I18n.t(REPORT_TAG_KEY) ])
      document.save!
      update!(map_document: document)
    end

    def summary_line
      who = people.map(&:display_name).presence || [ started_by&.display_name ].compact
      parts = [ I18n.l(started_at.to_date, format: :long), time_range, who.to_sentence.presence ].compact
      parts.join(" · ")
    end

    def time_range
      from = I18n.l(started_at, format: :site_visit_hour)
      return from unless ended_at && ended_at > started_at
      I18n.t("interventions.report.range", from:, to: I18n.l(ended_at, format: :site_visit_hour), duration: duration_text)
    end

    def duration_text
      minutes = ((ended_at - started_at) / 60).round
      return I18n.t("site_visits.audio.minutes", count: [ minutes, 1 ].max) if minutes < 60
      I18n.t("site_visits.audio.hours", hours: minutes / 60, minutes: format("%02d", minutes % 60))
    end

    def feature_label(feature)
      return I18n.t("interventions.report.unnamed") unless feature
      number = feature.properties.is_a?(Hash) ? feature.properties["number"] : nil
      name = feature.name.presence || species_name(feature) || I18n.t("editor.kinds.#{feature.kind}", default: feature.kind.to_s.humanize)
      [ number && "n° #{number}", name ].compact.join(" · ")
    end

    def species_name(feature)
      id = feature.properties.is_a?(Hash) ? feature.properties["species_id"].to_s : ""
      return unless id.match?(/\A\d+\z/)
      @species_names ||= {}
      @species_names.fetch(id.to_i) do
        species = PlantSpecies.find_by(id: id.to_i)
        @species_names[id.to_i] = species && (species.common_name(I18n.locale.to_s).presence || species.latin_name)
      end
    end

    def ends_after_it_starts
      errors.add(:ended_at, :invalid) if ended_at && started_at && ended_at < started_at
    end

    def people_take_part
      allowed = map.participants.where(id: person_ids).pluck(:id)
      errors.add(:person_ids, :invalid) if (person_ids - allowed).any?
    end
end
