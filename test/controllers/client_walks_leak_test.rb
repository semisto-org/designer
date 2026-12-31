require "test_helper"
require_relative "../test_helpers/client_walk_test_helper"
require_relative "../test_helpers/collab_test_helper"

# The walk of a client is an address without an account. This builds a map with
# everything that must stay in the team, each thing marked with a word of its
# own, then asks for everything the address answers and looks for each word:
# in the page, its props, its files, its headers and its refusals.
class ClientWalksLeakTest < ActionDispatch::IntegrationTest
  include ClientWalkTestHelper

  MARK = "zqx".freeze

  setup do
    @owner = users(:michael)
    @owner.update!(name: "Karim Hôte", email_address: "karim.#{MARK}@example.org")
    @colleague = make_user("Anouk #{MARK}collegue", email: "anouk.#{MARK}@example.org")
    @map = walking_map(owner: @owner)
    @here = { lng: 4.9001, lat: 50.3401 }
    @secrets = []
    fill
  end

  # A word of its own, to find where something came out.
  def secret(what) = "#{MARK}#{what}".tap { @secrets << _1 }

  def feature(layer, kind, geometry, **rest) = @map.features.create!(layer:, kind:, geometry:, created_by: @colleague, updated_by: @colleague, **rest)
  def line(lat: 50.3401) = { "type" => "LineString", "coordinates" => [ [ 4.9000, lat ], [ 4.90015, lat + 0.00005 ] ] }

  def fill
    @map.update!(name: secret("nomdujardin"), description: secret("description"), address: "#{secret("rue")} 14, 5530 Yvoir", parcels: [ { "id" => secret("parcelle") } ],
                 promised_what: secret("promesse"), closed_note: secret("cloture"), budget_overrides: { "services" => 812_347 },
                 project: { "who" => { "people" => [ { "name" => secret("proprietaire"), "email" => "proprio.#{MARK}@example.org", "phone" => "0478#{MARK}" } ], "care" => secret("sante") },
                            "ambitions" => { "notes" => secret("ambition") } })
    @map.memberships.create!(user: @colleague, role: "editor")

    # What the client may see, holding what they may not.
    apple = { "species_id" => plant_species(:apple).id, "quantity" => 1, "own_name" => secret("nompropre"), "unit_price_cents" => 4_711, "price" => secret("prix"), "supplier" => secret("pepiniere"),
              "height_m" => "4 m #{secret("horsformat")}", "material" => "Chez #{secret("phrase")}", "health" => { "note" => secret("objet") } }
    @tree = feature("plants", "plant", point(**@here), name: secret("nomarbre"), notes: secret("notearbre"), tags: [ secret("etiquette") ], properties: apple, rationale: secret("raisonacceptee"), source: "ai")
    @pond = feature("water", "pond", square(lng: 4.90015, lat: 50.3402, size: 0.00004), name: secret("nommare"), notes: secret("notemare"),
                    properties: { "depth_m" => 1.4, "price_cents" => 471_100, "contact" => secret("contact"), "from_id" => 1 })
    @hidden = {
      network: feature("networks", "water_pipe", line, name: secret("conduite"), properties: { "diameter_mm" => 32, "note" => secret("vanne") }),
      cable: feature("networks", "electric_line", line(lat: 50.3402), name: secret("cable"), properties: {}),
      note: feature("notes", "note", point(**@here), name: secret("notecarte"), notes: secret("texte"), properties: {}),
      zone: feature("drawings", "zone", square(lng: 4.9001, lat: 50.3401, size: 0.00003), name: secret("zone"), properties: {}),
      draft: feature("plants", "plant", point(lng: 4.90012, lat: 50.34012), name: secret("brouillon"), rationale: secret("raison"), source: "ai", status: "draft", properties: { "species_id" => plant_species(:apple).id }),
      refused: feature("plants", "plant", point(lng: 4.90013, lat: 50.34012), name: secret("refuse"), rationale: secret("raisonrefusee"), source: "ai", status: "rejected", properties: {}),
      gas: feature("networks", "gas_tank", point(**@here), name: secret("gaz"), properties: {})
    }.compact
    kept = @map.variants.create!(name: secret("ideeretenue"), notes: secret("noteidee"), retained: true, created_by: @colleague)
    other = @map.variants.create!(name: secret("autreidee"), created_by: @colleague)
    feature("water", "pond", square(lng: 4.9000, lat: 50.3400, size: 0.00004), name: secret("mareretenue"), variant: kept, properties: { "depth_m" => 0.8, "planned" => true })
    @hidden[:other_idea] = feature("water", "pond", square(lng: 4.9001, lat: 50.3400, size: 0.00004), name: secret("mareautre"), variant: other, properties: { "depth_m" => 0.913, "planned" => true })
    @hidden[:trashed] = feature("water", "pond", square(lng: 4.9001, lat: 50.3400, size: 0.00004), name: secret("marejetee"), deleted_at: Time.current, properties: { "depth_m" => 0.917 })

    Comment.create!(commentable: @map, author: @colleague, body: secret("discussion"))
    TaskList.field!(@map, by: @colleague).tasks.create!(map: @map, title: secret("tache"), notes: secret("notetache"), created_by: @colleague)
    @map.project_expenses.create!(user: @colleague, spent_on: Date.current, label: secret("depense"), supplier: secret("fournisseur"), category: "plants", amount_cents: 471_100, paid_by: ProjectExpense::PAYERS.first)
    @map.project_invoices.create!(user: @colleague, number: secret("facture"), issued_on: Date.current, services_cents: 812_347, note: secret("notefacture"))
    @map.time_entries.create!(user: @colleague, worked_on: Date.current, minutes: 60, phase: TimeEntry::PHASES.first, note: secret("heures"))
    @map.soil_samples.create!(created_by: @colleague, label: secret("sol"), notes: secret("notesol"))
    MapDocument.build_markdown(map: @map, title: secret("document"), content: secret("contenu"), by: @colleague).save!
    @map.photos.create!(uploaded_by: @colleague, caption: secret("photo")) { |photo| photo.image.attach(io: StringIO.new(ClientWalkTestHelper::PICTURE), filename: "#{secret("fichier")}.jpg", content_type: "image/jpeg") }

    @guest = invite_client(@map, name: "Claire Dumont", email: "claire.#{MARK}@example.org")
    @other_guest = invite_client(@map, name: secret("autreclient"), email: "paul.#{MARK}@example.org")
    @guest.client_channel.messages.create!(author: @owner, body: secret("conversation"), location: [ 4.9001, 50.3401 ])
    @guest.client_channel.messages.create!(client_guest: @other_guest, body: secret("reponseautre"), location: [ 4.9001, 50.3401 ])
    stub_request(:any, /overpass/).to_return(status: 200, body: {
      elements: [ { type: "way", id: 7, tags: { highway: "residential", name: secret("nomderue"), ref: secret("ref") }, nodes: [ 1, 2 ], geometry: [ { lat: 50.3400, lon: 4.8999 }, { lat: 50.3402, lon: 4.9004 } ] },
                  { type: "way", id: 8, tags: { building: "house", "addr:street": secret("adressemaison"), name: secret("nommaison") },
                    geometry: [ [ 4.8999, 50.3400 ], [ 4.9000, 50.3400 ], [ 4.9000, 50.3401 ], [ 4.8999, 50.3400 ] ].map { |lon, lat| { lat:, lon: } } } ]
    }.to_json)

    walk = ClientWalk.for(@map)
    walk.keep!(stop("halte1", picture: "data:image/jpeg;base64,#{Base64.strict_encode64(secret("vignette") * 3)}", private: secret("clef")))
    ClientWalkEdition.freeze!(walk).share!
    @other_guest.open_walk!
    @guest.open_walk!
  end

  # Everything the address answers, one after the other: { what => whole answer }.
  def everything
    base = "/walk/#{@guest.walk_token}"
    answers = {}
    keep = ->(what) { answers[what] = "#{response.status}\n#{response.headers.to_h.map { |pair| pair.join(": ") }.join("\n")}\n\n#{readable(response)}" }
    get base
    assert_response :success
    keep.("page")
    get base, headers: inertia_headers
    assert_response :success
    @props = response.parsed_body["props"]
    keep.("props")
    addresses = @props["files"].values.compact + [ @props["buildingsUrl"], @props["roadsUrl"] ].compact
    assert_equal 6, addresses.size
    addresses.each do |address|
      get address
      assert_response :success, address
      keep.(address)
    end
    post "#{base}/answers", params: { answer: { body: "Ici, l'eau reste", **@here } }, as: :json
    assert_response :created
    keep.("answer")
    # Their words come back to them, with the reply; not what was said elsewhere.
    mine = @guest.client_channel.messages.last
    @guest.client_channel.messages.create!(author: @colleague, parent: mine, body: "On regarde avec @#{@colleague.display_name}")
    get base, headers: inertia_headers
    keep.("props once answered")
    assert_equal [ [ "Anouk", "On regarde avec Anouk" ] ], response.parsed_body.dig("props", "said", 0, "replies").map { _1.values_at("by", "body") }
    # What it refuses.
    %w[/terrain/first_terrain /terrain/map /around/networks /around/parcels].each do |path|
      get "#{base}#{path}"
      assert_response :not_found, path
      keep.(path)
    end
    post "#{base}/answers", params: { answer: { body: "" } }, as: :json
    keep.("empty")
    post "#{base}/answers", params: { answer: { body: "x" * 5_000 } }, as: :json
    keep.("long")
    @other_guest.close_walk!
    @guest.close_walk!
    get base
    assert_response :gone
    keep.("gone")
    get base, headers: inertia_headers
    keep.("gone props")
    get "#{base}/terrain/grid"
    assert_response :gone
    keep.("gone file")
    get "/walk/#{"a" * 40}"
    keep.("unknown")
    answers
  end

  # As it was sent, and what it says once opened: escaped, or compressed.
  def readable(response)
    body = response.body.b
    body = ActiveSupport::Gzip.decompress(body).b if response.headers["Content-Encoding"] == "gzip"
    text = body.dup.force_encoding("UTF-8").scrub
    "#{text}\n#{CGI.unescapeHTML(text)}\n#{CGI.unescape(text)}"
  end

  test "nothing of what belongs to the team comes out, anywhere" do
    answers = everything
    assert_operator @secrets.uniq.size, :>, 45
    answers.each do |what, answer|
      found = @secrets.select { answer.include?(_1) }
      assert_empty found, "#{what} tells #{found.join(", ")}"
      # Whatever I forgot to list, by the mark they all carry (the names, the addresses, the e-mails).
      assert_not_includes answer, MARK, "#{what}: #{answer[/.{0,60}#{MARK}.{0,60}/]}"
      [ "471100", "4711", "812347", "image/jpeg;base64", @guest.token, @other_guest.token, @other_guest.walk_token.to_s ].compact_blank.each { assert_not_includes answer, _1, what }
    end
    assert_includes answers["props"], "Karim", "the host's name, as in the conversation"
    assert_includes answers["props"], "Claire Dumont"
  end

  test "the props hold what draws the page and not one key more" do
    everything
    own = @props.except("currentUser", "locale", "locales", "entitlements", "impersonation", "otherAccounts", "releaseNotes", "sessionReplay", "env", "errors")
    assert_equal %w[buildingsUrl files host me open roadsUrl said walk], own.keys.sort
    assert_nil @props["currentUser"]
    assert_nil @props["entitlements"]
    walk = @props["walk"]
    assert_equal %w[exaggeration features format growth land made_on stops terrain], walk.keys.sort
    assert_equal %w[boundary classes location timezone], walk["land"].keys.sort
    assert_equal Walks::Stop::PUBLIC.sort, walk["stops"].sole.keys.sort
    drawn = walk["features"].map { _1.dig("properties", "id") }
    assert_equal [ @tree.id, @pond.id ], drawn.first(2)
    assert_equal 3, drawn.size, "the shared elements and the retained idea's"
    @hidden.each { |what, record| assert_not_includes drawn, record.id, what }
    grown = walk["growth"].values_at("plants", "patches", "hedges").flatten.map { _1["id"] }
    assert_equal [ @tree.id ], grown
    pond = walk["features"].find { _1.dig("properties", "id") == @pond.id }["properties"]
    assert_equal({ "id" => @pond.id, "layer" => "water", "kind" => "pond", "depth_m" => 1.4, "from_id" => 1, "purpose" => "wildlife" }, pond)
    assert_equal %w[id kind layer], walk["features"].first["properties"].keys.sort, "a value that is not a size nor a word of the library stays"
  end

  # ---- The client's own words, shown again to the browser that wrote them.

  def said(path = "/walk/#{@guest.walk_token}")
    get path, headers: inertia_headers
    response.parsed_body.dig("props", "said")
  end

  def write(guest, body, in_session: self)
    in_session.post "/walk/#{guest.walk_token}/answers", params: { answer: { body:, **@here } }, as: :json
    guest.client_channel.messages.order(:id).last
  end

  # What a walk's cookie holds, signed as the app signs it.
  def signed(value, name: "walk_said")
    jar = ActionDispatch::Request.new(Rails.application.env_config.merge("HTTP_HOST" => "www.example.com")).cookie_jar
    jar.signed[name] = { value: }
    jar[name]
  end

  # As another browser would send it: the very value of the cookie, whatever its path was.
  def said_with(cookie, guest = @guest)
    browser = open_session
    browser.get "/walk/#{guest.walk_token}", headers: inertia_headers.merge("Cookie" => "walk_said=#{Rack::Utils.escape(cookie)}")
    browser.response.parsed_body.dig("props", "said")
  end

  test "a link lent opens none of the words written with it" do
    mine = write(@guest, "Je n'aime pas ce coin")
    assert_equal [ mine.id ], said.pluck("id")
    neighbour = open_session
    neighbour.get "/walk/#{@guest.walk_token}"
    neighbour.assert_response :success
    assert_not_includes CGI.unescapeHTML(neighbour.response.body), "Je n'aime pas ce coin"
    neighbour.get "/walk/#{@guest.walk_token}", headers: inertia_headers
    assert_equal [], neighbour.response.parsed_body.dig("props", "said")
    # The neighbour writes too: each finds their own.
    theirs = write(@guest, "Moi si", in_session: neighbour)
    neighbour.get "/walk/#{@guest.walk_token}", headers: inertia_headers
    assert_equal [ theirs.id ], neighbour.response.parsed_body.dig("props", "said").pluck("id")
    assert_equal [ mine.id ], said.pluck("id")
  end

  test "a cookie forged, borrowed, or that names other messages opens nothing of them" do
    channel = @guest.client_channel
    mine = write(@guest, "Ici")
    others = channel.messages.where.not(id: mine.id).pluck(:id)
    assert_operator others.size, :>=, 2
    key = ->(guest) { Digest::SHA256.hexdigest("walk said #{guest.walk_token}") }
    right = { "walk" => key.(@guest), "guest" => @guest.id, "said" => [ mine.id ] }
    assert_equal [ mine.id ], said_with(signed(right)).pluck("id"), "the test signs as the app does"
    # Unsigned, or signed for something else.
    assert_equal [], said_with(right.to_json)
    assert_equal [], said_with(Base64.strict_encode64(right.to_json) + "--" + "0" * 40)
    assert_equal [], said_with(signed(right, name: "session_id"))
    # Even signed: only this guest's own messages, for this guest and this link.
    assert_equal [ mine.id ], said_with(signed(right.merge("said" => others + [ mine.id ]))).pluck("id")
    assert_equal [], said_with(signed(right.merge("guest" => @other_guest.id)))
    assert_equal [], said_with(signed(right.merge("walk" => key.(@other_guest))))
    assert_equal [], said_with(signed(right), @other_guest)
    assert_equal [], said_with(signed([ mine.id ]))
    assert_equal [], said_with(signed(right.except("walk")))
  end

  test "the reply to them and no other word of the conversation" do
    channel = @guest.client_channel
    mine = write(@guest, "Ici")
    channel.messages.create!(author: @owner, parent: mine, body: "On y met une mare, @#{@colleague.display_name} et @#{@owner.display_name.upcase}")
    channel.messages.create!(client_guest: @other_guest, parent: mine, body: secret("autreclientrepond"))
    channel.messages.create!(author: @owner, parent: mine, body: secret("retiree")).soft_delete!
    channel.messages.create!(author: @owner, body: secret("ailleurs"))
    shown = said
    assert_equal [ %w[at body id on replies] ], shown.map { _1.keys.sort }
    reply = shown.sole["replies"].sole
    assert_equal %w[body by id more on], reply.keys.sort
    assert_equal [ "Karim", "On y met une mare, Anouk et Karim" ], reply.values_at("by", "body")
    whole = readable(response)
    ([ MARK, "Hôte", "@example.org" ] + @secrets).each { assert_not_includes whole, _1 }
  end

  test "taken back, the words go with the link, and a new link does not find them again" do
    write(@guest, "Ici")
    old = cookies["walk_said"]
    assert_predicate old, :present?
    before = @guest.walk_token
    @guest.close_walk!
    get "/walk/#{before}"
    assert_response :gone
    assert_not_includes CGI.unescapeHTML(response.body), "Ici"
    ClientWalkEdition.freeze!(ClientWalk.for(@map)).share!
    @guest.open_walk!
    assert_not_equal before, @guest.walk_token
    assert_equal [], said_with(CGI.unescape(old))
  end

  test "the page is titled after nothing, not indexed, not told to other sites, not measured" do
    before = ENV["PLAUSIBLE_DOMAIN"]
    ENV["PLAUSIBLE_DOMAIN"] = "example.org"
    get "/walk/#{@guest.walk_token}"
    assert_equal "noindex, nofollow", response.headers["X-Robots-Tag"]
    assert_equal "no-referrer", response.headers["Referrer-Policy"]
    assert_match(/no-store/, response.headers["Cache-Control"])
    assert_select "title", "Semisto Terranova"
    assert_no_match(/plausible|stats\.semisto/, response.body)
    get "/walk/#{@guest.walk_token}/terrain/texture"
    assert_equal "noindex, nofollow", response.headers["X-Robots-Tag"]
    assert_equal "max-age=0, private, must-revalidate", response.headers["Cache-Control"]
    # The camera wrote where it stood; the copy says nothing.
    assert_includes ClientWalkTestHelper::PICTURE, "Exif"
    assert_not_includes response.body, "Exif"
  ensure
    ENV["PLAUSIBLE_DOMAIN"] = before
  end
end
