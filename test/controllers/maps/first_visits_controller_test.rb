require "test_helper"

# The visit of the week that closes the first hour in 3D: one note and one
# task per map, that come and go together.
class Maps::FirstVisitsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @user = users(:michael)
    @user.update!(admin: true)
    @map = Map.create!(name: "Une première heure", owner: @user, region: regions(:wallonia))
    sign_in_as @user
  end

  test "for anyone but an admin it does not exist, on the server either; one who only reads notes nothing" do
    @user.update!(admin: false)
    note
    assert_response :not_found
    get map_first_visit_path(@map), as: :json
    assert_response :not_found

    @map.memberships.create!(user: users(:alice), role: "viewer")
    users(:alice).update!(admin: true)
    sign_in_as users(:alice)
    note
    assert_response :forbidden
    assert_empty Task.where(map: @map)
  end

  test "noted once: from another tab, after a reload, in the other language" do
    get map_first_visit_path(@map), as: :json
    assert_nil response.parsed_body["visit"]

    note
    assert_response :created
    first = response.parsed_body
    task = @map.tasks.sole
    assert_equal [ "Aller voir : le passage de l'eau, à 40 pas de la maison", Date.new(2027, 1, 2), "field" ], [ task.title, task.due_on, task.task_list.key ]
    assert_equal [ "Le passage de l'eau", "note_point" ], first["feature"]["properties"].values_at("name", "kind")
    assert_equal task.features.sole.id, first.dig("visit", "noteId")

    note(name: "Waar het water loopt", title: "Gaan kijken: waar het water loopt, 40 passen van het huis", due_on: "2027-01-09")
    assert_response :ok
    assert_nil response.parsed_body["feature"]
    assert_equal first["visit"], response.parsed_body["visit"]
    get map_first_visit_path(@map), as: :json
    assert_equal first["visit"], response.parsed_body["visit"]
    assert_equal [ 1, 1 ], [ @map.tasks.count, @map.features.where(kind: "note_point").count ]
  end

  test "two tabs at the same moment note one visit" do
    visits = 2.times.map { FieldDay::FirstVisit.note!(Map.find(@map.id), by: @user, lng: 4.9, lat: 50.3, name: "Le creux", title: "Aller voir") }
    assert_equal [ true, false ], visits.map(&:created)
    assert_equal 1, visits.map { _1.task.id }.uniq.size
  end

  test "« Annuler » takes the note and its task, « Rétablir » brings the very same back" do
    note
    before = rows
    id = @map.features.sole.id
    arrange "undo", { op: "trash", id: }
    assert_equal [ [], [] ], rows
    get map_first_visit_path(@map), as: :json
    assert_nil response.parsed_body["visit"]

    arrange "redo", { op: "restore", id: }
    assert_equal before, rows
    get map_first_visit_path(@map), as: :json
    assert_equal id, response.parsed_body.dig("visit", "noteId")
  end

  test "a visit done stays when its note goes, and is not offered again" do
    note
    task = @map.tasks.sole
    patch map_task_path(@map, task), params: { task: { done: true, completed: true, completed_at: Time.current.iso8601 } }, as: :json
    assert task.reload.done?
    arrange "undo", { op: "trash", id: @map.features.sole.id }
    note
    assert_response :ok
    assert_equal({ "taskId" => task.id, "noteId" => nil, "dueOn" => "2027-01-02", "done" => true }, response.parsed_body["visit"])
  end

  test "its task deleted by a person, it can be noted again on the same note, whatever that one is called now" do
    note
    pin = @map.features.sole
    pin.update!(name: "Mon ruisseau")
    @map.tasks.sole.destroy!
    note
    assert_equal [ pin.id ], @map.features.pluck(:id)
    assert_equal [ pin.id ], @map.tasks.sole.features.map(&:id)
  end

  test "a place that is none is refused" do
    note(lng: "ici")
    assert_response :unprocessable_content
    assert_empty @map.task_lists
  end

  private
    def note(**more)
      visit = { lng: 4.9615, lat: 50.3187, name: "Le passage de l'eau", title: "Aller voir : le passage de l'eau, à 40 pas de la maison", notes: "Vas-y sous la pluie.", due_on: "2027-01-02" }
      post map_first_visit_path(@map), params: { visit: visit.merge(more) }, as: :json
    end

    def arrange(token, *changes)
      post map_arrangement_path(@map), params: { arrangement: { token:, changes: } }, as: :json
      assert_response :success
    end

    def rows = [ @map.task_lists.reload, Task.where(map: @map) ].map { |all| all.order(:id).map(&:attributes) }
end
