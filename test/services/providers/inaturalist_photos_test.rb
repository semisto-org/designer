require "test_helper"

class Providers::InaturalistPhotosTest < ActiveSupport::TestCase
  API = %r{\Ahttps://api\.inaturalist\.org/v1/observations}

  test "free photos of the flower and the fruit, with their credit" do
    stub_observations
    photos = Providers::InaturalistPhotos.new.for("Mespilus germanica")
    assert_equal [ [ 11, "flower" ], [ 21, "fruit" ] ], photos.map { [ _1.id, _1.part ] }
    flower = photos.first
    assert_equal [ "Celeste Ray", "CC BY 4.0", "https://www.inaturalist.org/observations/1" ], [ flower.author, flower.license, flower.page_url ]
    assert_equal "https://inaturalist-open-data.s3.amazonaws.com/photos/11/large.jpg", flower.large_url
  end

  test "unavailable rather than empty when it does not answer" do
    stub_request(:get, API).to_return(status: 500)
    assert_raises(Providers::InaturalistPhotos::Unavailable) { Providers::InaturalistPhotos.new.for("Mespilus germanica") }
    assert_raises(Providers::InaturalistPhotos::Unavailable) { Providers::InaturalistPhotos.build("INATURALIST_PROVIDER" => "none").for("Mespilus germanica") }
  end

  test "the chosen photos join the species once" do
    stub_observations
    stub_request(:get, "https://inaturalist-open-data.s3.amazonaws.com/photos/21/large.jpg").to_return(status: 200, body: "jpeg")
    species = PlantSpecies.create!(latin_name: "Mespilus germanica")
    2.times { PlantPhotoImportJob.perform_now(species.id, [ { "id" => 21, "part" => "fruit" }, { "id" => 999 } ]) }
    photo = species.photos.sole
    assert_equal [ "inaturalist", "fruit", "CC0", "inat" ], [ photo.source, photo.part, photo.license, photo.author ]
    assert photo.image.attached?
  end

  private
    def stub_observations
      stub_request(:get, API).with(query: hash_including("term_value_id" => "13"))
                             .to_return(status: 200, body: { results: [ row(1, 11, "cc-by", name: "Celeste Ray"), row(2, 12, "cc-by-nc") ] }.to_json)
      stub_request(:get, API).with(query: hash_including("term_value_id" => "14"))
                             .to_return(status: 200, body: { results: [ row(3, 21, "cc0") ] }.to_json)
    end

    def row(id, photo, license, name: nil)
      { id:, user: { name:, login: "inat" }, photos: [ { id: photo, license_code: license, url: "https://inaturalist-open-data.s3.amazonaws.com/photos/#{photo}/square.jpg", original_dimensions: { width: 10, height: 8 } } ] }
    end
end
