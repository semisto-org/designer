require "test_helper"

class TreeNameTest < ActiveSupport::TestCase
  test "reads the tree behind a name typed freely" do
    {
      "Pin d'Autriche" => "Pinus nigra", "Pin d’Autriche" => "Pinus nigra", "Pin" => "Pinus",
      "Grand chêne du talus sud" => "Quercus", "Chêne d'Amérique" => "Quercus rubra", "Chêne vert" => "Quercus ilex",
      "Aulne x7" => "Alnus", "Laurier-cerise" => "Prunus laurocerasus", "Oude linde" => "Tilia", "Zwarte den" => "Pinus nigra"
    }.each { |typed, latin| assert_equal latin, TreeName.latin(typed), typed }
  end

  test "a word inside another names nothing" do
    assert_equal "Crataegus", TreeName.latin("Aubépine"), "no « pin » in there"
    assert_nil TreeName.latin("Arbre isolé (espèce à préciser)")
    assert_nil TreeName.latin(nil)
  end

  test "a latin name stays as typed" do
    assert_equal "Pinus nigra subsp. laricio", TreeName.latin("Pinus nigra subsp. laricio")
    assert_nil TreeName.latin_as_typed("Pin d'Autriche")
  end

  test "every common name leads to a tree the 3D can draw" do
    TreeName::COMMON.each_value { |latin| assert TreeName.latin_as_typed(latin), latin }
  end

  test "conifers keep their needles, except those that lose them" do
    assert_equal "evergreen", PlantFoliage.guess("Pinus nigra")
    assert_equal "deciduous", PlantFoliage.guess("Larix decidua"), "a larch stands bare in winter"
    assert_equal "evergreen", PlantFoliage.guess("Quercus ilex")
    assert_nil PlantFoliage.guess("Quercus robur")
    assert_nil PlantFoliage.guess(nil)
  end
end
