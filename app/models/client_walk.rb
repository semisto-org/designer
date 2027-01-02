# « La balade »: a few stops on the 3D view of a map, kept by going there, for
# the people the project is for (relief/walk). Each stop says where one looks
# from, the year, the season and a sentence.
#
# The stops are the team's until someone gives the walk: what a client opens
# is an edition (ClientWalkEdition), frozen, never these records.
class ClientWalk < ApplicationRecord
  MAX_STOPS = 12

  # Refused, with what to tell the person.
  class Refused < StandardError; end
  # Someone took this stop away meanwhile.
  class Gone < StandardError; end

  belongs_to :map
  has_many :editions, class_name: "ClientWalkEdition", dependent: :destroy

  def self.for(map)
    find_by(map_id: map.id) || create!(map:)
  rescue ActiveRecord::RecordNotUnique
    find_by!(map_id: map.id)
  end

  # The edition clients open, nil when nothing is given.
  def shared = editions.shared.order(:shared_at, :id).last

  # Who has a link to it.
  def guests
    ClientGuest.active.where.not(walk_token: nil).where(client_channel_id: ClientChannel.where(map_id:).select(:id)).order(:id)
  end

  # One stop kept, at a place among the others (the end when nothing is
  # said). Asked twice, or brought back by « Annuler », it is there once.
  def keep!(attributes, at: nil)
    stop = Walks::Stop.read(attributes)
    change do |list|
      next if list.any? { _1["id"] == stop["id"] }
      raise Refused, I18n.t("relief_walk.errors.too_many", count: MAX_STOPS) if list.size >= MAX_STOPS
      list.insert(at ? at.to_i.clamp(0, list.size) : list.size, stop)
    end
    stop
  end

  # Only what is named changes: two people on the same stop lose nothing.
  def edit!(id, attributes)
    edited = nil
    change { |list| edited = list[place_of(list, id)].replace(Walks::Stop.read(list[place_of(list, id)].merge(attributes))) }
    edited
  end

  def move!(id, to)
    change do |list|
      stop = list.delete_at(place_of(list, id))
      list.insert(to.to_i.clamp(0, list.size), stop)
    end
  end

  # The stop taken away and where it stood, to bring it back.
  def remove!(id)
    taken = nil
    change do |list|
      at = place_of(list, id)
      taken = [ list.delete_at(at), at ]
    end
    taken
  end

  # Whether what a client opens is no longer what was composed.
  def changed_since_shared?
    edition = shared
    edition.present? && edition.stops != public_stops
  end

  # In what, for the person who gives it again: the names of the stops that
  # came, went or changed, and whether those that stay changed places.
  def difference
    given = shared&.stops.to_a.index_by { _1["id"] }
    now = public_stops.index_by { _1["id"] }
    stay = now.keys & given.keys
    {
      added: now.except(*given.keys).values.pluck("name"), removed: given.except(*now.keys).values.pluck("name"),
      edited: stay.reject { now[_1] == given[_1] }.map { now[_1]["name"] }, moved: stay != given.keys & now.keys
    }
  end

  # Says whether the stops one read are still those of the walk.
  def version = updated_at.to_fs(:usec)

  # Every link stops at once, and what it opened is erased with its files.
  def withdraw!
    transaction do
      guests.update_all(walk_token: nil, updated_at: Time.current)
      editions.destroy_all
    end
  end

  private
    def public_stops = stops.map { Walks::Stop.public(_1) }

    def change
      with_lock do
        list = stops.deep_dup
        yield list
        update!(stops: list) if list != stops
      end
    end

    def place_of(list, id) = list.index { _1["id"] == id.to_s } || raise(Gone)
end
