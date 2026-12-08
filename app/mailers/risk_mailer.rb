# New risks on a map (Risks::Watch), for its designer when no phone with the
# app is linked: each risk with where, why and what to do, and the link
# that opens the « Risques extrêmes » panel.
class RiskMailer < ApplicationMailer
  def new_risks(user, map, items)
    @map = map
    @items = items.map { _1.to_h.symbolize_keys }
    @url = "#{map_url(map)}?panel=risks"
    show_place(map)
    mail to: user.email_address, subject: t(".subject", count: @items.size, map: map.name)
  end
end
