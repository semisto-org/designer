# « Avec le client »: beside the team's discussion of a map, a second one
# with the people the project is for. They need no account: each reads and
# answers from a private page (/conversation/:token) or by e-mail. Kept in
# tables of its own, so that no query on the team's discussion can ever show
# a client what the team says.
class CreateClientChannels < ActiveRecord::Migration[8.1]
  def change
    create_table :client_channels do |t|
      t.references :map, null: false, foreign_key: { on_delete: :cascade }, index: { unique: true }
      t.datetime :chat_digest_at
      t.timestamps
    end

    create_table :client_guests do |t|
      t.references :client_channel, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :invited_by, foreign_key: { to_table: :users, on_delete: :nullify }
      t.string :name, null: false
      t.string :email, null: false
      t.string :locale, null: false, default: "fr"
      # The private page, and the address their e-mail answers go to. Two
      # secrets: an e-mail address travels further than a link.
      t.string :token, null: false, index: { unique: true }
      t.string :reply_key, null: false, index: { unique: true }
      t.boolean :emails, null: false, default: true
      t.datetime :last_read_at
      t.datetime :emailed_until
      t.datetime :revoked_at
      t.timestamps
      t.index %i[client_channel_id email], unique: true
    end

    create_table :client_messages do |t|
      t.references :client_channel, null: false, foreign_key: { on_delete: :cascade }, index: false
      # Someone of the team, or a guest: always one of the two.
      t.references :author, foreign_key: { to_table: :users }
      t.references :client_guest, foreign_key: true
      t.text :body, null: false, default: ""
      t.bigint :mentioned_user_ids, array: true, null: false, default: []
      t.bigint :applauded_by_ids, array: true, null: false, default: []
      t.geometry :location, limit: { srid: 4326, type: "st_point" }
      t.references :map_photo, foreign_key: { on_delete: :nullify }
      t.references :map_document, foreign_key: { on_delete: :nullify }
      # An answer sent by e-mail: its Message-ID, so one delivered twice counts once.
      t.string :email_message_id
      t.datetime :edited_at
      t.datetime :deleted_at
      t.timestamps
      t.index %i[client_channel_id created_at]
      t.index %i[client_channel_id email_message_id], unique: true, where: "email_message_id IS NOT NULL", name: "index_client_messages_on_email"
      t.check_constraint "num_nonnulls(author_id, client_guest_id) = 1", name: "client_messages_one_author"
    end
  end
end
