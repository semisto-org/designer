# « Gel annoncé » for someone who asked to hear about frost on a map
# (FrostAlert) and has no phone with the app: the same words by e-mail.
class FrostAlertMailer < ApplicationMailer
  def coming(alert, day:, temp:, details:)
    @alert = alert
    @map = alert.map
    @day = day
    @temp = temp
    @details = details
    @url = map_url(@map)
    show_place(@map)
    mail to: alert.user.email_address, subject: t(".subject", map: @map.name, day:)
  end
end
