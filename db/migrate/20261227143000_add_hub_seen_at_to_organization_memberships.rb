# When My Semisto last read the team's discussions for this member: they follow
# those discussions, and hear of them, over there (HubLink).
class AddHubSeenAtToOrganizationMemberships < ActiveRecord::Migration[8.1]
  def change
    add_column :organization_memberships, :hub_seen_at, :datetime
  end
end
