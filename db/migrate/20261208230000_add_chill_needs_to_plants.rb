# K02 (Eric, December 2026): how much winter cold a fruit tree needs to
# flower well (chill hours between 0 and 7.2 °C) and how much summer warmth
# it needs to ripen (growing degree days, base 10 °C), per species and per
# variety, each with its provenance. Empty until someone fills them in.
class AddChillNeedsToPlants < ActiveRecord::Migration[8.1]
  def change
    %i[plant_species plant_varieties].each do |table|
      add_column table, :chill_hours, :integer
      add_column table, :growing_degree_days, :integer
    end
  end
end
