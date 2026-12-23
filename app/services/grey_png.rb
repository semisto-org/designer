# A greyscale PNG from raw bytes (one per pixel, row by row): enough to hand
# a small raster to the browser without an image library.
module GreyPng
  SIGNATURE = "\x89PNG\r\n\x1A\n".b.freeze

  module_function

  def encode(bytes, width, height)
    raise ArgumentError, "#{bytes.bytesize} bytes for #{width} × #{height}" unless bytes.bytesize == width * height

    rows = "".b
    height.times { |row| rows << "\0" << bytes.byteslice(row * width, width) }
    SIGNATURE + chunk("IHDR", [ width, height, 8, 0, 0, 0, 0 ].pack("NNC5")) +
      chunk("IDAT", Zlib::Deflate.deflate(rows)) + chunk("IEND", "".b)
  end

  def chunk(type, data) = [ data.bytesize ].pack("N") + type.b + data + [ Zlib.crc32(type + data) ].pack("N")
end
