require "test_helper"

class GreyPngTest < ActiveSupport::TestCase
  test "writes a picture whose rows can be read back" do
    png = GreyPng.encode([ 1, 2, 3, 4, 5, 6 ].pack("C*"), 3, 2)
    assert png.start_with?("\x89PNG".b)
    assert_equal [ 3, 2, 8, 0 ], png.byteslice(16, 10).unpack("NNCC")
    size = png.byteslice(33, 4).unpack1("N")
    assert_equal [ 0, 1, 2, 3, 0, 4, 5, 6 ], Zlib::Inflate.inflate(png.byteslice(41, size)).bytes
  end

  test "refuses bytes that do not fill the picture" do
    assert_raises(ArgumentError) { GreyPng.encode("abc", 2, 2) }
  end
end
