# « Ce samedi »: from the plan to the ground. What to do first this season
# (Board), a work staked out from two things that already stand on the land
# (Staking), what the relief cannot be sure of (Doubts), and the tasks that
# go to the phone (Take). It reads the implementation plan and the map's own
# tasks: nothing here has a table of its own.
module FieldDay
  # A key said to the person that the land, not a number, decides.
  class Error < StandardError; end

  # The coming Saturday, today when it is one: the day most gardens are worked.
  def self.saturday(today = Date.current) = today + ((6 - today.wday) % 7)
end
