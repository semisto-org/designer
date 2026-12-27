# The latin name behind what someone typed for a tree the catalogue does not
# know: « Pin d'Autriche » is a Pinus nigra, « Grand chêne du talus sud » a
# Quercus, « Oude linde » a Tilia. Only a guess, precise to the genus at
# least, for drawing the tree as what it is (silhouette, leaves, winter);
# never written on the map nor shown as a fact.
module TreeName
  module_function

  # French and Dutch names, without case or accents. The longest one found wins.
  COMMON = {
    # Conifers
    "pin" => "Pinus", "pins" => "Pinus", "pin noir" => "Pinus nigra", "pin d'autriche" => "Pinus nigra",
    "pin sylvestre" => "Pinus sylvestris", "pin parasol" => "Pinus pinea", "pin pignon" => "Pinus pinea",
    "den" => "Pinus", "grove den" => "Pinus sylvestris", "zwarte den" => "Pinus nigra", "oostenrijkse den" => "Pinus nigra",
    "epicea" => "Picea", "fijnspar" => "Picea abies", "spar" => "Picea", "sapin" => "Abies", "zilverspar" => "Abies",
    "douglas" => "Pseudotsuga menziesii", "douglasspar" => "Pseudotsuga menziesii",
    "meleze" => "Larix", "lork" => "Larix", "lariks" => "Larix", "cedre" => "Cedrus", "ceder" => "Cedrus",
    "if" => "Taxus baccata", "venijnboom" => "Taxus baccata", "genevrier" => "Juniperus", "jeneverbes" => "Juniperus",
    "thuya" => "Thuja", "levensboom" => "Thuja", "cypres" => "Cupressus", "cipres" => "Cupressus",
    "cypres chauve" => "Taxodium distichum", "moerascipres" => "Taxodium distichum",
    # Broadleaves
    "chene" => "Quercus", "eik" => "Quercus", "chene vert" => "Quercus ilex", "steeneik" => "Quercus ilex",
    "chene d'amerique" => "Quercus rubra", "chene rouge" => "Quercus rubra", "amerikaanse eik" => "Quercus rubra",
    "hetre" => "Fagus", "beuk" => "Fagus", "charme" => "Carpinus", "haagbeuk" => "Carpinus",
    "frene" => "Fraxinus", "gewone es" => "Fraxinus", "tilleul" => "Tilia", "linde" => "Tilia",
    "erable" => "Acer", "esdoorn" => "Acer", "sycomore" => "Acer pseudoplatanus", "erable champetre" => "Acer campestre",
    "veldesdoorn" => "Acer campestre", "bouleau" => "Betula pendula", "berk" => "Betula pendula",
    "aulne" => "Alnus", "els" => "Alnus", "orme" => "Ulmus", "iep" => "Ulmus", "olm" => "Ulmus",
    "peuplier" => "Populus", "tremble" => "Populus", "populier" => "Populus", "ratelpopulier" => "Populus",
    "saule" => "Salix alba", "wilg" => "Salix alba", "saule marsault" => "Salix caprea", "boswilg" => "Salix caprea",
    "saule pleureur" => "Salix babylonica", "treurwilg" => "Salix babylonica",
    "platane" => "Platanus", "plataan" => "Platanus", "robinier" => "Robinia", "robinia" => "Robinia",
    "marronnier" => "Aesculus", "paardenkastanje" => "Aesculus", "chataignier" => "Castanea sativa", "tamme kastanje" => "Castanea sativa",
    "sorbier" => "Sorbus", "lijsterbes" => "Sorbus", "alisier" => "Sorbus", "cormier" => "Sorbus domestica",
    "aubepine" => "Crataegus", "meidoorn" => "Crataegus", "sureau" => "Sambucus", "vlier" => "Sambucus",
    "cornouiller" => "Cornus", "kornoelje" => "Cornus", "fusain" => "Euonymus", "kardinaalsmuts" => "Euonymus",
    "houx" => "Ilex aquifolium", "hulst" => "Ilex aquifolium", "buis" => "Buxus", "buxus" => "Buxus",
    "laurier" => "Laurus", "laurier cerise" => "Prunus laurocerasus", "laurierkers" => "Prunus laurocerasus",
    "prunellier" => "Prunus spinosa", "sleedoorn" => "Prunus spinosa",
    # Fruit and nut trees
    "pommier" => "Malus", "appelboom" => "Malus", "poirier" => "Pyrus", "perenboom" => "Pyrus", "perelaar" => "Pyrus",
    "cerisier" => "Prunus avium", "merisier" => "Prunus avium", "kersenboom" => "Prunus avium", "kerselaar" => "Prunus avium",
    "prunier" => "Prunus domestica", "pruimenboom" => "Prunus domestica", "pruimelaar" => "Prunus domestica",
    "pecher" => "Prunus persica", "perzikboom" => "Prunus persica", "abricotier" => "Prunus armeniaca",
    "amandier" => "Prunus dulcis", "noyer" => "Juglans", "walnoot" => "Juglans", "notelaar" => "Juglans", "okkernoot" => "Juglans",
    "noisetier" => "Corylus avellana", "hazelaar" => "Corylus avellana", "neflier" => "Mespilus", "mispel" => "Mespilus",
    "cognassier" => "Cydonia", "kweepeer" => "Cydonia", "murier" => "Morus", "moerbei" => "Morus", "figuier" => "Ficus", "vijgenboom" => "Ficus"
  }.freeze

  PATTERN = /(?<![a-z])(?:#{COMMON.keys.sort_by { -_1.length }.map { Regexp.escape(_1) }.join("|")})(?![a-z])/

  # The latin name a text names, or nil: as typed when it is one already,
  # else the longest common name in it.
  def latin(text)
    latin_as_typed(text) || begin
      plain = I18n.transliterate(text.to_s.tr("’", "'")).downcase.tr("-", " ").squish
      COMMON[plain.scan(PATTERN).max_by(&:length)]
    end
  end

  # The text itself when it starts with a genus the 3D knows (« Pinus nigra »), else nil.
  def latin_as_typed(text)
    text = text.to_s.squish
    genus = text.downcase.split.first
    text if genus && (PlantCrownForm::BY_GENUS.key?(genus) || PlantFoliage::BY_GENUS.key?(genus) || PlantLook::BY_GENUS.key?(genus))
  end
end
