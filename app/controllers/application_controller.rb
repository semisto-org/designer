class ApplicationController < ActionController::Base
  include Authentication
  include Impersonation
  include ServesStoredFiles
  include IdempotentRequests
  include Localized

  # Only allow modern browsers supporting webp images, web push, badges, import maps, CSS nesting, and CSS :has.
  # The phone app (MobileApp) is not a browser: no check for it.
  allow_browser versions: :modern, unless: -> { mobile_app_token }

  # Changes to the importmap will invalidate the etag for HTML responses
  stale_when_importmap_changes if respond_to?(:stale_when_importmap_changes)

  inertia_share do
    {
      currentUser: authenticated? ? Current.user.as_inertia : nil,
      # The interface language (Localized) and the ones the switch offers.
      locale: I18n.locale.to_s,
      locales: I18n.available_locales.map(&:to_s),
      entitlements: authenticated? ? Current.user.entitlements.as_json : nil,
      impersonation: impersonation_props,
      # Other accounts signed in on this browser (« Changer de compte »).
      otherAccounts: authenticated? && !impersonating? ? other_accounts_props : [],
      releaseNotes: authenticated? ? release_notes_props : nil,
      # Sentry Session Replay during the beta (SessionReplayConsent); never while impersonating.
      sessionReplay: authenticated? && !impersonating? ? Current.user.session_replay_state : "off",
      env: {
        googleSignIn: GoogleSignIn.enabled?, appleSignIn: AppleSignIn.enabled?, billing: Billing.enabled?, plantnet: Providers::PlantNet.configured?,
        # The price a locked feature points to (PlanGate): Home, or Pro for a pro account.
        planPrices: { yearly: Billing::Catalog.find("yearly").price_cents, atelier: Billing::Catalog.find("atelier").price_cents },
        # How many first sessions a tester who says yes lets Sentry record.
        replaySessions: SessionReplay.per_user
      }
    }
  end

  private
    # A Plausible event for the next page (lib/analytics.ts reads
    # `flash.track`): events of a request that only redirects are kept.
    def track_event(event, **props)
      data = flash[:inertia].is_a?(Hash) ? flash[:inertia].dup : {}
      data["track"] = Array(data["track"]) + [ { "event" => event, "props" => props.stringify_keys.presence }.compact ]
      flash[:inertia] = data
    end

    def other_accounts_props
      other_sessions.map do |s|
        { sessionId: s.id, name: s.user.display_name, email: s.user.email_address, avatarUrl: s.user.avatar_url }
      end
    end

    # The dot on « Nouveautés » in the main menu, and the latest entry for
    # the note on « Mes cartes ».
    def release_notes_props
      unseen = ReleaseNote.unseen_by(Current.user)
      count = unseen.count
      latest = count.positive? ? unseen.newest_first.first : nil
      { unseen: count, latest: latest && { id: latest.id, title: latest.title } }
    end

    # The phone app authenticates with a bearer token, never a cookie: a
    # forged cross-site request cannot carry it, so no CSRF token is needed.
    def verified_request?
      super || mobile_app_token.present?
    end

    # JSON errors for the map editor's fetch calls.
    def render_errors(record, status: :unprocessable_entity)
      # codes: the machine-readable reasons ({ base: ["number_taken"] }).
      codes = record.errors.details.transform_values { |list| list.map { |d| d[:error] }.select { |e| e.is_a?(Symbol) } }.reject { |_, v| v.empty? }
      render json: { errors: record.errors.to_hash(true), message: record.errors.full_messages.to_sentence, codes: }, status:
    end
end
