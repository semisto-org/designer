module Teams
  # What a team's page shows. Every member sees who is in the team and the
  # team's maps and when each member was last active on Terranova; only
  # admins see e-mail addresses and pending invitations.
  class TeamPayload
    def initialize(team, user)
      @team = team
      @user = user
      @membership = team.membership_for(user)
    end

    def as_json(*)
      data = {
        team: { id: @team.id, name: @team.name, role: @membership.role, createdAt: @team.created_at.iso8601, logoUrl: @team.logo_url },
        # « Collègue IA »: shown once Semisto granted the module to the team.
        colleague: (@team.agents_module? ? { name: @team.team_agent&.name, avatarUrl: @team.team_agent&.avatar_url, ready: @team.colleague.present? } : nil),
        members: members,
        maps: maps,
        billing: billing,
        workTypes: work_types,
        maxNameLength: Organization::NAME_MAX_LENGTH
      }
      data[:invitations] = invitations if admin?
      data
    end

    private
      def admin? = @membership.admin?

      def memberships
        @memberships ||= @team.memberships.includes(:user).to_a
      end

      def members
        admins = memberships.count(&:admin?)
        owned = team_maps.group_by(&:owner_id).transform_values(&:size)
        memberships
          .sort_by { |m| [ m.admin? ? 0 : 1, m.user.display_name.downcase, m.id ] }
          .map do |m|
            {
              id: m.id, userId: m.user_id, name: m.user.display_name, avatarUrl: m.user.avatar_url,
              email: (m.user.email_address if admin?), lastActiveAt: m.user.last_active_at&.iso8601,
              role: m.role, you: m.user_id == @user.id,
              mapsCount: owned.fetch(m.user_id, 0), lastAdmin: m.admin? && admins == 1
            }
          end
      end

      def team_maps
        @team_maps ||= @team.maps.active.includes(:owner, :region).order(updated_at: :desc).to_a
      end

      def maps
        team_maps.map do |map|
          {
            id: map.id, name: map.name, address: map.address, regionName: map.region.name,
            ownerName: map.owner.display_name, ownedByYou: map.owner_id == @user.id,
            ownerInTeam: memberships.any? { |m| m.user_id == map.owner_id },
            areaM2: map.area_m2, stage: (map.stage unless hides_steps?(map)), updatedAt: map.updated_at.iso8601
          }
        end
      end

      # A Pro or Team map shows no design step (Map#hides_design_steps?). The
      # team's maps share a few payers: the plan is asked once per owner.
      def hides_steps?(map)
        (@hides_steps ||= {}).fetch(map.owner_id) { @hides_steps[map.owner_id] = map.hides_design_steps? }
      end

      # « Forfait de l'équipe »: whose plan pays for the team's maps, if anyone's.
      def billing
        payer = @team.billing_user
        return { payer: nil, billingEnabled: Billing.enabled? } unless payer

        plan = payer.current_plan_key
        {
          billingEnabled: Billing.enabled?,
          payer: { name: payer.display_name, you: payer.id == @user.id },
          planName: I18n.t("account.plan_names.#{plan}"),
          maxMaps: Entitlements::PLANS.fetch(plan)[:max_maps],
          mapsCount: team_maps.size
        }
      end

      # « Types de travail »: the shared eight, then the team's own (archived
      # ones only for admins, who may offer them again).
      def work_types
        {
          base: TimeEntry::WORK_TYPES.map { { key: _1, label: I18n.t("time_entries.work_types.#{_1}") } },
          team: @team.work_types.ordered.reject { _1.archived? && !admin? }.map(&:as_json)
        }
      end

      def invitations
        @team.invitations.pending.order(:created_at).map do |i|
          { id: i.id, email: i.email_address, role: i.role, expiresAt: i.expires_at&.iso8601, sentAt: i.last_sent_at&.iso8601 }
        end
      end
  end
end
