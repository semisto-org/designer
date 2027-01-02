# The plant page thanks the people who helped a species into the catalogue,
# by first name and picture (PlantContributors). True unless the person
# prefers to stay discreet (« Mon compte »).
class AddCreditedInCatalogueToUsers < ActiveRecord::Migration[8.1]
  def change
    add_column :users, :credited_in_catalogue, :boolean, default: true, null: false
  end
end
