require "open3"

module Maquette
  # GDAL's commands, for what Vips does not do (projections) or may not here
  # (raw files).
  module Gdal
    class Error < StandardError; end

    module_function

    def run(*command)
      output, status = Open3.capture2e(*command.map(&:to_s))
      raise Error, "#{command.first}: #{output.first(300)}" unless status.success?
    end

    # Describes a HeightGrid's raw file, so that the commands can read it. The
    # description goes in the same directory: GDAL reads no raw file elsewhere.
    def describe(grid, path)
      frame = grid.frame
      File.write(path, <<~XML)
        <VRTDataset rasterXSize="#{frame.cols}" rasterYSize="#{frame.rows}">
          <SRS>EPSG:#{frame.srid}</SRS>
          <GeoTransform>#{frame.west}, 1, 0, #{frame.north}, 0, -1</GeoTransform>
          <VRTRasterBand dataType="UInt16" band="1" subClass="VRTRawRasterBand">
            <NoDataValue>0</NoDataValue>
            <SourceFilename relativeToVRT="1">#{File.basename(grid.path)}</SourceFilename>
            <ImageOffset>0</ImageOffset><PixelOffset>2</PixelOffset><LineOffset>#{frame.cols * 2}</LineOffset><ByteOrder>LSB</ByteOrder>
          </VRTRasterBand>
        </VRTDataset>
      XML
      path
    end
  end
end
