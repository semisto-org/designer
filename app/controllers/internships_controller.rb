# A team's public internship page (« Stagiaires », /internships/:slug, Team
# plan): what the team offers, and the form where someone who is not a
# member says they would like to join as an intern: their town, when they
# can come on site, a few words, the opportunities that speak to them.
# Reading needs no account; marking one's interest does (« join » sends a
# signed-out visitor through the sign-in and back here). The person changes
# or withdraws their candidacy from the same page; withdrawing deletes it.
class InternshipsController < ApplicationController
  allow_unauthenticated_access only: %i[show geocode]
  before_action :set_team
  rate_limit to: 30, within: 1.minute, only: :geocode,
    with: -> { render json: { message: t("internships.public.errors.rate_limited") }, status: :too_many_requests }
  rate_limit to: 10, within: 10.minutes, only: %i[create update],
    with: -> { redirect_to internship_page_path(@team.slug), alert: t("internships.public.errors.rate_limited"), status: :see_other }

  def show
    user = Current.user
    candidacy = user && @team.internship_candidacies.find_by(user:)
    from = candidacy&.lng_lat
    render inertia: "internships/show", props: {
      team: { name: @team.name, slug: @team.slug, logoUrl: @team.logo_url },
      live: @team.internships_live?,
      intro: @team.internships_intro,
      opportunities: @team.internship_opportunities.active.ordered.includes(map: :region).map { _1.as_public_json(from:) },
      signedIn: user.present?,
      member: user.present? && @team.member?(user),
      candidacy: candidacy && candidacy_json(candidacy),
      prefill: user && !candidacy ? { name: user.display_name } : nil,
      limits: { city: InternshipCandidacy::CITY_MAX_LENGTH, text: InternshipCandidacy::TEXT_MAX_LENGTH }
    }
  end

  # The sign-in door: a visitor who clicked « Je me connecte » comes back here
  # once signed in, then on the page with the form open.
  def join
    redirect_to internship_page_path(@team.slug, anchor: "form"), status: :see_other
  end

  def create
    return refuse unless @team.internships_live?
    return refuse(t("internships.public.errors.member")) if @team.member?(Current.user)
    candidacy = @team.internship_candidacies.find_or_initialize_by(email: Current.user.email_address.downcase)
    return refuse(t("internships.public.errors.other_account")) if candidacy.persisted? && candidacy.user_id && candidacy.user_id != Current.user.id
    created = candidacy.new_record? || candidacy.user_id.nil?
    candidacy.assign_attributes(candidacy_params.merge(user: Current.user, source: candidacy.source || "web"))
    if candidacy.save
      Internships::Announce.call(candidacy) if created
      redirect_to internship_page_path(@team.slug), notice: t("internships.public.flash.created", team: @team.name), status: :see_other
    else
      redirect_to internship_page_path(@team.slug, anchor: "form"), inertia: { errors: errors_for(candidacy) }, status: :see_other
    end
  end

  def update
    candidacy = @team.internship_candidacies.find_by(user: Current.user)
    return head(:not_found) unless candidacy
    if candidacy.update(candidacy_params)
      redirect_to internship_page_path(@team.slug), notice: t("internships.public.flash.updated"), status: :see_other
    else
      redirect_to internship_page_path(@team.slug, anchor: "form"), inertia: { errors: errors_for(candidacy) }, status: :see_other
    end
  end

  def destroy
    @team.internship_candidacies.where(user: Current.user).destroy_all
    redirect_to internship_page_path(@team.slug), notice: t("internships.public.flash.withdrawn", team: @team.name), status: :see_other
  end

  # The town typed in the form, found on the map (latitude and longitude for
  # the distances to the team's places).
  def geocode
    geocoder = Providers::Geocoder.build
    return render(json: { available: false, results: [] }) unless geocoder.available?
    results = geocoder.search(params[:q].to_s.first(120), region: Region.default).first(5)
    render json: { available: true, results: results.map(&:as_json) }
  rescue Providers::Geocoder::Unavailable => error
    Rails.logger.info("[geocode] #{error.message}")
    render json: { available: true, results: [] }, status: :service_unavailable
  end

  private
    def set_team
      @team = Organization.find_by(slug: params[:slug].to_s)
      return render_not_found unless @team
      response.set_header("X-Robots-Tag", "noindex, nofollow") unless @team.internships_live?
    end

    def render_not_found = head(:not_found)

    def candidacy_params
      raw = params.fetch(:candidacy, {}).permit(:name, :city, :latitude, :longitude, :availability, :presentation, opportunity_ids: [])
      raw[:opportunity_ids] = Array(raw[:opportunity_ids]).compact_blank
      raw
    end

    def candidacy_json(candidacy)
      {
        name: candidacy.name, city: candidacy.city, latitude: candidacy.latitude, longitude: candidacy.longitude,
        availability: candidacy.availability, presentation: candidacy.presentation, opportunityIds: candidacy.opportunity_ids,
        status: candidacy.status, createdAt: candidacy.created_at.iso8601
      }
    end

    def errors_for(record) = record.errors.to_hash(true).transform_values(&:first)

    def refuse(message = t("internships.public.errors.closed"))
      redirect_to internship_page_path(@team.slug), alert: message, status: :see_other
    end
end
