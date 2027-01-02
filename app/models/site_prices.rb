# The figures the public site quotes, straight from the catalogue: prices,
# active maps, storage and images of each plan (`yearly`, `atelier_yearly`,
# `bureau_maps`…), so a price changes in one place (Billing::Catalog).
module SitePrices
  PLANS = %w[free yearly atelier bureau].freeze
  BELGIAN_VAT = 0.21

  # The address the public site shows for Terranova (Michael, 2 January 2027). Invoices, legal
  # texts and the application keep Billing.contact_email.
  CONTACT_EMAIL = "it@semisto.org"

  module_function

  def vars
    vars = %w[yearly atelier bureau drone].to_h { |key| [ key.to_sym, euros(Billing::Catalog.fetch(key).price_cents) ] }
    %w[atelier bureau].each do |key|
      plan = Billing::Catalog.fetch(key)
      vars[:"#{key}_net"] = euros((plan.price_cents / (1 + BELGIAN_VAT)).round)
      vars[:"#{key}_yearly"] = euros(plan.yearly_price_cents)
      vars[:"#{key}_yearly_net"] = euros((plan.yearly_price_cents / (1 + BELGIAN_VAT)).round)
      vars[:"#{key}_launch"] = euros(Billing::Catalog.launch_offer? ? plan.launch_price_cents : plan.yearly_price_cents)
    end
    PLANS.each do |key|
      limits = Entitlements::PLANS.fetch(key)
      vars[:"#{key}_maps"] = limits[:max_maps]
      vars[:"#{key}_storage"] = limits[:storage_gb]
      vars[:"#{key}_images"] = limits[:renderings_per_month]
    end
    vars[:yearly_net] = euros((Billing::Catalog.fetch("yearly").price_cents / (1 + BELGIAN_VAT)).round)
    vars.merge(member: euros(Billing::Catalog.member_price_cents), email: CONTACT_EMAIL)
  end

  # "79 €", "55,30 €", like formatPrice in lib/money.ts.
  def euros(cents)
    precision = (cents % 100).zero? ? 0 : 2
    ActiveSupport::NumberHelper.number_to_currency(cents / 100.0, unit: "€", format: "%n %u", separator: ",", delimiter: " ", precision:)
  end
end
