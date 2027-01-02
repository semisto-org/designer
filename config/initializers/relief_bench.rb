# The 3D bench without the outside world (lib/tasks/relief_bench/world.rb):
# in development, and only when asked with RELIEF_BENCH=1. Any other
# environment does not even load the file.
if Rails.env.development? && ENV["RELIEF_BENCH"].present?
  Rails.application.config.to_prepare do
    require Rails.root.join("lib/tasks/relief_bench/land").to_s
    require Rails.root.join("lib/tasks/relief_bench/world").to_s
    ReliefBench::World.install
  end
end
