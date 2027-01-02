require "test_helper"

class GardenDiagnosisTest < ActiveSupport::TestCase
  M_LAT = 1 / 111_320.0
  M_LNG = 1 / (111_320.0 * Math.cos(50.34 * Math::PI / 180))
  NONE = Providers::Pvgis.build({ "PVGIS_PROVIDER" => "none" })
  TODAY = Date.new(2027, 1, 2)

  setup do
    @map = maps(:ahinvaux)
    @map.features.delete_all
    @map.soil_samples.destroy_all
    @map.update!(boundary: square(0, 0, 60))
  end

  def at(east, north) = [ 4.905 + east * M_LNG, 50.34 + north * M_LAT ]
  def square(east, north, half) = { "type" => "Polygon", "coordinates" => [ [ [ -half, -half ], [ half, -half ], [ half, half ], [ -half, half ], [ -half, -half ] ].map { |x, y| at(east + x, north + y) } ] }
  def dot(east, north) = { "type" => "Point", "coordinates" => at(east, north) }

  def plant(east, north, species, **props)
    @map.features.create!(layer: "plants", kind: "plant", geometry: dot(east, north), properties: { "species_id" => plant_species(species).id, **props.stringify_keys })
  end

  def bed = @bed ||= @map.features.create!(layer: "structures", kind: "raised_bed", name: "Potager", geometry: square(0, 0, 2))

  # A wide alder close to the south of the bed: its shade grows with it.
  def shade_the_bed(**)
    bed
    plant_species(:alder).update!(spread_min_m: 15, spread_max_m: 16)
    @alder = plant(0, -4, :alder, **)
  end

  def read(**) = GardenDiagnosis.new(@map.reload, today: TODAY, sun: Sun::PlantSun.new(@map, provider: NONE, today: TODAY), climate: false, observed: false, **).as_json

  def remark(json, key) = json[:remarks].find { _1[:key] == key }

  test "a bed that loses its sun to a tree: why, and the nearest place that gives it back" do
    shade_the_bed
    json = read
    found = remark(json, "sun:bed:#{bed.id}")

    assert found[:now]
    assert_equal "sun", found[:theme]
    assert_equal [ bed.id, @alder.id ], found[:featureIds]
    assert_includes found[:why], I18n.t("diagnosis.directions.S")
    action = found[:action]
    assert_equal [ "move", @alder.id, @alder.lock_version ], action.values_at(:kind, :featureId, :lockVersion)

    @alder.update!(geometry: { "type" => "Point", "coordinates" => [ action[:lng], action[:lat] ] })
    after = read
    assert_nil remark(after, "sun:bed:#{bed.id}"), "once moved, the bed keeps its sun"
    assert after[:plan][:beds].first[:hours].values.all? { _1 >= Sun::PlantSun::FULL_SUN }
  end

  test "a tree already in the ground is never to be moved" do
    shade_the_bed(planted_on: "2010-03-01")
    found = remark(read, "sun:bed:#{bed.id}")
    assert_equal "open", found[:action][:kind]
  end

  test "a species of acid ground on a measured chalky soil" do
    species = plant_species(:apple)
    species.update!(soil_ph: %w[acidic])
    tree = plant(20, 20, :apple)
    assert_nil remark(read, "soil:ph:#{species.id}"), "nothing measured, nothing said"

    @map.soil_samples.create!(label: "S1", location: GeoJsonGeometry::FACTORY.point(*at(20, 10)), status: "sampled", results: { "ph_water" => 7.4 })
    found = remark(read, "soil:ph:#{species.id}")
    assert_equal [ tree.id ], found[:featureIds]
    assert_includes found[:why], "7,4"
    assert_includes read[:goodPoints].pluck(:key), "soil"
  end

  test "a dense garden: the widest shades apart, the others gathered in one remark" do
    plant_species(:alder).update!(spread_min_m: 7, spread_max_m: 8)
    6.times { |i| plant(-50 + 20 * i, 0, :alder); plant(-50 + 20 * i, 2, :apple) }
    shades = read[:remarks].select { _1[:key].start_with?("sun:shade:") }
    assert_equal 4, shades.size
    assert_equal 3, shades.find { _1[:key] == "sun:shade:rest" }[:featureIds].size
  end

  test "the free plan reads the dangers in full and only the subject of the rest" do
    shade_the_bed
    @map.features.create!(layer: "networks", kind: "electric_line", properties: { "buried" => false, "height_m" => 6 },
                          geometry: { "type" => "LineString", "coordinates" => [ at(-20, -5), at(20, -5) ] })
    json = read(entitled: false, include_networks: true)

    assert_not json[:entitled]
    assert_equal %w[safety], json[:remarks].pluck(:theme).uniq
    assert json[:remarks].all? { _1[:why].present? && _1[:todo].present? }
    assert_includes json[:locked], { theme: "sun", count: 1 }
    assert_empty json[:plan][:beds]
    assert_not_includes json.to_json, "sun:bed"
  end

  test "overhead lines are neither told nor drawn without the networks" do
    shade_the_bed
    line = @map.features.create!(layer: "networks", kind: "electric_line", properties: { "buried" => false, "height_m" => 6 },
                                 geometry: { "type" => "LineString", "coordinates" => [ at(-20, -5), at(20, -5) ] })
    json = read
    assert_nil remark(json, "power_line:#{@alder.id}")
    assert_not_includes json[:plan][:shapes].pluck(:id), line.id
    assert_includes read(include_networks: true)[:plan][:shapes].pluck(:id), line.id
  end

  test "« J'ai vu » is remembered until the remark grows" do
    shade_the_bed
    key = "sun:bed:#{bed.id}"
    @map.risk_checks.create!(key:, severity: "high", feature_ids: [ bed.id, @alder.id ], user: @map.owner)
    assert_equal @map.owner.display_name, remark(read, key)[:seen][:by]

    @map.risk_checks.first.update!(feature_ids: [ bed.id ])
    assert_nil remark(read, key)[:seen]
  end

  test "remarks never carry the number a plant has on the plan" do
    shade_the_bed
    remarks = read[:remarks]
    assert_not_empty remarks
    remarks.each { assert_no_match(/n° ?\d/, "#{_1[:title]} #{_1[:why]}") }
  end

  test "every text exists in Dutch too" do
    shade_the_bed
    I18n.with_locale(:nl) { assert_no_match(/translation missing/i, read.to_json) }
  end
end
