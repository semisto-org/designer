# What a climber of the design climbs on (« Grimpe sur », a plant's
# `climbs_on` property: the id of another element of the map). A support
# drawn for it (climber_support: a concrete mesh, a trellis, wires, a
# pergola, a post, an arch), a tree, a building, a wall or a fence near it.
# Twin of map/plants/climbing.ts (the plant sheet's choice).
#
# The 3D view draws a climber up to the height of what it climbs on, and
# PlantingAlerts warns about a climber that climbs on nothing.
module ClimbingSupport
  # Elements a climber can be set to climb on.
  KINDS = %w[climber_support plant existing_tree building shed shelter greenhouse wall fence].freeze
  # How far from the climber a support is offered on its sheet (m).
  REACH_M = 6
  # How high a climber goes on an element that says nothing of its height (m).
  DEFAULT_HEIGHTS = {
    "climber_support" => 2.0, "existing_tree" => 8.0, "building" => 6.0, "shed" => 2.5, "shelter" => 2.5,
    "greenhouse" => 2.5, "wall" => 1.0, "fence" => 1.2
  }.freeze
  # A climber goes up a tree to about this share of the tree's height.
  TREE_SHARE = 0.7
  # The strata of a climber.
  STRATA = "vine"

  module_function

  # The id a plant names as its support, or nil.
  def support_id(feature)
    value = feature.properties["climbs_on"]
    value.is_a?(Integer) ? value : (value.to_s.match?(/\A\d+\z/) ? value.to_i : nil)
  end

  # Whether `support` can carry a climber: one of KINDS, active and still there.
  def usable?(support)
    support.present? && KINDS.include?(support.kind) && support.status == "active" && !support.removed?
  end

  # How high a climber goes on `support` (m). `tree_height`: the adult
  # height of a plant of the design used as a support (its species').
  def height_of(support, tree_height: nil)
    case support.kind
    when "plant"
      ((tree_height || 0).positive? ? tree_height : DEFAULT_HEIGHTS["existing_tree"]) * TREE_SHARE
    when "existing_tree"
      (positive(support.properties["height_m"]) || DEFAULT_HEIGHTS["existing_tree"]) * TREE_SHARE
    else
      positive(support.properties["height_m"]) || DEFAULT_HEIGHTS.fetch(support.kind, 2.0)
    end
  end

  def positive(value)
    number = Float(value, exception: false)
    number&.positive? ? number : nil
  end
end
