require "open3"

module Flood
  # Runs the programs that move the water (native/flood, in C: a storm is a
  # hundred thousand steps over two million cells). The Docker image has them
  # compiled; elsewhere they are compiled the first time they are needed.
  class Engine
    class Missing < StandardError; end
    class Error < StandardError; end

    SOURCES = Rails.root.join("native/flood")
    BINARIES = SOURCES.join("bin")
    # Left to the site while a storm runs.
    THREADS = ENV.fetch("FLOOD_THREADS", 2).to_i

    def initialize(directory)
      @directory = directory
    end

    # Runs one program in the directory; yields each line it prints, read as JSON.
    def run(name)
      compile
      errors = +""
      status = Open3.popen3("nice", "-n", "10", BINARIES.join(binary(name)).to_s, chdir: @directory) do |input, output, error, process|
        input.close
        reader = Thread.new { errors << error.read }
        output.each_line { |line| yield JSON.parse(line) if block_given? }
        reader.join
        process.value
      ensure
        # A build that is stopped does not leave its storm running.
        Process.kill("TERM", process.pid) if process.alive?
      end
      raise Error, "#{name}: #{errors.first(300).presence || status}" unless status.success?
    end

    private
      # The storm is twice as fast on a processor that adds eight numbers at once.
      def binary(name) = name == "storm" && wide_processor? ? "storm-avx2" : name

      def wide_processor?
        return @wide if defined?(@wide)

        flags = File.exist?("/proc/cpuinfo") ? File.foreach("/proc/cpuinfo").find { |line| line.start_with?("flags") }.to_s.split : []
        @wide = %w[avx2 fma bmi2].all? { |flag| flags.include?(flag) } && BINARIES.join("storm-avx2").exist?
      end

      # One at a time: two builds may need the programs at the same moment.
      def compile
        return if compiled?

        SOURCES.join("build.sh").open do |lock|
          lock.flock(File::LOCK_EX)
          next if compiled?

          output, status = Open3.capture2e(SOURCES.join("build.sh").to_s)
          raise Missing, "native/flood: #{output.first(300)}" unless status.success?
        end
      rescue Errno::ENOENT, Errno::EACCES => e
        raise Missing, e.message
      end

      # build.sh puts the storm in place last, once the others are there.
      def compiled?
        built = BINARIES.join("storm")
        built.exist? && (Rails.env.production? || built.mtime >= SOURCES.glob("*.{c,h}").map(&:mtime).max)
      end
  end
end
