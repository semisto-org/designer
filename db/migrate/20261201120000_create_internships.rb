# « Stagiaires » of a team (Team plan): the public page where people say they
# would like to join the team as interns (/internships/:slug), its
# opportunities, the pool of candidacies the team reads on its board, the
# projects an intern was welcomed on, and the invitations sent to former
# students. A candidacy may wait for its account (user_id null, e-mail
# only): imported from Semisto's internal app, it becomes the person's own
# when they sign in with that address.
class CreateInternships < ActiveRecord::Migration[8.1]
  def change
    add_column :organizations, :internships_open, :boolean, null: false, default: false
    add_column :organizations, :internships_intro, :text

    create_table :internship_opportunities do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :map, foreign_key: { on_delete: :nullify }
      t.string :title, null: false
      t.string :period
      t.text :description
      t.boolean :active, null: false, default: true
      t.integer :position, null: false, default: 0
      t.timestamps
    end

    create_table :internship_candidacies do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, foreign_key: { on_delete: :cascade }
      t.citext :email, null: false
      t.string :name
      t.string :city, null: false
      t.float :latitude
      t.float :longitude
      t.text :availability
      t.text :presentation
      t.bigint :opportunity_ids, array: true, null: false, default: []
      t.string :status, null: false, default: "interested"
      t.datetime :status_changed_at
      t.string :source, null: false, default: "web"
      t.text :team_note
      t.timestamps
    end
    add_index :internship_candidacies, [ :organization_id, :email ], unique: true

    create_table :internship_placements do |t|
      t.references :internship_candidacy, null: false, foreign_key: { on_delete: :cascade }
      t.references :map, null: false, foreign_key: { on_delete: :cascade }
      t.references :placed_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :previous_role
      t.timestamps
    end
    add_index :internship_placements, [ :internship_candidacy_id, :map_id ], unique: true

    create_table :internship_invitations do |t|
      t.references :organization, null: false, foreign_key: { on_delete: :cascade }
      t.references :invited_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.citext :email, null: false
      t.datetime :last_sent_at
      t.timestamps
    end
    add_index :internship_invitations, [ :organization_id, :email ], unique: true
  end
end
