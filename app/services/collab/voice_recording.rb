module Collab
  # The sound of a spoken message, read from what a browser or the phone app
  # recorded: Chrome makes WebM, Safari and the phones MP4. Everyone gets the
  # same light AAC file (about 360 kB a minute), without the original's tags
  # (place, device), with its length and the outline drawn under it.
  #
  #   VoiceRecording.read(upload.path) # => a recording, or nil when no sound can be read
  class VoiceRecording < Data.define(:data, :seconds, :peaks)
    MAX_SECONDS = 300
    # Far above five minutes of any recorder's sound.
    MAX_BYTES = 25.megabytes
    # Bars of the outline, 0 to 100 each.
    BARS = 48
    TIMEOUT = 60
    # Sound files only: a playlist could make ffmpeg open other files.
    FORMATS = "matroska,webm,mov,mp4,m4a,3gp,ogg,wav,aac,mp3".freeze
    SAMPLE_RATE = 8_000
    # Quieter than this, the outline stays low: a silence is not a shout.
    FLOOR = 4_000

    def self.read(path)
      return if File.size(path) > MAX_BYTES
      Tempfile.create([ "voice", ".m4a" ], binmode: true) do |output|
        samples = convert(path, output.path) or next
        next if samples.size < SAMPLE_RATE / 2
        new(data: File.binread(output.path), seconds: [ (samples.size.to_f / SAMPLE_RATE).round, 1 ].max, peaks: outline(samples))
      end
    end

    # Writes the AAC file, and gives back the sound itself, roughly sampled.
    def self.convert(input, output)
      raw = IO.popen([ "timeout", TIMEOUT.to_s, "ffmpeg", "-nostdin", "-v", "error", "-y", "-format_whitelist", FORMATS, "-i", input.to_s,
        "-map", "0:a:0", "-map_metadata", "-1", "-t", MAX_SECONDS.to_s, "-ac", "1", "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", "-f", "mp4", output.to_s,
        "-map", "0:a:0", "-t", MAX_SECONDS.to_s, "-ac", "1", "-ar", SAMPLE_RATE.to_s, "-f", "s16le", "pipe:1" ], "rb", err: File::NULL, &:read)
      raw.unpack("s<*") if $?.success?
    rescue Errno::ENOENT
      nil
    end

    def self.outline(samples)
      peaks = samples.each_slice((samples.size / BARS.to_f).ceil).map { |slice| slice.minmax.map(&:abs).max }
      loudest = [ peaks.max, FLOOR ].max
      peaks.map { |peak| (peak * 100.0 / loudest).round }
    end
    private_class_method :convert, :outline
  end
end
