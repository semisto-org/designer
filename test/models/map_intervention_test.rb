require "test_helper"

class MapInterventionTest < ActiveSupport::TestCase
  setup do
    @map = maps(:ahinvaux)
    @michael = users(:michael)
  end

  test "everything done on the map meanwhile belongs to it, and closing files its report once" do
    old = @map.features.create!(layer: "plants", kind: "plant", geometry: point(lng: 4.906, lat: 50.341), properties: { "species_id" => plant_species(:apple).id })
    old.update_columns(created_at: 2.days.ago, updated_at: 2.days.ago)
    task = @map.task_lists.create!(name: "Entretien").tasks.create!(title: "Pailler le massif B")
    intervention = nil
    travel_to Time.zone.local(2026, 12, 9, 9, 0) do
      intervention = @map.interventions.create!(title: "Entretien d'hiver", started_by: @michael, started_at: Time.current, person_ids: [ @michael.id ])
    end
    travel_to Time.zone.local(2026, 12, 9, 10, 30) do
      old.update!(properties: old.properties.merge("planted_on" => "2026-12-09"))
      @map.features.create!(layer: "structures", kind: "fence", name: "Clôture du poulailler", geometry: { "type" => "LineString", "coordinates" => [ [ 4.906, 50.341 ], [ 4.907, 50.341 ] ] })
      task.update!(completed_at: Time.current, completed_by: @michael)
    end
    travel_to Time.zone.local(2026, 12, 9, 12, 5) do
      assert_equal({ planted: 1, added: 1, changed: 0, tasksDone: 1, observations: 0, photos: 0 }, intervention.gestures.counts)
      intervention.close!(by: @michael, notes: "Repositionné tous les ligneux.")
    end

    document = intervention.reload.map_document
    assert document
    assert_equal [ "Interventions" ], document.tags
    report = intervention.report_markdown
    assert_match "# Entretien d'hiver", report
    assert_match "de 9 h 00 à 12 h 05 (3 h 05)", report
    assert_match "Repositionné tous les ligneux.", report
    assert_match "Mis en terre (1)", report
    assert_match "Clôture du poulailler", report
    assert_match "Pailler le massif B", report

    assert_no_difference -> { MapDocument.count } do
      intervention.close!(by: @michael)
    end
  end

  test "one intervention under way per map, and only people of the map" do
    @map.interventions.create!(title: "A", started_at: Time.current)
    assert_raises(ActiveRecord::RecordNotUnique) { @map.interventions.create!(title: "B", started_at: Time.current) }
    other = @map.interventions.new(title: "C", started_at: 1.day.ago, ended_at: 1.day.ago + 1.hour, person_ids: [ users(:bob).id ])
    assert_not other.valid?
  end

  test "an intervention left open closes itself after midnight, to reread" do
    intervention = @map.interventions.create!(title: "Taille", started_by: @michael, started_at: Time.zone.local(2026, 12, 9, 14, 0))
    MapInterventionsCloseJob.perform_now(now: Time.zone.local(2026, 12, 10, 0, 5))
    intervention.reload
    assert intervention.auto_closed?
    assert_equal Time.zone.local(2026, 12, 9).end_of_day.to_i, intervention.ended_at.to_i
    assert_match "Fermée automatiquement", intervention.report_markdown
    assert intervention.map_document
  end
end
