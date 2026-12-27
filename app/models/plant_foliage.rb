# What a plant keeps in winter when its sheet does not say (`foliage_type`
# empty, or a tree the catalogue does not know): evergreen or deciduous, from
# its genus, species by species where the genus disagrees. The 3D view, the
# shade and the section read it, so that a pine keeps its needles in January
# and a larch, a conifer too, loses them. A genus no table knows stays nil.
module PlantFoliage
  module_function

  # Species whose foliage is not their genus' (lower-case latin binomial).
  BY_SPECIES = {
    "quercus ilex" => "evergreen", "quercus suber" => "evergreen",
    "prunus laurocerasus" => "evergreen", "prunus lusitanica" => "evergreen",
    "viburnum tinus" => "evergreen", "ilex verticillata" => "deciduous",
    "ligustrum vulgare" => "semi-evergreen", "ligustrum ovalifolium" => "semi-evergreen",
    "magnolia grandiflora" => "evergreen", "rhamnus alaternus" => "evergreen"
  }.freeze

  BY_GENUS = {
    **%w[
      abies araucaria arbutus buxus calocedrus cedrus chamaecyparis citrus cryptomeria cupressus eriobotrya
      eucalyptus hedera ilex juniperus laurus olea photinia picea pinus pittosporum pseudotsuga pyracantha
      sequoia sequoiadendron taxus thuja trachycarpus tsuga
    ].index_with("evergreen"),
    # Conical trees that stand bare in winter.
    **%w[ginkgo larix liquidambar metasequoia pseudolarix taxodium].index_with("deciduous")
  }.freeze

  # The usual foliage for a latin name (« Pinus nigra »), or nil.
  def guess(latin_name)
    words = latin_name.to_s.downcase.split - %w[× x]
    BY_SPECIES[words.first(2).join(" ")] || BY_GENUS[words.first]
  end
end
