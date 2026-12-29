# « Ce samedi »: from the plan to the ground. What to do first this season
# (Board), a work staked out from two things that already stand on the land
# (Staking), what the relief cannot be sure of (Doubts), and the tasks that
# go to the phone (Take). It reads the implementation plan and the map's own
# tasks: nothing here has a table of its own.
module FieldDay
  # A key said to the person that the land, not a number, decides.
  class Error < StandardError; end

  # The coming Saturday, today when it is one: the day most gardens are worked.
  def self.saturday(today = Date.current) = today + ((6 - today.wday) % 7)

  # { id => name } of elements of one map: two swales nobody named, or named
  # alike, are « Baissière (1) » and « Baissière (2) », everywhere the same.
  def self.names(features)
    names = MapFeature.labels_for(features)
    features.reject(&:plant?).group_by { [ _1.map_id, _1.layer, _1.kind, _1.variant_id ] }.each do |(map_id, layer, kind, variant), group|
      same = MapFeature.active.where(map_id:, layer:, kind:, variant_id: [ nil, variant ].uniq).order(:id).to_a
      alike = MapFeature.labels_for(same).group_by(&:last).transform_values { |pairs| pairs.map(&:first) }
      group.each { |f| (ids = alike[names[f.id]].to_a).many? && ids.include?(f.id) && names[f.id] = "#{names[f.id]} (#{ids.index(f.id) + 1})" }
    end
    names
  end
end
