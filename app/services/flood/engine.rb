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

      def compile
        sources = SOURCES.glob("*.{c,h}")
        built = BINARIES.join("storm")
        return if built.exist? && (Rails.env.production? || built.mtime >= sources.map(&:mtime).max)

        output, status = Open3.capture2e(SOURCES.join("build.sh").to_s)
        raise Missing, "native/flood: #{output.first(300)}" unless status.success?
      rescue Errno::ENOENT, Errno::EACCES => e
        raise Missing, e.message
      end
  end
end
