require "test_helper"
require_relative "../test_helpers/client_walk_test_helper"

class ClientWalkTest < ActiveSupport::TestCase
  include ClientWalkTestHelper

  setup { @walk = ClientWalk.for(maps(:ahinvaux)) }

  def ids = @walk.reload.stops.map { _1["id"] }

  test "one walk per map, whoever asks first" do
    assert_equal @walk, ClientWalk.for(maps(:ahinvaux))
    assert_empty @walk.stops
  end

  test "a stop is kept once, at its place, and comes back where it was" do
    %w[halte1 halte2 halte3].each { @walk.keep!(stop(_1)) }
    @walk.keep!(stop("halte2"))
    assert_equal %w[halte1 halte2 halte3], ids
    before = @walk.stops

    taken, at = @walk.remove!("halte2")
    assert_equal [ "halte2", 1 ], [ taken["id"], at ]
    @walk.keep!(taken, at:)
    assert_equal before, @walk.reload.stops
  end

  test "two people on the same stop lose nothing: only what is named changes" do
    @walk.keep!(stop)
    @walk.edit!("halte1", "name" => "Le coin humide")
    ClientWalk.find(@walk.id).edit!("halte1", "sentence" => "Ici, on garde l'eau.")
    assert_equal [ "Le coin humide", "Ici, on garde l'eau.", 5 ], @walk.reload.stops.first.values_at("name", "sentence", "year")
    @walk.move!("halte1", 7)
    assert_raises(ClientWalk::Gone) { @walk.edit!("halte9", "name" => "x") }
    assert_raises(ClientWalk::Gone) { @walk.move!("halte9", 0) }
    assert_raises(ClientWalk::Gone) { @walk.remove!("halte9") }
  end

  test "stops change places" do
    %w[halte1 halte2 halte3].each { @walk.keep!(stop(_1)) }
    @walk.move!("halte3", 0)
    assert_equal %w[halte3 halte1 halte2], ids
    @walk.move!("halte3", 2)
    assert_equal %w[halte1 halte2 halte3], ids
  end

  test "a walk stays short" do
    ClientWalk::MAX_STOPS.times { @walk.keep!(stop("halte#{_1}x")) }
    assert_raises(ClientWalk::Refused) { @walk.keep!(stop("halteenplus")) }
    assert_equal ClientWalk::MAX_STOPS, ids.size
  end

  test "what a stop holds is bounded, and nothing else is kept" do
    @walk.keep!(stop("halte1", name: "x" * 200, sentence: "a\nb\u0000c" + "y" * 900, year: 900, season: "monsoon", secret: "zz", sun: { "date" => "winter", "minutes" => 9_000, "x" => 1 },
                               picture: "data:image/svg+xml;base64,AAAA"))
    kept = @walk.stops.first
    assert_equal [ 80, 400, 30, "summer" ], [ kept["name"].size, kept["sentence"].size, kept["year"], kept["season"] ]
    assert_equal({ "date" => "winter", "minutes" => 1435 }, kept["sun"])
    assert_nil kept["picture"]
    assert_not kept.key?("secret")
    assert kept["sentence"].start_with?("a b c")
  end

  test "the land as it is has no before nor after" do
    @walk.keep!(stop("halte1", today: true, compare: true))
    assert_equal [ true, false ], @walk.stops.first.values_at("today", "compare")
  end

  test "an unreadable stop is refused, never half kept" do
    [ stop("x"), stop("Halte 1"), stop(view: {}), stop(view: nil), stop(year: "demain"),
      stop(view: { "center" => [ "a", 1 ], "zoom" => 1, "bearing" => 0, "pitch" => 0 }), stop(view: { "center" => [ Float::NAN, 1 ], "zoom" => 1, "bearing" => 0, "pitch" => 0 }) ].each do |asked|
      assert_raises(ClientWalk::Refused) { @walk.keep!(asked) }
    end
    assert_empty ids
  end
end
