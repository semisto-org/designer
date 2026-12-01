# Someone said they would like to join a team as an intern: every member of
# the team is told by e-mail (decided with Michael, 2026-12-01: the whole
# team sees the pool and hears of it, so anyone can seize the moment when a
# project starts). The board also counts the new people until they are
# contacted.
module Internships
  module Announce
    module_function

    def call(candidacy)
      candidacy.organization.users.order(:id).each { InternshipMailer.received(candidacy, _1).deliver_later }
    end
  end
end
