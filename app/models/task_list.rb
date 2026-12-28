# A list of tasks on a map (« Tâches »): the four lists Semisto adds by
# default, one per step of the journey, and any list the team makes
# (« Chantier de mars », « Devis »…). `key` marks a default list.
class TaskList < ApplicationRecord
  include MapActivity
  map_activity :tasks

  NAME_MAX_LENGTH = 80
  # The list that holds the season steps of the team board.
  SEASON_KEY = "season"
  # The client's maintenance notebook (« Carnet d'entretien »): what the
  # client turns into tasks from the deliverable's garden calendar.
  MAINTENANCE_KEY = "maintenance"
  # What a message of the discussion asked to go and see (« À voir sur place »).
  FIELD_KEY = "field"

  belongs_to :map
  belongs_to :created_by, class_name: "User", optional: true
  has_many :tasks, -> { ordered }, dependent: :delete_all, inverse_of: :task_list

  normalizes :name, with: ->(name) { name.to_s.squish }
  validates :name, presence: true, length: { maximum: NAME_MAX_LENGTH }

  scope :ordered, -> { order(:position, :id) }

  before_create :append_position

  # The map's season list (« Calendrier de la saison »), made on first use.
  def self.season!(map, by:)
    map.task_lists.find_by(key: SEASON_KEY) ||
      map.task_lists.create!(key: SEASON_KEY, name: I18n.t("team_board.season_list"), created_by: by)
  end

  # The map's maintenance notebook, made on first use.
  def self.maintenance!(map, by:)
    map.task_lists.find_by(key: MAINTENANCE_KEY) ||
      map.task_lists.create!(key: MAINTENANCE_KEY, name: I18n.t("tasks.maintenance_list"), created_by: by)
  end

  # The map's list of things to go and see, made on first use.
  def self.field!(map, by:)
    map.task_lists.find_by(key: FIELD_KEY) ||
      map.task_lists.create!(key: FIELD_KEY, name: I18n.t("messages.field.list"), created_by: by)
  end

  # Puts the list at `index` among the map's lists (0-based, clamped).
  def move_to!(index)
    transaction do
      others = map.task_lists.ordered.where.not(id:).to_a
      others.insert(index.to_i.clamp(0, others.size), self)
      others.each_with_index { |list, i| list.update_column(:position, i) }
      reload
    end
  end

  def as_json(*)
    { id:, name:, key:, position: }
  end

  private
    def append_position
      self.position = (map.task_lists.maximum(:position) || -1) + 1
    end
end
