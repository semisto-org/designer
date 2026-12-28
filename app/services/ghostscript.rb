require "open3"

# Runs Ghostscript (`gs`), the server's only PDF engine: PdfCompressor
# shrinks PDFs with it, PdfThumbnail draws their first page. Installed in the
# Docker image and in CI; without it, both callers fall back gracefully.
#
# Each run is capped in memory (MAX_MEMORY, `GHOSTSCRIPT_MAX_MEMORY_MB`): on
# a huge PDF, gs fails alone instead of filling the container, whose kernel
# would then kill whatever process it picks (an import, a queue worker).
module Ghostscript
  MAX_MEMORY = ENV.fetch("GHOSTSCRIPT_MAX_MEMORY_MB", "1024").to_i.megabytes

  def self.available? = binary.present?

  def self.binary
    return @binary if defined?(@binary)
    @binary = ENV.fetch("PATH", "").split(File::PATH_SEPARATOR).map { |dir| File.join(dir, "gs") }.find { |path| File.executable?(path) }
  end

  # Runs gs with these arguments (after the safe defaults). True when it
  # succeeds in time; logs and returns false otherwise.
  def self.run(*arguments, timeout:, tag:)
    return false unless available?
    command = [ binary, "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", *arguments ]
    Open3.popen2e(*command, **memory_limit) do |stdin, out, wait|
      stdin.close
      reader = Thread.new { out.read }
      unless wait.join(timeout.to_i)
        Process.kill("KILL", wait.pid) rescue nil
        wait.join
        Rails.logger.warn("[#{tag}] timed out after #{timeout.inspect}")
        return false
      end
      log = reader.value
      Rails.logger.warn("[#{tag}] gs failed: #{log.to_s.last(500)}") unless wait.value.success?
      wait.value.success?
    end
  rescue SystemCallError => error
    Rails.logger.warn("[#{tag}] #{error.message}")
    false
  end

  # The address-space limit of the gs process (Linux; elsewhere, none).
  def self.memory_limit
    return {} unless MAX_MEMORY.positive? && defined?(Process::RLIMIT_AS) && RUBY_PLATFORM.include?("linux")
    { rlimit_as: MAX_MEMORY }
  end
end
