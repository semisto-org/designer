# « À facturer à la fin »: what a season step brings in when it ends, before
# VAT, and the client invoice that settled it.
class AddInvoicingToSeasonSteps < ActiveRecord::Migration[8.1]
  def change
    add_column :tasks, :invoice_cents, :integer
    add_reference :tasks, :project_invoice, foreign_key: { on_delete: :nullify }
  end
end
