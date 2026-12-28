# An offer can put two or three formulas before the client (« Design »,
# « Design plus », « Co-design »…), each with its own pricing: the first
# formula is the offer's own inputs, the others live in `formulas`, with
# the name of each and which one the team recommends. Empty: one formula,
# as before. A version freezes them all.
class AddFormulasToOffers < ActiveRecord::Migration[8.1]
  def change
    add_column :offers, :formulas, :jsonb, default: [], null: false
    add_column :offer_versions, :formulas, :jsonb, default: [], null: false
  end
end
