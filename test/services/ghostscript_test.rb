require "test_helper"

class GhostscriptTest < ActiveSupport::TestCase
  # Minitest 6 has no stubs: swap a singleton method for the block.
  def swap(object, name, impl)
    original = object.method(name)
    object.define_singleton_method(name, &impl)
    yield
  ensure
    object.define_singleton_method(name, original)
  end
  test "each run is capped in memory on Linux, so a huge PDF fails alone" do
    skip "address-space limits are Linux only" unless RUBY_PLATFORM.include?("linux")
    assert_equal({ rlimit_as: Ghostscript::MAX_MEMORY }, Ghostscript.memory_limit)
    assert_operator Ghostscript::MAX_MEMORY, :>=, 512.megabytes
  end

  test "a run that exceeds its memory returns false instead of raising" do
    skip "Ghostscript is not installed" unless Ghostscript.available?
    skip "address-space limits are Linux only" unless RUBY_PLATFORM.include?("linux")
    swap(Ghostscript, :memory_limit, -> { { rlimit_as: 8.megabytes } }) do
      assert_not Ghostscript.run("-sDEVICE=nullpage", "-c", "quit", timeout: 10.seconds, tag: "test")
    end
  end
end
