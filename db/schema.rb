# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_31_090000) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "citext"
  enable_extension "pg_catalog.plpgsql"
  enable_extension "pgcrypto"
  enable_extension "postgis"
  enable_extension "unaccent"

  create_table "active_storage_attachments", force: :cascade do |t|
    t.string "name", null: false
    t.string "record_type", null: false
    t.bigint "record_id", null: false
    t.bigint "blob_id", null: false
    t.datetime "created_at", null: false
    t.index ["blob_id"], name: "index_active_storage_attachments_on_blob_id"
    t.index ["record_type", "record_id", "name", "blob_id"], name: "index_active_storage_attachments_uniqueness", unique: true
  end

  create_table "active_storage_blobs", force: :cascade do |t|
    t.string "key", null: false
    t.string "filename", null: false
    t.string "content_type"
    t.text "metadata"
    t.string "service_name", null: false
    t.bigint "byte_size", null: false
    t.string "checksum"
    t.datetime "created_at", null: false
    t.index ["key"], name: "index_active_storage_blobs_on_key", unique: true
  end

  create_table "active_storage_variant_records", force: :cascade do |t|
    t.bigint "blob_id", null: false
    t.string "variation_digest", null: false
    t.index ["blob_id", "variation_digest"], name: "index_active_storage_variant_records_uniqueness", unique: true
  end

  create_table "admin_events", force: :cascade do |t|
    t.bigint "admin_id"
    t.bigint "target_user_id"
    t.string "action", null: false
    t.jsonb "details", default: {}, null: false
    t.string "ip_address"
    t.string "user_agent"
    t.datetime "created_at", null: false
    t.index ["admin_id"], name: "index_admin_events_on_admin_id"
    t.index ["created_at"], name: "index_admin_events_on_created_at"
    t.index ["target_user_id"], name: "index_admin_events_on_target_user_id"
  end

  create_table "aerial_views", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.date "captured_on", null: false
    t.string "kind", null: false
    t.string "url", limit: 2048
    t.string "attribution"
    t.integer "min_zoom"
    t.integer "max_zoom"
    t.bigint "plan_purchase_id"
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "status", default: "ready", null: false
    t.string "failure"
    t.string "source_filename"
    t.bigint "source_byte_size"
    t.jsonb "bounds"
    t.bigint "source_upload_id"
    t.bigint "drone_mission_id"
    t.string "product", default: "orthophoto", null: false
    t.jsonb "alignments", default: [], null: false
    t.index ["created_by_id"], name: "index_aerial_views_on_created_by_id"
    t.index ["drone_mission_id"], name: "index_aerial_views_on_drone_mission_id"
    t.index ["map_id", "captured_on"], name: "index_aerial_views_on_map_id_and_captured_on"
    t.index ["plan_purchase_id"], name: "index_aerial_views_on_plan_purchase_id"
    t.index ["source_upload_id"], name: "index_aerial_views_on_source_upload_id"
  end

  create_table "agent_runs", force: :cascade do |t|
    t.bigint "team_agent_id", null: false
    t.bigint "organization_id", null: false
    t.bigint "map_id", null: false
    t.bigint "requested_by_id", null: false
    t.string "source_type", null: false
    t.bigint "source_id", null: false
    t.string "status", default: "queued", null: false
    t.string "model"
    t.integer "turns", default: 0, null: false
    t.integer "tool_calls", default: 0, null: false
    t.jsonb "tools_used", default: [], null: false
    t.bigint "input_tokens", default: 0, null: false
    t.bigint "output_tokens", default: 0, null: false
    t.bigint "cache_read_tokens", default: 0, null: false
    t.bigint "cache_write_tokens", default: 0, null: false
    t.bigint "cost_micros", default: 0, null: false
    t.bigint "reply_comment_id"
    t.string "error"
    t.datetime "started_at"
    t.datetime "finished_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_agent_runs_on_map_id"
    t.index ["organization_id", "created_at"], name: "index_agent_runs_on_organization_id_and_created_at"
    t.index ["organization_id"], name: "index_agent_runs_on_organization_id"
    t.index ["requested_by_id"], name: "index_agent_runs_on_requested_by_id"
    t.index ["source_type", "source_id"], name: "index_agent_runs_on_source_type_and_source_id"
    t.index ["team_agent_id", "source_id"], name: "index_agent_runs_once_per_comment", unique: true, where: "((source_type)::text = 'Comment'::text)"
    t.index ["team_agent_id"], name: "index_agent_runs_on_team_agent_id"
  end

  create_table "ai_actions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "map_id"
    t.string "tool", null: false
    t.string "status", default: "ok", null: false
    t.jsonb "arguments", default: {}, null: false
    t.jsonb "result", default: {}, null: false
    t.string "error_message"
    t.string "client_name"
    t.string "credential_type"
    t.datetime "created_at", null: false
    t.index ["map_id", "created_at"], name: "index_ai_actions_on_map_id_and_created_at"
    t.index ["map_id"], name: "index_ai_actions_on_map_id"
    t.index ["user_id", "created_at"], name: "index_ai_actions_on_user_id_and_created_at"
    t.index ["user_id"], name: "index_ai_actions_on_user_id"
  end

  create_table "api_tokens", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "name", null: false
    t.string "token_digest", null: false
    t.string "token_hint", null: false
    t.string "scopes", default: "maps:read", null: false
    t.datetime "last_used_at"
    t.datetime "expires_at"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["token_digest"], name: "index_api_tokens_on_token_digest", unique: true
    t.index ["user_id"], name: "index_api_tokens_on_user_id"
  end

  create_table "applauses", force: :cascade do |t|
    t.bigint "comment_id", null: false
    t.bigint "user_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["comment_id", "user_id"], name: "index_applauses_on_comment_id_and_user_id", unique: true
    t.index ["comment_id"], name: "index_applauses_on_comment_id"
    t.index ["user_id"], name: "index_applauses_on_user_id"
  end

  create_table "backup_orphans", force: :cascade do |t|
    t.string "service_name", null: false
    t.string "key", null: false
    t.datetime "first_seen_at", null: false
    t.index ["service_name", "key"], name: "index_backup_orphans_on_service_name_and_key", unique: true
  end

  create_table "billing_accounts", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "stripe_customer_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["stripe_customer_id"], name: "index_billing_accounts_on_stripe_customer_id", unique: true
    t.index ["user_id"], name: "index_billing_accounts_on_user_id", unique: true
  end

  create_table "billing_notices", force: :cascade do |t|
    t.bigint "plan_purchase_id"
    t.string "kind", null: false
    t.datetime "sent_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "plan_grant_id"
    t.index ["plan_grant_id", "kind"], name: "index_billing_notices_on_plan_grant_id_and_kind", unique: true
    t.index ["plan_grant_id"], name: "index_billing_notices_on_plan_grant_id"
    t.index ["plan_purchase_id", "kind"], name: "index_billing_notices_on_plan_purchase_id_and_kind", unique: true
    t.index ["plan_purchase_id"], name: "index_billing_notices_on_plan_purchase_id"
  end

  create_table "billing_payments", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "plan_purchase_id"
    t.bigint "plan_subscription_id"
    t.string "plan_key", null: false
    t.integer "amount_cents", null: false
    t.integer "tax_cents", default: 0, null: false
    t.integer "discount_cents", default: 0, null: false
    t.string "currency", default: "eur", null: false
    t.string "promotion_code"
    t.datetime "paid_at", null: false
    t.integer "refunded_cents", default: 0, null: false
    t.datetime "refunded_at"
    t.boolean "livemode", default: true, null: false
    t.string "stripe_checkout_session_id"
    t.string "stripe_invoice_id"
    t.string "stripe_payment_intent_id"
    t.string "stripe_charge_id"
    t.string "stripe_customer_id"
    t.text "hosted_invoice_url"
    t.text "invoice_pdf_url"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "invoice_request_id"
    t.index ["invoice_request_id"], name: "index_billing_payments_on_invoice_request_id"
    t.index ["paid_at"], name: "index_billing_payments_on_paid_at"
    t.index ["plan_purchase_id"], name: "index_billing_payments_on_plan_purchase_id"
    t.index ["plan_subscription_id"], name: "index_billing_payments_on_plan_subscription_id"
    t.index ["promotion_code"], name: "index_billing_payments_on_promotion_code"
    t.index ["stripe_checkout_session_id"], name: "index_billing_payments_on_stripe_checkout_session_id", unique: true
    t.index ["stripe_invoice_id"], name: "index_billing_payments_on_stripe_invoice_id", unique: true
    t.index ["stripe_payment_intent_id"], name: "index_billing_payments_on_stripe_payment_intent_id"
    t.index ["user_id"], name: "index_billing_payments_on_user_id"
  end

  create_table "billit_documents", force: :cascade do |t|
    t.bigint "billing_payment_id", null: false
    t.string "kind", null: false
    t.string "status", default: "pending", null: false
    t.string "idempotency_key", null: false
    t.integer "amount_cents", null: false
    t.integer "tax_cents", default: 0, null: false
    t.bigint "billit_order_id"
    t.string "order_number"
    t.string "transport"
    t.string "customer_vat_number"
    t.text "last_error"
    t.integer "attempts", default: 0, null: false
    t.datetime "sent_at"
    t.datetime "delivered_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["billing_payment_id"], name: "index_billit_documents_on_billing_payment_id"
    t.index ["idempotency_key"], name: "index_billit_documents_on_idempotency_key", unique: true
    t.index ["status"], name: "index_billit_documents_on_status"
  end

  create_table "bioindicator_observations", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "observed_by_id"
    t.string "species_name", null: false
    t.string "latin_name"
    t.string "catalog_key"
    t.bigint "plant_species_id"
    t.geometry "location", limit: {:srid=>4326, :type=>"st_point"}
    t.date "observed_on"
    t.string "abundance", default: "present", null: false
    t.text "notes"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "map_photo_id"
    t.string "status", default: "active", null: false
    t.string "source", default: "human", null: false
    t.string "confidence"
    t.text "rationale"
    t.integer "cover_percent", limit: 2
    t.index ["location"], name: "index_bioindicator_observations_on_location", using: :gist
    t.index ["map_id", "catalog_key"], name: "index_bioindicator_observations_on_map_id_and_catalog_key"
    t.index ["map_id"], name: "index_bioindicator_observations_on_map_id"
    t.index ["map_photo_id"], name: "index_bioindicator_observations_on_map_photo_id"
    t.index ["observed_by_id"], name: "index_bioindicator_observations_on_observed_by_id"
  end

  create_table "board_sections", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "phase", null: false
    t.string "name", null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "phase", "position"], name: "index_board_sections_on_organization_id_and_phase_and_position"
  end

  create_table "client_channels", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.datetime "chat_digest_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_client_channels_on_map_id", unique: true
  end

  create_table "client_guests", force: :cascade do |t|
    t.bigint "client_channel_id", null: false
    t.bigint "invited_by_id"
    t.string "name", null: false
    t.string "email", null: false
    t.string "locale", default: "fr", null: false
    t.string "token", null: false
    t.string "reply_key", null: false
    t.boolean "emails", default: true, null: false
    t.datetime "last_read_at"
    t.datetime "emailed_until"
    t.datetime "revoked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "walk_token"
    t.index ["client_channel_id", "email"], name: "index_client_guests_on_client_channel_id_and_email", unique: true
    t.index ["invited_by_id"], name: "index_client_guests_on_invited_by_id"
    t.index ["reply_key"], name: "index_client_guests_on_reply_key", unique: true
    t.index ["token"], name: "index_client_guests_on_token", unique: true
    t.index ["walk_token"], name: "index_client_guests_on_walk_token", unique: true
  end

  create_table "client_messages", force: :cascade do |t|
    t.bigint "client_channel_id", null: false
    t.bigint "author_id"
    t.bigint "client_guest_id"
    t.text "body", default: "", null: false
    t.bigint "mentioned_user_ids", default: [], null: false, array: true
    t.bigint "applauded_by_ids", default: [], null: false, array: true
    t.geometry "location", limit: {:srid=>4326, :type=>"st_point"}
    t.bigint "map_photo_id"
    t.bigint "map_document_id"
    t.string "email_message_id"
    t.datetime "edited_at"
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "parent_id"
    t.integer "voice_seconds"
    t.integer "voice_peaks", default: [], null: false, array: true
    t.index ["author_id"], name: "index_client_messages_on_author_id"
    t.index ["client_channel_id", "created_at"], name: "index_client_messages_on_client_channel_id_and_created_at"
    t.index ["client_channel_id", "email_message_id"], name: "index_client_messages_on_email", unique: true, where: "(email_message_id IS NOT NULL)"
    t.index ["client_guest_id"], name: "index_client_messages_on_client_guest_id"
    t.index ["map_document_id"], name: "index_client_messages_on_map_document_id"
    t.index ["map_photo_id"], name: "index_client_messages_on_map_photo_id"
    t.index ["parent_id"], name: "index_client_messages_on_parent_id", where: "(parent_id IS NOT NULL)"
    t.check_constraint "num_nonnulls(author_id, client_guest_id) = 1", name: "client_messages_one_author"
  end

  create_table "client_walk_editions", force: :cascade do |t|
    t.bigint "client_walk_id", null: false
    t.jsonb "snapshot", default: {}, null: false
    t.datetime "shared_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["client_walk_id"], name: "index_client_walk_editions_on_client_walk_id"
  end

  create_table "client_walks", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.jsonb "stops", default: [], null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_client_walks_on_map_id", unique: true
  end

  create_table "comment_reads", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "commentable_type", null: false
    t.bigint "commentable_id", null: false
    t.datetime "last_read_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "emailed_until"
    t.index ["user_id", "commentable_type", "commentable_id"], name: "index_comment_reads_unique", unique: true
    t.index ["user_id"], name: "index_comment_reads_on_user_id"
  end

  create_table "comment_subscriptions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "commentable_type", null: false
    t.bigint "commentable_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "muted", default: false, null: false
    t.boolean "silenced", default: false, null: false
    t.index ["commentable_type", "commentable_id", "user_id"], name: "index_comment_subscriptions_unique", unique: true
    t.index ["user_id"], name: "index_comment_subscriptions_on_user_id"
  end

  create_table "comments", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "commentable_type", null: false
    t.bigint "commentable_id", null: false
    t.bigint "author_id", null: false
    t.text "body", null: false
    t.bigint "mentioned_user_ids", default: [], null: false, array: true
    t.datetime "edited_at"
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "feature_ids", default: [], null: false, array: true
    t.geometry "location", limit: {:srid=>4326, :type=>"st_point"}
    t.bigint "map_photo_id"
    t.bigint "map_document_id"
    t.bigint "agent_id"
    t.bigint "mentioned_agent_ids", default: [], null: false, array: true
    t.bigint "parent_id"
    t.integer "voice_seconds"
    t.integer "voice_peaks", default: [], null: false, array: true
    t.index ["agent_id"], name: "index_comments_on_agent_id"
    t.index ["author_id"], name: "index_comments_on_author_id"
    t.index ["commentable_type", "commentable_id", "created_at"], name: "index_comments_on_thread"
    t.index ["map_document_id"], name: "index_comments_on_map_document_id"
    t.index ["map_id", "created_at"], name: "index_comments_on_map_id_and_created_at"
    t.index ["map_id"], name: "index_comments_on_map_id"
    t.index ["map_photo_id"], name: "index_comments_on_map_photo_id"
    t.index ["parent_id"], name: "index_comments_on_parent_id", where: "(parent_id IS NOT NULL)"
  end

  create_table "deployments", force: :cascade do |t|
    t.string "commit", null: false
    t.string "previous_commit"
    t.bigint "feedback_ids", default: [], null: false, array: true
    t.datetime "checked_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["commit"], name: "index_deployments_on_commit", unique: true
  end

  create_table "document_annotations", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "map_document_id", null: false
    t.bigint "author_id", null: false
    t.integer "page", default: 1, null: false
    t.jsonb "rect", default: {}, null: false
    t.text "quote"
    t.string "file_checksum"
    t.datetime "resolved_at"
    t.bigint "resolved_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "resolved_in_version"
    t.index ["author_id"], name: "index_document_annotations_on_author_id"
    t.index ["map_document_id", "page"], name: "index_document_annotations_on_map_document_id_and_page"
    t.index ["map_id"], name: "index_document_annotations_on_map_id"
    t.index ["resolved_by_id"], name: "index_document_annotations_on_resolved_by_id"
  end

  create_table "drone_missions", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "client_id", null: false
    t.bigint "drone_pilot_id", null: false
    t.string "status", default: "requested", null: false
    t.jsonb "data_types", default: [], null: false
    t.string "desired_period"
    t.text "message", null: false
    t.text "pilot_reply"
    t.date "flight_on"
    t.integer "price_cents", null: false
    t.integer "travel_km", default: 0, null: false
    t.integer "travel_cents", default: 0, null: false
    t.integer "commission_cents", null: false
    t.string "currency", default: "eur", null: false
    t.string "stripe_checkout_session_id"
    t.string "stripe_payment_intent_id"
    t.string "stripe_charge_id"
    t.boolean "livemode"
    t.string "stripe_transfer_id"
    t.string "payout_error"
    t.text "delivery_note"
    t.text "dispute_message"
    t.datetime "accepted_at"
    t.datetime "paid_at"
    t.datetime "delivered_at"
    t.datetime "disputed_at"
    t.datetime "paid_out_at"
    t.datetime "closed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "commission_vat_cents", default: 0, null: false
    t.index ["client_id"], name: "index_drone_missions_on_client_id"
    t.index ["drone_pilot_id"], name: "index_drone_missions_on_drone_pilot_id"
    t.index ["map_id"], name: "index_drone_missions_on_map_id"
    t.index ["status"], name: "index_drone_missions_on_status"
    t.index ["stripe_checkout_session_id"], name: "index_drone_missions_on_stripe_checkout_session_id", unique: true
    t.index ["stripe_transfer_id"], name: "index_drone_missions_on_stripe_transfer_id", unique: true
  end

  create_table "drone_pilots", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "status", default: "pending", null: false
    t.string "display_name", null: false
    t.text "bio"
    t.string "base_place", null: false
    t.geometry "base_location", limit: {:srid=>4326, :type=>"st_point"}, null: false
    t.integer "service_radius_km", default: 50, null: false
    t.integer "mission_price_cents", null: false
    t.boolean "travel_fees_enabled", default: false, null: false
    t.jsonb "drones", default: [], null: false
    t.jsonb "data_types", default: [], null: false
    t.jsonb "certificates", default: [], null: false
    t.string "operator_number", null: false
    t.string "insurer", null: false
    t.string "phone"
    t.string "legal_form", null: false
    t.string "legal_name", null: false
    t.string "business_number"
    t.string "vat_number"
    t.string "tax_number"
    t.text "address", null: false
    t.string "country", default: "BE", null: false
    t.date "birth_date"
    t.string "stripe_account_id"
    t.boolean "payouts_enabled", default: false, null: false
    t.boolean "details_submitted", default: false, null: false
    t.bigint "reviewed_by_id"
    t.datetime "reviewed_at"
    t.text "review_note"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "charges_vat", default: false, null: false
    t.index ["base_location"], name: "index_drone_pilots_on_base_location", using: :gist
    t.index ["reviewed_by_id"], name: "index_drone_pilots_on_reviewed_by_id"
    t.index ["status"], name: "index_drone_pilots_on_status"
    t.index ["stripe_account_id"], name: "index_drone_pilots_on_stripe_account_id", unique: true
    t.index ["user_id"], name: "index_drone_pilots_on_user_id", unique: true
  end

  create_table "eco_measurements", force: :cascade do |t|
    t.string "screen", null: false
    t.string "environment", null: false
    t.string "url", null: false
    t.integer "dom_elements", null: false
    t.integer "requests", null: false
    t.integer "bytes", null: false
    t.integer "score", null: false
    t.string "grade", null: false
    t.decimal "ges_grams", precision: 5, scale: 2, null: false
    t.decimal "water_centiliters", precision: 5, scale: 2, null: false
    t.string "commit"
    t.datetime "measured_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["screen", "measured_at"], name: "index_eco_measurements_on_screen_and_measured_at"
  end

  create_table "external_forms", force: :cascade do |t|
    t.bigint "form_inbox_id", null: false
    t.string "provider", default: "tally", null: false
    t.string "external_id", null: false
    t.string "name", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["form_inbox_id", "external_id"], name: "index_external_forms_on_form_inbox_id_and_external_id", unique: true
    t.index ["form_inbox_id"], name: "index_external_forms_on_form_inbox_id"
  end

  create_table "feature_update_drafts", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "map_feature_id", null: false
    t.string "batch", null: false
    t.text "summary"
    t.jsonb "proposed_changes", default: {}, null: false
    t.text "rationale", null: false
    t.string "status", default: "pending", null: false
    t.bigint "created_by_id"
    t.string "client_name"
    t.bigint "reviewed_by_id"
    t.datetime "reviewed_at"
    t.jsonb "applied_changes"
    t.jsonb "previous_values"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_feature_update_drafts_on_created_by_id"
    t.index ["map_feature_id"], name: "index_feature_update_drafts_on_map_feature_id"
    t.index ["map_feature_id"], name: "index_feature_update_drafts_one_pending", unique: true, where: "((status)::text = 'pending'::text)"
    t.index ["map_id", "status"], name: "index_feature_update_drafts_on_map_id_and_status"
    t.index ["reviewed_by_id"], name: "index_feature_update_drafts_on_reviewed_by_id"
  end

  create_table "feedbacks", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "map_id"
    t.text "message", null: false
    t.string "path"
    t.boolean "wants_call", default: false, null: false
    t.string "sentry_replay_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "context", default: {}, null: false
    t.string "app_version"
    t.string "status", default: "received", null: false
    t.text "reply"
    t.datetime "status_changed_at"
    t.datetime "author_notified_at"
    t.bigint "handled_by_id"
    t.datetime "shipped_at"
    t.string "shipped_commit"
    t.jsonb "shipped_note", default: {}, null: false
    t.datetime "shipped_seen_at"
    t.index ["created_at"], name: "index_feedbacks_on_created_at"
    t.index ["handled_by_id"], name: "index_feedbacks_on_handled_by_id"
    t.index ["map_id"], name: "index_feedbacks_on_map_id"
    t.index ["shipped_at"], name: "index_feedbacks_on_shipped_at"
    t.index ["status"], name: "index_feedbacks_on_status"
    t.index ["user_id"], name: "index_feedbacks_on_user_id"
  end

  create_table "financial_plans", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.jsonb "inputs", default: {}, null: false
    t.integer "schema_version", default: 1, null: false
    t.integer "lock_version", default: 0, null: false
    t.bigint "updated_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_financial_plans_on_map_id", unique: true
    t.index ["updated_by_id"], name: "index_financial_plans_on_updated_by_id"
  end

  create_table "form_inboxes", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "token", null: false
    t.string "signing_secret", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id"], name: "index_form_inboxes_on_organization_id", unique: true
    t.index ["token"], name: "index_form_inboxes_on_token", unique: true
  end

  create_table "form_responses", force: :cascade do |t|
    t.bigint "external_form_id", null: false
    t.bigint "map_id"
    t.bigint "map_document_id"
    t.string "external_id", null: false
    t.string "map_reference"
    t.jsonb "fields", default: [], null: false
    t.datetime "submitted_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["external_form_id", "external_id"], name: "index_form_responses_on_external_form_id_and_external_id", unique: true
    t.index ["external_form_id"], name: "index_form_responses_on_external_form_id"
    t.index ["map_document_id"], name: "index_form_responses_on_map_document_id"
    t.index ["map_id"], name: "index_form_responses_on_map_id"
  end

  create_table "frost_alerts", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "map_id", null: false
    t.integer "days_ahead", default: 4, null: false
    t.date "last_frost_on"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_frost_alerts_on_map_id"
    t.index ["user_id", "map_id"], name: "index_frost_alerts_on_user_id_and_map_id", unique: true
    t.index ["user_id"], name: "index_frost_alerts_on_user_id"
  end

  create_table "help_feedbacks", force: :cascade do |t|
    t.string "slug", null: false
    t.boolean "helpful", null: false
    t.text "comment"
    t.bigint "user_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["slug", "created_at"], name: "index_help_feedbacks_on_slug_and_created_at"
    t.index ["user_id"], name: "index_help_feedbacks_on_user_id"
  end

  create_table "help_search_misses", force: :cascade do |t|
    t.string "query", null: false
    t.integer "count", default: 1, null: false
    t.datetime "last_searched_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["query"], name: "index_help_search_misses_on_query", unique: true
  end

  create_table "hub_links", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "created_by_id"
    t.string "token_digest", null: false
    t.string "token_hint", null: false
    t.datetime "last_used_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_hub_links_on_created_by_id"
    t.index ["organization_id"], name: "index_hub_links_on_organization_id", unique: true
    t.index ["token_digest"], name: "index_hub_links_on_token_digest", unique: true
  end

  create_table "idempotent_requests", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "key", null: false
    t.integer "status", null: false
    t.text "body", default: "", null: false
    t.datetime "created_at", null: false
    t.index ["created_at"], name: "index_idempotent_requests_on_created_at"
    t.index ["user_id", "key"], name: "index_idempotent_requests_on_user_id_and_key", unique: true
  end

  create_table "implementation_phases", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.string "key"
    t.integer "position", default: 0, null: false
    t.date "starts_on", null: false
    t.date "ends_on", null: false
    t.text "notes"
    t.integer "hours_override"
    t.integer "other_costs_cents"
    t.string "status", default: "active", null: false
    t.string "source", default: "human", null: false
    t.text "rationale"
    t.bigint "proposed_feature_ids", default: [], null: false, array: true
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id", "position"], name: "index_implementation_phases_on_map_id_and_position"
    t.index ["map_id"], name: "index_implementation_phases_on_map_id"
  end

  create_table "import_records", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "source", null: false
    t.string "external_type", null: false
    t.string "external_id", null: false
    t.string "record_type"
    t.bigint "record_id"
    t.string "digest"
    t.datetime "imported_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id", "source", "external_type", "external_id"], name: "index_import_records_on_upstream", unique: true
    t.index ["record_type", "record_id"], name: "index_import_records_on_record"
  end

  create_table "internship_candidacies", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "user_id"
    t.citext "email", null: false
    t.string "name"
    t.string "city", null: false
    t.float "latitude"
    t.float "longitude"
    t.text "availability"
    t.text "presentation"
    t.bigint "opportunity_ids", default: [], null: false, array: true
    t.string "status", default: "interested", null: false
    t.datetime "status_changed_at"
    t.string "source", default: "web", null: false
    t.text "team_note"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["organization_id", "email"], name: "index_internship_candidacies_on_organization_id_and_email", unique: true
    t.index ["organization_id"], name: "index_internship_candidacies_on_organization_id"
    t.index ["user_id"], name: "index_internship_candidacies_on_user_id"
  end

  create_table "internship_invitations", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "invited_by_id"
    t.citext "email", null: false
    t.datetime "last_sent_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["invited_by_id"], name: "index_internship_invitations_on_invited_by_id"
    t.index ["organization_id", "email"], name: "index_internship_invitations_on_organization_id_and_email", unique: true
    t.index ["organization_id"], name: "index_internship_invitations_on_organization_id"
  end

  create_table "internship_opportunities", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "map_id"
    t.string "title", null: false
    t.string "period"
    t.text "description"
    t.boolean "active", default: true, null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_internship_opportunities_on_map_id"
    t.index ["organization_id"], name: "index_internship_opportunities_on_organization_id"
  end

  create_table "internship_placements", force: :cascade do |t|
    t.bigint "internship_candidacy_id", null: false
    t.bigint "map_id", null: false
    t.bigint "placed_by_id"
    t.string "previous_role"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["internship_candidacy_id", "map_id"], name: "idx_on_internship_candidacy_id_map_id_dfbe564490", unique: true
    t.index ["internship_candidacy_id"], name: "index_internship_placements_on_internship_candidacy_id"
    t.index ["map_id"], name: "index_internship_placements_on_map_id"
    t.index ["placed_by_id"], name: "index_internship_placements_on_placed_by_id"
  end

  create_table "invoice_requests", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "organization_name", null: false
    t.text "billing_address", null: false
    t.string "company_number"
    t.string "billing_email", null: false
    t.string "purchase_order"
    t.string "plan_key", null: false
    t.integer "duration_months", default: 12, null: false
    t.integer "amount_cents", null: false
    t.string "currency", default: "eur", null: false
    t.text "message"
    t.string "status", default: "requested", null: false
    t.string "stripe_invoice_id"
    t.string "stripe_invoice_number"
    t.text "hosted_invoice_url"
    t.text "invoice_pdf_url"
    t.datetime "invoiced_at"
    t.datetime "paid_at"
    t.datetime "cancelled_at"
    t.bigint "handled_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "stripe_customer_id"
    t.index ["handled_by_id"], name: "index_invoice_requests_on_handled_by_id"
    t.index ["status", "created_at"], name: "index_invoice_requests_on_status_and_created_at"
    t.index ["stripe_customer_id"], name: "index_invoice_requests_on_stripe_customer_id"
    t.index ["stripe_invoice_id"], name: "index_invoice_requests_on_stripe_invoice_id", unique: true
    t.index ["user_id"], name: "index_invoice_requests_on_user_id"
  end

  create_table "map_assignments", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id", null: false
    t.datetime "created_at", null: false
    t.index ["map_id", "user_id"], name: "index_map_assignments_on_map_id_and_user_id", unique: true
    t.index ["map_id"], name: "index_map_assignments_on_map_id"
    t.index ["user_id"], name: "index_map_assignments_on_user_id"
  end

  create_table "map_document_collab_updates", force: :cascade do |t|
    t.bigint "map_document_id", null: false
    t.integer "epoch", default: 0, null: false
    t.binary "data", null: false
    t.datetime "created_at", null: false
    t.index ["map_document_id"], name: "index_map_document_collab_updates_on_map_document_id"
  end

  create_table "map_document_versions", force: :cascade do |t|
    t.bigint "map_document_id", null: false
    t.bigint "map_id", null: false
    t.integer "number"
    t.string "status", default: "past", null: false
    t.string "source", default: "human", null: false
    t.text "note"
    t.bigint "uploaded_by_id"
    t.datetime "uploaded_at", null: false
    t.bigint "decided_by_id"
    t.datetime "decided_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "addresses_note_ids", default: [], null: false, array: true
    t.index ["decided_by_id"], name: "index_map_document_versions_on_decided_by_id"
    t.index ["map_document_id", "status"], name: "index_map_document_versions_on_map_document_id_and_status"
    t.index ["map_document_id"], name: "index_map_document_versions_on_map_document_id"
    t.index ["map_id"], name: "index_map_document_versions_on_map_id"
    t.index ["uploaded_by_id"], name: "index_map_document_versions_on_uploaded_by_id"
  end

  create_table "map_documents", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "uploaded_by_id"
    t.bigint "project_sheet_link_id"
    t.string "title", limit: 200, null: false
    t.text "description"
    t.string "tags", default: [], null: false, array: true
    t.string "origin", default: "library", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "compression"
    t.bigint "original_byte_size"
    t.datetime "thumbnail_tried_at"
    t.bigint "content_edited_by_id"
    t.datetime "content_edited_at"
    t.integer "collab_epoch", default: 0, null: false
    t.boolean "in_library", default: true, null: false
    t.string "pdf_conversion"
    t.bigint "converted_from_id"
    t.boolean "in_deliverable", default: false, null: false
    t.string "share_token"
    t.integer "version_number", default: 1, null: false
    t.bigint "file_replaced_by_id"
    t.datetime "file_replaced_at"
    t.string "version_source"
    t.text "version_note"
    t.index ["content_edited_by_id"], name: "index_map_documents_on_content_edited_by_id"
    t.index ["converted_from_id"], name: "index_map_documents_on_converted_from_id"
    t.index ["file_replaced_by_id"], name: "index_map_documents_on_file_replaced_by_id"
    t.index ["map_id", "created_at"], name: "index_map_documents_on_map_id_and_created_at"
    t.index ["map_id"], name: "index_map_documents_on_map_id"
    t.index ["project_sheet_link_id"], name: "index_map_documents_on_project_sheet_link_id"
    t.index ["share_token"], name: "index_map_documents_on_share_token", unique: true
    t.index ["tags"], name: "index_map_documents_on_tags", using: :gin
    t.index ["uploaded_by_id"], name: "index_map_documents_on_uploaded_by_id"
  end

  create_table "map_features", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "layer", default: "existing", null: false
    t.string "kind", null: false
    t.string "name"
    t.text "notes"
    t.geometry "geometry", limit: {:srid=>4326, :type=>"geometry"}, null: false
    t.jsonb "properties", default: {}, null: false
    t.jsonb "style", default: {}, null: false
    t.string "status", default: "active", null: false
    t.string "source", default: "human", null: false
    t.text "rationale"
    t.bigint "created_by_id"
    t.bigint "updated_by_id"
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "tags", default: [], null: false, array: true
    t.datetime "deleted_at"
    t.bigint "variant_id"
    t.bigint "origin_id"
    t.index ["created_by_id"], name: "index_map_features_on_created_by_id"
    t.index ["deleted_at"], name: "index_map_features_on_deleted_at", where: "(deleted_at IS NOT NULL)"
    t.index ["geometry"], name: "index_map_features_on_geometry", using: :gist
    t.index ["map_id", "layer"], name: "index_map_features_on_map_id_and_layer"
    t.index ["map_id", "status"], name: "index_map_features_on_map_id_and_status"
    t.index ["map_id"], name: "index_map_features_on_map_id"
    t.index ["updated_by_id"], name: "index_map_features_on_updated_by_id"
    t.index ["variant_id"], name: "index_map_features_on_variant_id"
  end

  create_table "map_interventions", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "started_by_id"
    t.bigint "closed_by_id"
    t.bigint "map_document_id"
    t.string "title", null: false
    t.text "notes"
    t.bigint "person_ids", default: [], null: false, array: true
    t.datetime "started_at", null: false
    t.datetime "ended_at"
    t.boolean "auto_closed", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["closed_by_id"], name: "index_map_interventions_on_closed_by_id"
    t.index ["map_document_id"], name: "index_map_interventions_on_map_document_id"
    t.index ["map_id", "started_at"], name: "index_map_interventions_on_map_id_and_started_at"
    t.index ["map_id"], name: "index_map_interventions_on_map_id"
    t.index ["map_id"], name: "index_map_interventions_one_open_per_map", unique: true, where: "(ended_at IS NULL)"
    t.index ["started_by_id"], name: "index_map_interventions_on_started_by_id"
  end

  create_table "map_invitations", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.citext "email_address", null: false
    t.string "role", default: "viewer", null: false
    t.string "token", null: false
    t.bigint "invited_by_id", null: false
    t.datetime "accepted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "expires_at"
    t.datetime "last_sent_at"
    t.boolean "place_owner", default: false, null: false
    t.boolean "chat_access", default: false, null: false
    t.index ["invited_by_id"], name: "index_map_invitations_on_invited_by_id"
    t.index ["map_id"], name: "index_map_invitations_on_map_id"
    t.index ["token"], name: "index_map_invitations_on_token", unique: true
  end

  create_table "map_memberships", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id", null: false
    t.string "role", default: "viewer", null: false
    t.bigint "invited_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "place_owner", default: false, null: false
    t.boolean "chat_access", default: false, null: false
    t.index ["invited_by_id"], name: "index_map_memberships_on_invited_by_id"
    t.index ["map_id", "user_id"], name: "index_map_memberships_on_map_id_and_user_id", unique: true
    t.index ["map_id"], name: "index_map_memberships_on_map_id"
    t.index ["user_id"], name: "index_map_memberships_on_user_id"
  end

  create_table "map_offline_sites", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "requested_by_id"
    t.string "status", default: "pending", null: false
    t.boolean "include_networks", default: false, null: false
    t.jsonb "summary", default: {}, null: false
    t.string "error"
    t.datetime "finished_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_map_offline_sites_on_map_id", unique: true
    t.index ["requested_by_id"], name: "index_map_offline_sites_on_requested_by_id"
  end

  create_table "map_phases", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.integer "number", null: false
    t.string "name", null: false
    t.text "notes"
    t.jsonb "snapshot", default: [], null: false
    t.jsonb "counts", default: {}, null: false
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "variants", default: [], null: false
    t.index ["created_by_id"], name: "index_map_phases_on_created_by_id"
    t.index ["map_id", "number"], name: "index_map_phases_on_map_id_and_number", unique: true
    t.index ["map_id"], name: "index_map_phases_on_map_id"
  end

  create_table "map_photos", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "uploaded_by_id"
    t.bigint "photo_album_id"
    t.bigint "map_feature_id"
    t.datetime "taken_at"
    t.geometry "location", limit: {:srid=>4326, :type=>"st_point"}
    t.string "location_source"
    t.float "heading"
    t.string "caption", limit: 500
    t.string "source", default: "web", null: false
    t.string "checksum"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "sketches_count", default: 0, null: false
    t.jsonb "camera"
    t.string "bioindicator_status"
    t.text "bioindicator_summary"
    t.datetime "bioindicator_analyzed_at"
    t.bigint "derived_from_id"
    t.string "rendering_style"
    t.string "kind", default: "photo", null: false
    t.bigint "retake_of_id"
    t.bigint "drone_mission_id"
    t.bigint "soil_sample_id"
    t.string "playback"
    t.boolean "in_deliverable", default: false, null: false
    t.string "share_token"
    t.index "((location)::geography)", name: "index_map_photos_on_location_geography", using: :gist
    t.index ["derived_from_id"], name: "index_map_photos_on_derived_from_id"
    t.index ["drone_mission_id"], name: "index_map_photos_on_drone_mission_id"
    t.index ["location"], name: "index_map_photos_on_location", using: :gist
    t.index ["map_feature_id"], name: "index_map_photos_on_map_feature_id"
    t.index ["map_id", "bioindicator_status"], name: "index_map_photos_on_map_id_and_bioindicator_status", where: "(bioindicator_status IS NOT NULL)"
    t.index ["map_id", "checksum"], name: "index_map_photos_on_map_id_and_checksum", unique: true, where: "(checksum IS NOT NULL)"
    t.index ["map_id", "taken_at"], name: "index_map_photos_on_map_id_and_taken_at"
    t.index ["map_id"], name: "index_map_photos_on_map_id"
    t.index ["photo_album_id"], name: "index_map_photos_on_photo_album_id"
    t.index ["retake_of_id"], name: "index_map_photos_on_retake_of_id"
    t.index ["share_token"], name: "index_map_photos_on_share_token", unique: true
    t.index ["soil_sample_id"], name: "index_map_photos_on_soil_sample_id"
    t.index ["uploaded_by_id"], name: "index_map_photos_on_uploaded_by_id"
  end

  create_table "map_presentations", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.string "template_key"
    t.jsonb "steps", default: [], null: false
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_map_presentations_on_map_id"
  end

  create_table "map_print_views", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "zone_feature_id"
    t.bigint "created_by_id"
    t.integer "position", default: 0, null: false
    t.string "title", null: false
    t.integer "scale", null: false
    t.string "paper", default: "A3", null: false
    t.string "orientation", default: "landscape", null: false
    t.float "longitude", null: false
    t.float "latitude", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_map_print_views_on_created_by_id"
    t.index ["map_id"], name: "index_map_print_views_on_map_id"
    t.index ["zone_feature_id"], name: "index_map_print_views_on_zone_feature_id"
  end

  create_table "map_publications", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "token", null: false
    t.string "title", null: false
    t.text "description"
    t.datetime "published_at", null: false
    t.datetime "unpublished_at"
    t.integer "version", default: 1, null: false
    t.jsonb "options", default: {}, null: false
    t.jsonb "snapshot", default: {}, null: false
    t.bigint "published_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "views_count", default: 0, null: false
    t.integer "gallery_position"
    t.boolean "site_tour", default: false, null: false
    t.string "kind", default: "public", null: false
    t.index ["gallery_position"], name: "index_map_publications_on_gallery_position"
    t.index ["map_id", "kind"], name: "index_map_publications_on_map_id_and_kind", unique: true
    t.index ["published_by_id"], name: "index_map_publications_on_published_by_id"
    t.index ["site_tour"], name: "index_map_publications_on_site_tour", unique: true, where: "site_tour"
    t.index ["token"], name: "index_map_publications_on_token", unique: true
  end

  create_table "map_risk_checks", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id"
    t.string "key", null: false
    t.string "severity", null: false
    t.bigint "feature_ids", default: [], null: false, array: true
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id", "key"], name: "index_map_risk_checks_on_map_id_and_key", unique: true
    t.index ["user_id"], name: "index_map_risk_checks_on_user_id"
  end

  create_table "map_share_links", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "role", default: "viewer", null: false
    t.string "token", null: false
    t.datetime "disabled_at"
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_map_share_links_on_created_by_id"
    t.index ["map_id"], name: "index_map_share_links_on_map_id", unique: true
    t.index ["token"], name: "index_map_share_links_on_token", unique: true
  end

  create_table "map_terrains", force: :cascade do |t|
    t.bigint "map_id"
    t.string "status", default: "pending", null: false
    t.string "provider"
    t.string "crs", default: "EPSG:3857", null: false
    t.float "west"
    t.float "north"
    t.float "step"
    t.float "cell_size_m"
    t.integer "cols"
    t.integer "rows"
    t.float "lat0"
    t.float "margin_m"
    t.float "z_min"
    t.float "z_max"
    t.float "z_unit", default: 0.01, null: false
    t.integer "nodata", default: 65535, null: false
    t.integer "nodata_count"
    t.geometry "extent", limit: {:srid=>4326, :type=>"st_polygon"}
    t.jsonb "metadata", default: {}, null: false
    t.integer "progress", default: 0, null: false
    t.datetime "started_at"
    t.datetime "fetched_at"
    t.text "error"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "territory_id"
    t.integer "attempts", default: 0, null: false
    t.datetime "queued_at"
    t.datetime "retry_at"
    t.string "detail_key"
    t.index ["map_id", "detail_key"], name: "index_map_terrains_on_map_id_and_detail_key", unique: true, where: "(map_id IS NOT NULL)", nulls_not_distinct: true
    t.index ["territory_id", "detail_key"], name: "index_map_terrains_on_territory_id_and_detail_key", unique: true, where: "(territory_id IS NOT NULL)", nulls_not_distinct: true
    t.check_constraint "num_nonnulls(map_id, territory_id) = 1", name: "map_terrains_one_owner"
  end

  create_table "map_transfers", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "from_user_id", null: false
    t.bigint "to_user_id", null: false
    t.string "status", default: "pending", null: false
    t.datetime "expires_at", null: false
    t.datetime "closed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["from_user_id"], name: "index_map_transfers_on_from_user_id"
    t.index ["map_id"], name: "index_map_transfers_on_map_id"
    t.index ["map_id"], name: "index_map_transfers_one_pending_per_map", unique: true, where: "((status)::text = 'pending'::text)"
    t.index ["to_user_id", "status"], name: "index_map_transfers_on_to_user_id_and_status"
  end

  create_table "map_trials", force: :cascade do |t|
    t.string "token", null: false
    t.string "address"
    t.geometry "center", limit: {:srid=>4326, :type=>"st_point"}, null: false
    t.geometry "boundary", limit: {:srid=>4326, :type=>"multi_polygon"}
    t.jsonb "parcels", default: [], null: false
    t.float "area_m2"
    t.jsonb "reading", default: {}, null: false
    t.bigint "region_id"
    t.bigint "source_publication_id"
    t.bigint "adopted_map_id"
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "origin", default: "direct", null: false
    t.bigint "claimant_id"
    t.index ["adopted_map_id"], name: "index_map_trials_on_adopted_map_id"
    t.index ["claimant_id"], name: "index_map_trials_on_claimant_id"
    t.index ["expires_at"], name: "index_map_trials_on_expires_at"
    t.index ["region_id"], name: "index_map_trials_on_region_id"
    t.index ["source_publication_id"], name: "index_map_trials_on_source_publication_id"
    t.index ["token"], name: "index_map_trials_on_token", unique: true
  end

  create_table "map_variants", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.text "notes"
    t.integer "position", default: 0, null: false
    t.boolean "retained", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "created_by_id"
    t.datetime "deleted_at"
    t.boolean "taken_back", default: false, null: false
    t.index ["created_by_id"], name: "index_map_variants_on_created_by_id"
    t.index ["map_id"], name: "index_map_variants_on_map_id"
    t.index ["map_id"], name: "index_map_variants_one_retained", unique: true, where: "retained"
  end

  create_table "map_visits", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "map_id", null: false
    t.datetime "opened_at", null: false
    t.index ["map_id"], name: "index_map_visits_on_map_id"
    t.index ["user_id", "map_id"], name: "index_map_visits_on_user_id_and_map_id", unique: true
  end

  create_table "maps", force: :cascade do |t|
    t.string "name", null: false
    t.text "description"
    t.bigint "owner_id", null: false
    t.bigint "organization_id"
    t.bigint "region_id", null: false
    t.string "address"
    t.jsonb "parcels", default: [], null: false
    t.geometry "boundary", limit: {:srid=>4326, :type=>"multi_polygon"}
    t.geometry "center", limit: {:srid=>4326, :type=>"st_point"}
    t.integer "zoom"
    t.float "area_m2"
    t.jsonb "project", default: {}, null: false
    t.string "stage", default: "observe", null: false
    t.datetime "archived_at"
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "water_settings", default: {}, null: false
    t.datetime "tasks_seeded_at"
    t.string "phase"
    t.datetime "phase_changed_at"
    t.bigint "lead_id"
    t.date "promised_on"
    t.string "promised_what"
    t.datetime "on_hold_since"
    t.datetime "closed_at"
    t.string "closed_reason"
    t.string "closed_note"
    t.boolean "own_place", default: false, null: false
    t.boolean "shares_planted_palette", default: false, null: false
    t.boolean "accepts_propagation_requests", default: false, null: false
    t.datetime "outlined_at"
    t.datetime "plan_printed_at"
    t.datetime "chat_digest_at"
    t.datetime "first_hour_started_at"
    t.bigint "board_section_id"
    t.boolean "time_shared_with_client", default: false, null: false
    t.datetime "agent_enabled_at"
    t.bigint "agent_enabled_by_id"
    t.string "design_phase_name"
    t.jsonb "budget_overrides", default: {}, null: false
    t.string "risk_keys", array: true
    t.datetime "risks_checked_at"
    t.index ["board_section_id"], name: "index_maps_on_board_section_id"
    t.index ["boundary"], name: "index_maps_on_boundary", using: :gist
    t.index ["lead_id"], name: "index_maps_on_lead_id"
    t.index ["organization_id"], name: "index_maps_on_organization_id"
    t.index ["owner_id"], name: "index_maps_on_owner_id"
    t.index ["region_id"], name: "index_maps_on_region_id"
    t.index ["shares_planted_palette"], name: "index_maps_on_shares_planted_palette", where: "shares_planted_palette"
  end

  create_table "mcp_uploads", force: :cascade do |t|
    t.bigint "blob_id", null: false
    t.bigint "map_id", null: false
    t.bigint "user_id", null: false
    t.string "kind", null: false
    t.datetime "attached_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "part_size"
    t.jsonb "photo_params"
    t.bigint "map_photo_id"
    t.string "failure"
    t.bigint "map_document_id"
    t.index ["blob_id"], name: "index_mcp_uploads_on_blob_id", unique: true
    t.index ["created_at"], name: "index_mcp_uploads_unattached", where: "(attached_at IS NULL)"
    t.index ["map_id"], name: "index_mcp_uploads_on_map_id"
    t.index ["user_id"], name: "index_mcp_uploads_on_user_id"
  end

  create_table "oauth_access_tokens", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "oauth_client_id", null: false
    t.bigint "oauth_grant_id"
    t.string "token_digest", null: false
    t.string "refresh_token_digest"
    t.string "scopes", null: false
    t.string "resource"
    t.datetime "expires_at", null: false
    t.datetime "refresh_expires_at"
    t.datetime "revoked_at"
    t.datetime "last_used_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["oauth_client_id"], name: "index_oauth_access_tokens_on_oauth_client_id"
    t.index ["oauth_grant_id"], name: "index_oauth_access_tokens_on_oauth_grant_id"
    t.index ["refresh_token_digest"], name: "index_oauth_access_tokens_on_refresh_token_digest", unique: true
    t.index ["token_digest"], name: "index_oauth_access_tokens_on_token_digest", unique: true
    t.index ["user_id", "oauth_client_id"], name: "index_oauth_access_tokens_on_user_id_and_oauth_client_id"
    t.index ["user_id"], name: "index_oauth_access_tokens_on_user_id"
  end

  create_table "oauth_clients", force: :cascade do |t|
    t.string "client_id", null: false
    t.string "client_secret_digest"
    t.string "name", null: false
    t.jsonb "redirect_uris", default: [], null: false
    t.string "token_endpoint_auth_method", default: "none", null: false
    t.jsonb "grant_types", default: ["authorization_code", "refresh_token"], null: false
    t.jsonb "metadata", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["client_id"], name: "index_oauth_clients_on_client_id", unique: true
  end

  create_table "oauth_grants", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "oauth_client_id", null: false
    t.string "code_digest", null: false
    t.string "redirect_uri", null: false
    t.string "code_challenge", null: false
    t.string "code_challenge_method", default: "S256", null: false
    t.string "scopes", null: false
    t.string "resource"
    t.datetime "expires_at", null: false
    t.datetime "used_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["code_digest"], name: "index_oauth_grants_on_code_digest", unique: true
    t.index ["oauth_client_id"], name: "index_oauth_grants_on_oauth_client_id"
    t.index ["user_id"], name: "index_oauth_grants_on_user_id"
  end

  create_table "observed_climates", force: :cascade do |t|
    t.decimal "cell_lat", precision: 4, scale: 1, null: false
    t.decimal "cell_lng", precision: 4, scale: 1, null: false
    t.integer "first_year", null: false
    t.integer "last_year", null: false
    t.string "status", default: "pending", null: false
    t.string "job_id"
    t.integer "attempts", default: 0, null: false
    t.jsonb "indicators", default: {}, null: false
    t.string "error"
    t.datetime "submitted_at"
    t.datetime "computed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["cell_lat", "cell_lng", "first_year", "last_year"], name: "index_observed_climates_on_cell_and_period", unique: true
  end

  create_table "offer_templates", force: :cascade do |t|
    t.string "owner_type", null: false
    t.bigint "owner_id", null: false
    t.string "name", null: false
    t.string "client_types", default: [], null: false, array: true
    t.jsonb "data", default: {}, null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["owner_type", "owner_id"], name: "index_offer_templates_on_owner"
  end

  create_table "offer_versions", force: :cascade do |t|
    t.bigint "offer_id", null: false
    t.integer "number", null: false
    t.string "status", default: "saved", null: false
    t.string "note"
    t.jsonb "inputs", default: {}, null: false
    t.jsonb "measures", default: {}, null: false
    t.jsonb "result", default: {}, null: false
    t.jsonb "pricing", default: {}, null: false
    t.string "pricing_name"
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "formulas", default: [], null: false
    t.index ["created_by_id"], name: "index_offer_versions_on_created_by_id"
    t.index ["offer_id", "number"], name: "index_offer_versions_on_offer_id_and_number", unique: true
    t.index ["offer_id"], name: "index_offer_versions_on_offer_id"
  end

  create_table "offers", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "offer_template_id"
    t.jsonb "inputs", default: {}, null: false
    t.integer "lock_version", default: 0, null: false
    t.bigint "updated_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "formulas", default: [], null: false
    t.index ["map_id"], name: "index_offers_on_map_id", unique: true
    t.index ["offer_template_id"], name: "index_offers_on_offer_template_id"
    t.index ["updated_by_id"], name: "index_offers_on_updated_by_id"
  end

  create_table "organization_invitations", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.citext "email_address", null: false
    t.string "role", default: "member", null: false
    t.string "token", null: false
    t.bigint "invited_by_id", null: false
    t.datetime "accepted_at"
    t.datetime "expires_at"
    t.datetime "last_sent_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["invited_by_id"], name: "index_organization_invitations_on_invited_by_id"
    t.index ["organization_id"], name: "index_organization_invitations_on_organization_id"
    t.index ["token"], name: "index_organization_invitations_on_token", unique: true
  end

  create_table "organization_memberships", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "user_id", null: false
    t.string "role", default: "member", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "board_opened_at"
    t.integer "weekly_minutes"
    t.datetime "hub_seen_at"
    t.index ["organization_id", "user_id"], name: "index_organization_memberships_on_organization_id_and_user_id", unique: true
    t.index ["organization_id"], name: "index_organization_memberships_on_organization_id"
    t.index ["user_id"], name: "index_organization_memberships_on_user_id"
  end

  create_table "organizations", force: :cascade do |t|
    t.string "name", null: false
    t.string "slug", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "billing_user_id"
    t.jsonb "document_theme", default: {}, null: false
    t.jsonb "document_theme_draft"
    t.datetime "territory_module_granted_at"
    t.datetime "agents_module_granted_at"
    t.string "agent_provider", default: "anthropic", null: false
    t.text "agent_api_key"
    t.string "agent_api_key_hint"
    t.integer "agent_monthly_budget_cents", default: 2000, null: false
    t.boolean "internships_open", default: false, null: false
    t.text "internships_intro"
    t.index ["billing_user_id"], name: "index_organizations_on_billing_user_id"
    t.index ["slug"], name: "index_organizations_on_slug", unique: true
  end

  create_table "palette_items", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "species_id", null: false
    t.bigint "variety_id"
    t.string "strata"
    t.string "role"
    t.text "notes"
    t.integer "target_count"
    t.integer "position", default: 0, null: false
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "status", default: "active", null: false
    t.string "source", default: "human", null: false
    t.text "rationale"
    t.decimal "unit_price", precision: 10, scale: 2
    t.string "supplier"
    t.string "size"
    t.string "variety_name"
    t.index ["created_by_id"], name: "index_palette_items_on_created_by_id"
    t.index ["map_id", "species_id"], name: "index_palette_items_unique_species", unique: true, where: "((variety_id IS NULL) AND (variety_name IS NULL))"
    t.index ["map_id", "variety_id"], name: "index_palette_items_unique_variety", unique: true, where: "(variety_id IS NOT NULL)"
    t.index ["map_id"], name: "index_palette_items_on_map_id"
    t.index ["species_id"], name: "index_palette_items_on_species_id"
    t.index ["variety_id"], name: "index_palette_items_on_variety_id"
  end

  create_table "patch_items", force: :cascade do |t|
    t.bigint "map_feature_id", null: false
    t.bigint "map_id", null: false
    t.bigint "species_id", null: false
    t.bigint "variety_id"
    t.string "strata"
    t.decimal "density", precision: 8, scale: 3
    t.integer "count"
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_feature_id", "species_id"], name: "index_patch_items_unique_species", unique: true, where: "(variety_id IS NULL)"
    t.index ["map_feature_id", "variety_id"], name: "index_patch_items_unique_variety", unique: true, where: "(variety_id IS NOT NULL)"
    t.index ["map_feature_id"], name: "index_patch_items_on_map_feature_id"
    t.index ["map_id"], name: "index_patch_items_on_map_id"
    t.index ["species_id"], name: "index_patch_items_on_species_id"
    t.index ["variety_id"], name: "index_patch_items_on_variety_id"
  end

  create_table "photo_albums", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.text "description"
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_photo_albums_on_map_id"
  end

  create_table "photo_renderings", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "map_photo_id", null: false
    t.bigint "photo_sketch_id"
    t.bigint "requested_by_id"
    t.bigint "result_photo_id"
    t.string "style", null: false
    t.text "instructions"
    t.string "status", default: "queued", null: false
    t.string "task_id"
    t.string "error_code"
    t.datetime "submitted_at"
    t.datetime "finished_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id"], name: "index_photo_renderings_on_map_id"
    t.index ["map_photo_id"], name: "index_photo_renderings_on_map_photo_id"
    t.index ["photo_sketch_id"], name: "index_photo_renderings_on_photo_sketch_id"
    t.index ["requested_by_id"], name: "index_photo_renderings_on_requested_by_id"
    t.index ["result_photo_id"], name: "index_photo_renderings_on_result_photo_id"
  end

  create_table "photo_sketches", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "map_photo_id", null: false
    t.bigint "created_by_id"
    t.string "name", null: false
    t.jsonb "strokes", default: [], null: false
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_photo_sketches_on_created_by_id"
    t.index ["map_id"], name: "index_photo_sketches_on_map_id"
    t.index ["map_photo_id"], name: "index_photo_sketches_on_map_photo_id"
  end

  create_table "plan_grants", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "plan_key", null: false
    t.datetime "starts_at", null: false
    t.datetime "ends_at", null: false
    t.datetime "revoked_at"
    t.text "notes"
    t.bigint "invoice_request_id"
    t.bigint "granted_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["granted_by_id"], name: "index_plan_grants_on_granted_by_id"
    t.index ["invoice_request_id"], name: "index_plan_grants_on_invoice_request_id", unique: true
    t.index ["user_id", "ends_at"], name: "index_plan_grants_on_user_id_and_ends_at"
    t.index ["user_id"], name: "index_plan_grants_on_user_id"
  end

  create_table "plan_images", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "created_by_id"
    t.string "name", null: false
    t.float "center_lng", null: false
    t.float "center_lat", null: false
    t.float "width_m", null: false
    t.float "rotation", default: 0.0, null: false
    t.float "aspect", default: 1.0, null: false
    t.float "opacity", default: 0.7, null: false
    t.boolean "visible", default: true, null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_plan_images_on_created_by_id"
    t.index ["map_id"], name: "index_plan_images_on_map_id"
  end

  create_table "plan_purchases", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "plan_key", null: false
    t.string "status", default: "paid", null: false
    t.datetime "starts_at", null: false
    t.datetime "expires_at"
    t.string "stripe_checkout_session_id", null: false
    t.string "stripe_payment_intent_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["stripe_checkout_session_id"], name: "index_plan_purchases_on_stripe_checkout_session_id", unique: true
    t.index ["stripe_payment_intent_id"], name: "index_plan_purchases_on_stripe_payment_intent_id"
    t.index ["user_id", "plan_key", "status", "expires_at"], name: "index_plan_purchases_on_user_plan_status_expiry"
    t.index ["user_id"], name: "index_plan_purchases_on_user_id"
  end

  create_table "plan_subscriptions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "plan_key", null: false
    t.string "status", null: false
    t.string "stripe_subscription_id", null: false
    t.string "stripe_customer_id"
    t.string "stripe_price_id"
    t.datetime "current_period_start"
    t.datetime "current_period_end"
    t.boolean "cancel_at_period_end", default: false, null: false
    t.datetime "canceled_at"
    t.datetime "ended_at"
    t.datetime "past_due_since"
    t.datetime "synced_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "renewal_reminded_for"
    t.index ["stripe_subscription_id"], name: "index_plan_subscriptions_on_stripe_subscription_id", unique: true
    t.index ["user_id"], name: "index_plan_subscriptions_on_user_id"
  end

  create_table "plant_common_names", force: :cascade do |t|
    t.string "nameable_type", null: false
    t.bigint "nameable_id", null: false
    t.string "language", default: "fr", null: false
    t.string "name", null: false
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "nameable_type, nameable_id, language, lower((name)::text)", name: "index_plant_common_names_uniqueness", unique: true
    t.index ["nameable_type", "nameable_id"], name: "index_plant_common_names_on_nameable"
  end

  create_table "plant_corrections", force: :cascade do |t|
    t.bigint "species_id", null: false
    t.bigint "user_id", null: false
    t.string "field", null: false
    t.jsonb "current_value"
    t.jsonb "proposed_value"
    t.text "note"
    t.string "source_url"
    t.string "origin", default: "web", null: false
    t.string "status", default: "pending", null: false
    t.bigint "reviewed_by_id"
    t.datetime "reviewed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["reviewed_by_id"], name: "index_plant_corrections_on_reviewed_by_id"
    t.index ["species_id"], name: "index_plant_corrections_on_species_id"
    t.index ["status"], name: "index_plant_corrections_on_status"
    t.index ["user_id"], name: "index_plant_corrections_on_user_id"
  end

  create_table "plant_field_sources", force: :cascade do |t|
    t.string "record_type", null: false
    t.bigint "record_id", null: false
    t.string "field", null: false
    t.string "source", null: false
    t.string "upstream_source"
    t.string "license"
    t.string "url"
    t.string "status", default: "to_verify", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "cross_checked_with"
    t.text "excerpt"
    t.index ["record_type", "record_id", "field"], name: "index_plant_field_sources_uniqueness", unique: true
    t.index ["source"], name: "index_plant_field_sources_on_source"
  end

  create_table "plant_genera", force: :cascade do |t|
    t.string "latin_name", null: false
    t.string "common_name"
    t.integer "terranova_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "lower((latin_name)::text)", name: "index_plant_genera_on_lower_latin_name", unique: true
    t.index ["terranova_id"], name: "index_plant_genera_on_terranova_id", unique: true
  end

  create_table "plant_harvests", force: :cascade do |t|
    t.bigint "map_feature_id", null: false
    t.bigint "map_id", null: false
    t.bigint "species_id"
    t.bigint "variety_id"
    t.bigint "user_id"
    t.date "noted_on", null: false
    t.string "stage", null: false
    t.string "amount"
    t.decimal "quantity_kg", precision: 8, scale: 1
    t.string "uses", default: [], null: false, array: true
    t.text "note"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_feature_id", "noted_on"], name: "index_plant_harvests_on_map_feature_id_and_noted_on"
    t.index ["map_feature_id"], name: "index_plant_harvests_on_map_feature_id"
    t.index ["map_id", "noted_on"], name: "index_plant_harvests_on_map_id_and_noted_on"
    t.index ["map_id"], name: "index_plant_harvests_on_map_id"
    t.index ["species_id"], name: "index_plant_harvests_on_species_id"
    t.index ["user_id"], name: "index_plant_harvests_on_user_id"
    t.index ["variety_id"], name: "index_plant_harvests_on_variety_id"
  end

  create_table "plant_observations", force: :cascade do |t|
    t.bigint "map_feature_id", null: false
    t.bigint "map_id", null: false
    t.bigint "species_id"
    t.bigint "variety_id"
    t.bigint "user_id"
    t.date "observed_on", null: false
    t.string "survival"
    t.integer "vigor"
    t.text "note"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "kind", default: "follow_up", null: false
    t.index ["map_feature_id", "observed_on"], name: "index_plant_observations_on_map_feature_id_and_observed_on"
    t.index ["map_feature_id"], name: "index_plant_observations_on_map_feature_id"
    t.index ["map_id"], name: "index_plant_observations_on_map_id"
    t.index ["species_id"], name: "index_plant_observations_on_species_id"
    t.index ["user_id"], name: "index_plant_observations_on_user_id"
    t.index ["variety_id"], name: "index_plant_observations_on_variety_id"
  end

  create_table "plant_palette_views", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.jsonb "settings", default: {}, null: false
    t.integer "position", default: 0, null: false
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_plant_palette_views_on_created_by_id"
    t.index ["map_id"], name: "index_plant_palette_views_on_map_id"
  end

  create_table "plant_photos", force: :cascade do |t|
    t.bigint "species_id", null: false
    t.integer "position", default: 0, null: false
    t.string "source", default: "wikimedia_commons", null: false
    t.string "file_title", null: false
    t.string "author"
    t.string "license", null: false
    t.string "license_url"
    t.string "page_url", null: false
    t.integer "width"
    t.integer "height"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "part"
    t.boolean "hidden", default: false, null: false
    t.index ["species_id", "file_title"], name: "index_plant_photos_on_species_id_and_file_title", unique: true
    t.index ["species_id"], name: "index_plant_photos_on_species_id"
  end

  create_table "plant_reviews", force: :cascade do |t|
    t.bigint "species_id"
    t.bigint "user_id"
    t.string "latin_name", null: false
    t.datetime "lot_at"
    t.datetime "touched_at"
    t.jsonb "decisions", default: {}, null: false
    t.text "question"
    t.bigint "asked_by_id"
    t.datetime "asked_at"
    t.text "answer"
    t.bigint "answered_by_id"
    t.datetime "answered_at"
    t.string "outcome"
    t.datetime "finished_at"
    t.jsonb "before"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["answered_by_id"], name: "index_plant_reviews_on_answered_by_id"
    t.index ["asked_by_id"], name: "index_plant_reviews_on_asked_by_id"
    t.index ["species_id"], name: "index_plant_reviews_on_species_id"
    t.index ["species_id"], name: "index_plant_reviews_open_per_species", unique: true, where: "(finished_at IS NULL)"
    t.index ["user_id", "lot_at"], name: "index_plant_reviews_on_user_id_and_lot_at"
    t.index ["user_id"], name: "index_plant_reviews_on_user_id"
  end

  create_table "plant_species", force: :cascade do |t|
    t.string "latin_name", null: false
    t.bigint "genus_id"
    t.string "plant_type"
    t.string "strata"
    t.string "foliage_type"
    t.string "life_cycle"
    t.string "growth_rate"
    t.string "root_system"
    t.string "fertility"
    t.decimal "height_min_m", precision: 6, scale: 2
    t.decimal "height_max_m", precision: 6, scale: 2
    t.decimal "spread_min_m", precision: 6, scale: 2
    t.decimal "spread_max_m", precision: 6, scale: 2
    t.integer "hardiness_zone"
    t.decimal "min_temperature_c", precision: 4, scale: 1
    t.string "exposures", default: [], null: false, array: true
    t.string "soil_moisture", default: [], null: false, array: true
    t.string "soil_types", default: [], null: false, array: true
    t.string "soil_ph", default: [], null: false, array: true
    t.string "soil_richness"
    t.integer "watering_need"
    t.integer "edible_rating"
    t.integer "medicinal_rating"
    t.string "edible_parts", default: [], null: false, array: true
    t.string "eco_services", default: [], null: false, array: true
    t.integer "flowering_months", default: [], null: false, array: true
    t.integer "fruiting_months", default: [], null: false, array: true
    t.integer "harvest_months", default: [], null: false, array: true
    t.integer "pruning_months", default: [], null: false, array: true
    t.string "native_countries", default: [], null: false, array: true
    t.string "invasive_countries", default: [], null: false, array: true
    t.string "toxic_for", default: [], null: false, array: true
    t.integer "maturity_years"
    t.integer "production_start_year"
    t.integer "terranova_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "photo_looked_up_at"
    t.string "review_status", default: "reviewed", null: false
    t.bigint "proposed_by_id"
    t.bigint "proposed_map_id"
    t.bigint "reviewed_by_id"
    t.datetime "reviewed_at"
    t.integer "gbif_key"
    t.string "family"
    t.datetime "values_check_requested_at"
    t.datetime "values_checked_at"
    t.string "values_check_error"
    t.string "crown_form"
    t.string "foliage_tone"
    t.string "leaf_texture"
    t.string "crown_density"
    t.string "flower_color"
    t.string "fruit_color"
    t.string "bark_color"
    t.string "autumn_color"
    t.integer "chill_hours"
    t.integer "growing_degree_days"
    t.index "lower((latin_name)::text)", name: "index_plant_species_on_lower_latin_name", unique: true
    t.index ["eco_services"], name: "index_plant_species_on_eco_services", using: :gin
    t.index ["exposures"], name: "index_plant_species_on_exposures", using: :gin
    t.index ["genus_id"], name: "index_plant_species_on_genus_id"
    t.index ["hardiness_zone"], name: "index_plant_species_on_hardiness_zone"
    t.index ["plant_type"], name: "index_plant_species_on_plant_type"
    t.index ["proposed_by_id"], name: "index_plant_species_on_proposed_by_id"
    t.index ["proposed_map_id"], name: "index_plant_species_on_proposed_map_id"
    t.index ["review_status"], name: "index_plant_species_on_review_status"
    t.index ["reviewed_by_id"], name: "index_plant_species_on_reviewed_by_id"
    t.index ["strata"], name: "index_plant_species_on_strata"
    t.index ["terranova_id"], name: "index_plant_species_on_terranova_id", unique: true
  end

  create_table "plant_value_checks", force: :cascade do |t|
    t.bigint "species_id", null: false
    t.string "field", null: false
    t.string "verdict", null: false
    t.jsonb "source_value"
    t.float "confidence"
    t.string "source"
    t.string "url"
    t.text "excerpt"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "findings", default: [], null: false
    t.index ["species_id", "field"], name: "index_plant_value_checks_on_species_id_and_field", unique: true
  end

  create_table "plant_varieties", force: :cascade do |t|
    t.bigint "species_id", null: false
    t.string "name", null: false
    t.string "fertility"
    t.integer "taste_rating"
    t.string "productivity"
    t.string "ripening"
    t.string "disease_resistance"
    t.integer "maturity_years"
    t.integer "production_start_year"
    t.integer "terranova_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "uses", default: [], null: false, array: true
    t.integer "picking_month"
    t.integer "eating_from_month"
    t.integer "eating_until_month"
    t.integer "chill_hours"
    t.integer "growing_degree_days"
    t.index ["species_id"], name: "index_plant_varieties_on_species_id"
    t.index ["terranova_id"], name: "index_plant_varieties_on_terranova_id", unique: true
  end

  create_table "project_expenses", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id"
    t.date "spent_on", null: false
    t.string "label", null: false
    t.string "supplier"
    t.string "category", null: false
    t.string "phase"
    t.integer "amount_cents", null: false
    t.integer "vat_rate", default: 21, null: false
    t.string "paid_by", null: false
    t.text "note"
    t.string "source", default: "web", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id", "spent_on"], name: "index_project_expenses_on_map_id_and_spent_on"
    t.index ["map_id"], name: "index_project_expenses_on_map_id"
    t.index ["user_id"], name: "index_project_expenses_on_user_id"
  end

  create_table "project_invoices", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id"
    t.string "number", null: false
    t.date "issued_on", null: false
    t.date "paid_on"
    t.integer "services_cents", default: 0, null: false
    t.integer "expenses_cents", default: 0, null: false
    t.integer "plants_cents", default: 0, null: false
    t.integer "implementation_cents", default: 0, null: false
    t.integer "vat_cents", default: 0, null: false
    t.text "note"
    t.string "source", default: "web", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id", "issued_on"], name: "index_project_invoices_on_map_id_and_issued_on"
    t.index ["map_id", "number"], name: "index_project_invoices_on_map_id_and_number", unique: true
    t.index ["map_id"], name: "index_project_invoices_on_map_id"
    t.index ["user_id"], name: "index_project_invoices_on_user_id"
  end

  create_table "project_request_messages", force: :cascade do |t|
    t.bigint "project_request_id", null: false
    t.bigint "author_id"
    t.text "body", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_project_request_messages_on_author_id"
    t.index ["project_request_id", "created_at"], name: "index_project_request_messages_on_request_and_time"
  end

  create_table "project_requests", force: :cascade do |t|
    t.bigint "request_form_id", null: false
    t.bigint "map_id"
    t.bigint "region_id"
    t.string "name", null: false
    t.string "email", null: false
    t.string "phone"
    t.string "address"
    t.jsonb "parcels", default: [], null: false
    t.geometry "boundary", limit: {:srid=>4326, :type=>"multi_polygon"}
    t.geometry "center", limit: {:srid=>4326, :type=>"st_point"}
    t.float "area_m2"
    t.string "status", default: "new", null: false
    t.jsonb "answers", default: {}, null: false
    t.text "message"
    t.text "team_notes"
    t.datetime "status_changed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "decline_note"
    t.index ["map_id"], name: "index_project_requests_on_map_id"
    t.index ["region_id"], name: "index_project_requests_on_region_id"
    t.index ["request_form_id", "status"], name: "index_project_requests_on_request_form_id_and_status"
    t.index ["request_form_id"], name: "index_project_requests_on_request_form_id"
  end

  create_table "project_sheet_drafts", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "section", null: false
    t.string "field", null: false
    t.jsonb "value", null: false
    t.text "rationale", null: false
    t.bigint "created_by_id"
    t.string "client_name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_project_sheet_drafts_on_created_by_id"
    t.index ["map_id", "section", "field"], name: "index_project_sheet_drafts_on_map_id_and_section_and_field", unique: true
  end

  create_table "project_sheet_links", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "token", null: false
    t.bigint "created_by_id"
    t.datetime "disabled_at"
    t.datetime "opened_at"
    t.datetime "submitted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_project_sheet_links_on_created_by_id"
    t.index ["map_id"], name: "index_project_sheet_links_on_map_id", unique: true
    t.index ["token"], name: "index_project_sheet_links_on_token", unique: true
  end

  create_table "project_sheet_notes", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "section", null: false
    t.text "body", null: false
    t.bigint "updated_by_id"
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_id", "section"], name: "index_project_sheet_notes_on_map_id_and_section", unique: true
    t.index ["updated_by_id"], name: "index_project_sheet_notes_on_updated_by_id"
  end

  create_table "propagation_requests", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "species_id", null: false
    t.bigint "variety_id"
    t.bigint "requester_id", null: false
    t.string "material", null: false
    t.text "message", null: false
    t.string "status", default: "pending", null: false
    t.text "answer"
    t.bigint "answered_by_id"
    t.datetime "answered_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["answered_by_id"], name: "index_propagation_requests_on_answered_by_id"
    t.index ["map_id", "status"], name: "index_propagation_requests_on_map_id_and_status"
    t.index ["map_id"], name: "index_propagation_requests_on_map_id"
    t.index ["requester_id"], name: "index_propagation_requests_on_requester_id"
    t.index ["species_id"], name: "index_propagation_requests_on_species_id"
    t.index ["variety_id"], name: "index_propagation_requests_on_variety_id"
  end

  create_table "push_devices", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "token", null: false
    t.string "platform"
    t.datetime "last_seen_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["token"], name: "index_push_devices_on_token", unique: true
    t.index ["user_id"], name: "index_push_devices_on_user_id"
  end

  create_table "region_layers", force: :cascade do |t|
    t.bigint "region_id", null: false
    t.string "key", null: false
    t.string "name", null: false
    t.string "group_name"
    t.string "category", default: "overlay", null: false
    t.string "kind", default: "wms", null: false
    t.string "url", null: false
    t.string "layers"
    t.string "identify_url"
    t.string "legend_url"
    t.string "attribution"
    t.float "opacity", default: 0.7, null: false
    t.integer "min_zoom"
    t.integer "max_zoom"
    t.integer "position", default: 0, null: false
    t.boolean "enabled", default: true, null: false
    t.boolean "proxied", default: true, null: false
    t.jsonb "options", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.text "description"
    t.index ["region_id", "key"], name: "index_region_layers_on_region_id_and_key", unique: true
    t.index ["region_id"], name: "index_region_layers_on_region_id"
  end

  create_table "regions", force: :cascade do |t|
    t.string "key", null: false
    t.string "name", null: false
    t.string "country_code", null: false
    t.string "locale", default: "fr", null: false
    t.boolean "active", default: true, null: false
    t.geometry "bounds", limit: {:srid=>4326, :type=>"st_polygon"}
    t.geometry "center", limit: {:srid=>4326, :type=>"st_point"}
    t.integer "default_zoom", default: 8, null: false
    t.jsonb "settings", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.geometry "outline", limit: {:srid=>4326, :type=>"multi_polygon"}
    t.bigint "parent_id"
    t.index ["key"], name: "index_regions_on_key", unique: true
    t.index ["outline"], name: "index_regions_on_outline", using: :gist
    t.index ["parent_id"], name: "index_regions_on_parent_id"
  end

  create_table "release_note_likes", force: :cascade do |t|
    t.bigint "release_note_id", null: false
    t.bigint "user_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["release_note_id", "user_id"], name: "index_release_note_likes_on_release_note_id_and_user_id", unique: true
    t.index ["release_note_id"], name: "index_release_note_likes_on_release_note_id"
    t.index ["user_id"], name: "index_release_note_likes_on_user_id"
  end

  create_table "release_notes", force: :cascade do |t|
    t.string "key"
    t.string "title", null: false
    t.text "body", null: false
    t.date "published_on", null: false
    t.datetime "published_at"
    t.string "link_path"
    t.string "link_label"
    t.string "screenshot_alt"
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_release_notes_on_created_by_id"
    t.index ["key"], name: "index_release_notes_on_key", unique: true, where: "(key IS NOT NULL)"
    t.index ["published_at", "published_on"], name: "index_release_notes_on_published_at_and_published_on"
  end

  create_table "request_forms", force: :cascade do |t|
    t.string "owner_type", null: false
    t.bigint "owner_id", null: false
    t.string "slug", null: false
    t.boolean "active", default: true, null: false
    t.text "intro"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["owner_type", "owner_id"], name: "index_request_forms_on_owner", unique: true
    t.index ["slug"], name: "index_request_forms_on_slug", unique: true
  end

  create_table "season_step_people", force: :cascade do |t|
    t.bigint "task_id", null: false
    t.bigint "user_id", null: false
    t.integer "minutes", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["task_id", "user_id"], name: "index_season_step_people_on_task_id_and_user_id", unique: true
    t.index ["user_id"], name: "index_season_step_people_on_user_id"
  end

  create_table "service_requests", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id", null: false
    t.string "kind", null: false
    t.string "status", default: "new", null: false
    t.jsonb "payload", default: {}, null: false
    t.jsonb "snapshot", default: {}, null: false
    t.boolean "contact_consent", default: false, null: false
    t.datetime "consented_at"
    t.bigint "handled_by_id"
    t.text "admin_notes"
    t.datetime "contacted_at"
    t.datetime "closed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["handled_by_id"], name: "index_service_requests_on_handled_by_id"
    t.index ["kind"], name: "index_service_requests_on_kind"
    t.index ["map_id"], name: "index_service_requests_on_map_id"
    t.index ["status", "created_at"], name: "index_service_requests_on_status_and_created_at"
    t.index ["user_id"], name: "index_service_requests_on_user_id"
  end

  create_table "session_replays", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "replay_id", null: false
    t.string "path"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id", "replay_id"], name: "index_session_replays_on_user_id_and_replay_id", unique: true
    t.index ["user_id"], name: "index_session_replays_on_user_id"
  end

  create_table "sessions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "ip_address"
    t.string "user_agent"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "impersonator_id"
    t.index ["impersonator_id"], name: "index_sessions_on_impersonator_id"
    t.index ["user_id"], name: "index_sessions_on_user_id"
  end

  create_table "site_visits", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id"
    t.string "key", null: false
    t.datetime "started_at", null: false
    t.datetime "ended_at"
    t.bigint "map_document_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "audio_document_id"
    t.integer "audio_seconds"
    t.geometry "track", limit: {:srid=>4326, :type=>"line_string"}
    t.integer "track_m"
    t.index ["audio_document_id"], name: "index_site_visits_on_audio_document_id"
    t.index ["map_document_id"], name: "index_site_visits_on_map_document_id"
    t.index ["map_id", "key"], name: "index_site_visits_on_map_id_and_key", unique: true
    t.index ["map_id", "started_at"], name: "index_site_visits_on_map_id_and_started_at"
    t.index ["user_id"], name: "index_site_visits_on_user_id"
  end

  create_table "sketch_layers", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "created_by_id"
    t.string "name", null: false
    t.integer "position", default: 0, null: false
    t.float "opacity", default: 1.0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_sketch_layers_on_created_by_id"
    t.index ["map_id"], name: "index_sketch_layers_on_map_id"
  end

  create_table "soil_samples", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "created_by_id"
    t.string "label", null: false
    t.geometry "location", limit: {:srid=>4326, :type=>"st_point"}
    t.integer "depth_from_cm", default: 0, null: false
    t.integer "depth_to_cm", default: 20, null: false
    t.string "status", default: "planned", null: false
    t.string "source", default: "human", null: false
    t.date "sampled_on"
    t.string "lab"
    t.string "lab_reference"
    t.jsonb "results", default: {}, null: false
    t.text "notes"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "other_results", default: [], null: false
    t.jsonb "results_draft"
    t.boolean "in_deliverable", default: false, null: false
    t.index ["created_by_id"], name: "index_soil_samples_on_created_by_id"
    t.index ["location"], name: "index_soil_samples_on_location", using: :gist
    t.index ["map_id", "label"], name: "index_soil_samples_on_map_id_and_label"
    t.index ["map_id"], name: "index_soil_samples_on_map_id"
  end

  create_table "storage_readings", force: :cascade do |t|
    t.bigint "map_feature_id", null: false
    t.bigint "map_id", null: false
    t.bigint "user_id"
    t.date "measured_on", null: false
    t.decimal "temperature_c", precision: 4, scale: 1
    t.decimal "temperature_min_c", precision: 4, scale: 1
    t.decimal "temperature_max_c", precision: 4, scale: 1
    t.integer "humidity_pct"
    t.text "note"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["map_feature_id", "measured_on"], name: "index_storage_readings_on_map_feature_id_and_measured_on"
    t.index ["map_feature_id"], name: "index_storage_readings_on_map_feature_id"
    t.index ["map_id", "measured_on"], name: "index_storage_readings_on_map_id_and_measured_on"
    t.index ["map_id"], name: "index_storage_readings_on_map_id"
    t.index ["user_id"], name: "index_storage_readings_on_user_id"
  end

  create_table "stripe_events", force: :cascade do |t|
    t.string "stripe_event_id", null: false
    t.string "event_type", null: false
    t.boolean "livemode", default: true, null: false
    t.jsonb "payload", default: {}, null: false
    t.datetime "processed_at"
    t.integer "attempts", default: 0, null: false
    t.text "error"
    t.string "note"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_at"], name: "index_stripe_events_on_created_at"
    t.index ["event_type"], name: "index_stripe_events_on_event_type"
    t.index ["stripe_event_id"], name: "index_stripe_events_on_stripe_event_id", unique: true
  end

  create_table "task_features", force: :cascade do |t|
    t.bigint "task_id", null: false
    t.bigint "map_feature_id", null: false
    t.datetime "created_at", null: false
    t.index ["map_feature_id"], name: "index_task_features_on_map_feature_id"
    t.index ["task_id", "map_feature_id"], name: "index_task_features_on_task_id_and_map_feature_id", unique: true
  end

  create_table "task_lists", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.string "key"
    t.integer "position", default: 0, null: false
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_task_lists_on_created_by_id"
    t.index ["map_id"], name: "index_task_lists_on_map_id"
  end

  create_table "tasks", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "task_list_id", null: false
    t.string "title", null: false
    t.text "notes"
    t.string "key"
    t.integer "position", default: 0, null: false
    t.bigint "assignee_id"
    t.date "due_on"
    t.datetime "completed_at"
    t.bigint "completed_by_id"
    t.string "tags", default: [], null: false, array: true
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.date "starts_on"
    t.string "step_kind"
    t.citext "invitee_email"
    t.boolean "forecast", default: false, null: false
    t.bigint "agent_id"
    t.bigint "comment_id"
    t.integer "invoice_cents"
    t.bigint "project_invoice_id"
    t.index ["agent_id"], name: "index_tasks_on_agent_id"
    t.index ["assignee_id", "completed_at"], name: "index_tasks_on_assignee_id_and_completed_at"
    t.index ["assignee_id"], name: "index_tasks_on_assignee_id"
    t.index ["comment_id"], name: "index_tasks_on_comment_id", unique: true
    t.index ["completed_by_id"], name: "index_tasks_on_completed_by_id"
    t.index ["created_by_id"], name: "index_tasks_on_created_by_id"
    t.index ["invitee_email"], name: "index_tasks_on_invitee_email", where: "(invitee_email IS NOT NULL)"
    t.index ["map_id"], name: "index_tasks_on_map_id"
    t.index ["project_invoice_id"], name: "index_tasks_on_project_invoice_id"
    t.index ["task_list_id", "position"], name: "index_tasks_on_task_list_id_and_position"
    t.index ["task_list_id"], name: "index_tasks_on_task_list_id"
  end

  create_table "team_agents", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.text "instructions"
    t.boolean "active", default: true, null: false
    t.bigint "created_by_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_team_agents_on_created_by_id"
    t.index ["organization_id"], name: "index_team_agents_on_organization_id", unique: true
  end

  create_table "team_channel_members", force: :cascade do |t|
    t.bigint "team_channel_id", null: false
    t.bigint "user_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["team_channel_id", "user_id"], name: "index_team_channel_members_on_team_channel_id_and_user_id", unique: true
    t.index ["user_id"], name: "index_team_channel_members_on_user_id"
  end

  create_table "team_channels", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "created_by_id"
    t.string "name", null: false
    t.boolean "general", default: false, null: false
    t.boolean "restricted", default: false, null: false
    t.datetime "archived_at"
    t.datetime "chat_digest_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_team_channels_on_created_by_id"
    t.index ["organization_id"], name: "index_team_channels_on_organization_id"
    t.index ["organization_id"], name: "index_team_channels_one_general", unique: true, where: "general"
  end

  create_table "team_messages", force: :cascade do |t|
    t.bigint "team_channel_id", null: false
    t.bigint "author_id", null: false
    t.text "body", null: false
    t.bigint "mentioned_user_ids", default: [], null: false, array: true
    t.bigint "applauded_by_ids", default: [], null: false, array: true
    t.datetime "edited_at"
    t.datetime "deleted_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "parent_id"
    t.integer "voice_seconds"
    t.integer "voice_peaks", default: [], null: false, array: true
    t.index ["author_id"], name: "index_team_messages_on_author_id"
    t.index ["parent_id"], name: "index_team_messages_on_parent_id", where: "(parent_id IS NOT NULL)"
    t.index ["team_channel_id", "created_at"], name: "index_team_messages_on_team_channel_id_and_created_at"
  end

  create_table "territories", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.bigint "region_id"
    t.bigint "created_by_id"
    t.string "name", null: false
    t.geometry "boundary", limit: {:srid=>4326, :type=>"multi_polygon"}, null: false
    t.geometry "center", limit: {:srid=>4326, :type=>"st_point"}, null: false
    t.float "area_m2", null: false
    t.jsonb "boundary_source", default: {}, null: false
    t.jsonb "notebook", default: {}, null: false
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["boundary"], name: "index_territories_on_boundary", using: :gist
    t.index ["created_by_id"], name: "index_territories_on_created_by_id"
    t.index ["organization_id"], name: "index_territories_on_organization_id"
    t.index ["region_id"], name: "index_territories_on_region_id"
  end

  create_table "territory_item_updates", force: :cascade do |t|
    t.bigint "territory_id", null: false
    t.bigint "territory_item_id"
    t.string "item_title", null: false
    t.string "batch", null: false
    t.jsonb "proposed_changes", default: {}, null: false
    t.text "rationale", null: false
    t.string "status", default: "pending", null: false
    t.string "client_name"
    t.bigint "created_by_id"
    t.bigint "reviewed_by_id"
    t.datetime "reviewed_at"
    t.jsonb "applied_changes"
    t.jsonb "previous_values"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_territory_item_updates_on_created_by_id"
    t.index ["reviewed_by_id"], name: "index_territory_item_updates_on_reviewed_by_id"
    t.index ["territory_id", "status"], name: "index_territory_item_updates_on_territory_id_and_status"
    t.index ["territory_item_id"], name: "index_territory_item_updates_on_territory_item_id"
    t.index ["territory_item_id"], name: "index_territory_item_updates_one_pending", unique: true, where: "((status)::text = 'pending'::text)"
  end

  create_table "territory_items", force: :cascade do |t|
    t.bigint "territory_id", null: false
    t.string "kind", null: false
    t.string "status", default: "active", null: false
    t.string "source", default: "human", null: false
    t.string "title", null: false
    t.text "body"
    t.text "rationale"
    t.geometry "geometry", limit: {:srid=>4326, :type=>"geometry"}
    t.jsonb "properties", default: {}, null: false
    t.bigint "created_by_id"
    t.bigint "decided_by_id"
    t.datetime "decided_at"
    t.integer "lock_version", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["created_by_id"], name: "index_territory_items_on_created_by_id"
    t.index ["decided_by_id"], name: "index_territory_items_on_decided_by_id"
    t.index ["geometry"], name: "index_territory_items_on_geometry", using: :gist
    t.index ["territory_id", "kind", "status"], name: "index_territory_items_on_territory_id_and_kind_and_status"
  end

  create_table "territory_models", force: :cascade do |t|
    t.bigint "territory_id", null: false
    t.bigint "requested_by_id"
    t.string "status", default: "pending", null: false
    t.string "step"
    t.integer "progress", default: 0, null: false
    t.integer "attempts", default: 0, null: false
    t.text "error"
    t.datetime "queued_at"
    t.datetime "started_at"
    t.datetime "built_at"
    t.jsonb "tile_index", default: {}, null: false
    t.jsonb "metadata", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["requested_by_id"], name: "index_territory_models_on_requested_by_id"
    t.index ["territory_id"], name: "index_territory_models_on_territory_id", unique: true
  end

  create_table "territory_storms", force: :cascade do |t|
    t.bigint "territory_id", null: false
    t.bigint "requested_by_id"
    t.string "storm", null: false
    t.string "scenario", default: "as_is", null: false
    t.string "status", default: "pending", null: false
    t.string "step"
    t.integer "progress", default: 0, null: false
    t.integer "attempts", default: 0, null: false
    t.text "error"
    t.datetime "queued_at"
    t.datetime "started_at"
    t.datetime "built_at"
    t.jsonb "tile_index", default: {}, null: false
    t.jsonb "metadata", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["requested_by_id"], name: "index_territory_storms_on_requested_by_id"
    t.index ["territory_id", "storm", "scenario"], name: "index_territory_storms_on_territory_id_and_storm_and_scenario", unique: true
  end

  create_table "time_entries", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.bigint "user_id", null: false
    t.date "worked_on", null: false
    t.integer "minutes", null: false
    t.string "phase", null: false
    t.boolean "billable", default: true, null: false
    t.string "non_billable_reason"
    t.text "note"
    t.string "bill_to"
    t.decimal "trip_km", precision: 7, scale: 1
    t.string "trip_from"
    t.string "trip_to"
    t.datetime "invoiced_at"
    t.string "invoice_number"
    t.string "source", default: "web", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "external_ref"
    t.string "work_type"
    t.bigint "team_work_type_id"
    t.index ["map_id", "external_ref"], name: "index_time_entries_on_map_id_and_external_ref", unique: true, where: "(external_ref IS NOT NULL)"
    t.index ["map_id", "worked_on"], name: "index_time_entries_on_map_id_and_worked_on"
    t.index ["map_id"], name: "index_time_entries_on_map_id"
    t.index ["team_work_type_id"], name: "index_time_entries_on_team_work_type_id"
    t.index ["user_id", "worked_on"], name: "index_time_entries_on_user_id_and_worked_on"
    t.index ["user_id"], name: "index_time_entries_on_user_id"
  end

  create_table "users", force: :cascade do |t|
    t.citext "email_address", null: false
    t.string "name"
    t.string "avatar_url"
    t.string "google_uid"
    t.boolean "admin", default: false, null: false
    t.string "locale", default: "fr", null: false
    t.datetime "last_signed_in_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "comment_emails", default: true, null: false
    t.datetime "ai_trial_started_at"
    t.datetime "ai_trial_reminded_at"
    t.datetime "tour_seen_at"
    t.datetime "release_notes_seen_at"
    t.string "password_digest"
    t.string "sign_in_code_digest"
    t.datetime "sign_in_code_sent_at"
    t.integer "sign_in_code_attempts", default: 0, null: false
    t.string "account_kind"
    t.boolean "catalogue_reviewer", default: false, null: false
    t.string "apple_uid"
    t.string "vat_number"
    t.bigint "source_publication_id"
    t.boolean "replay_consent"
    t.datetime "replay_consent_at"
    t.jsonb "document_theme", default: {}, null: false
    t.jsonb "document_theme_draft"
    t.boolean "chat_notify_app", default: true, null: false
    t.boolean "chat_notify_push", default: true, null: false
    t.datetime "last_active_at"
    t.boolean "credited_in_catalogue", default: true, null: false
    t.index ["apple_uid"], name: "index_users_on_apple_uid", unique: true
    t.index ["email_address"], name: "index_users_on_email_address", unique: true
    t.index ["google_uid"], name: "index_users_on_google_uid", unique: true
    t.index ["source_publication_id"], name: "index_users_on_source_publication_id"
    t.check_constraint "account_kind::text = ANY (ARRAY['individual'::character varying::text, 'professional'::character varying::text])", name: "users_account_kind_check"
  end

  create_table "water_sources", force: :cascade do |t|
    t.bigint "map_id", null: false
    t.string "name", null: false
    t.boolean "potable", default: false, null: false
    t.text "notes"
    t.integer "position", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "map_id, lower((name)::text)", name: "index_water_sources_on_map_and_name", unique: true
    t.index ["map_id"], name: "index_water_sources_on_map_id"
  end

  create_table "work_types", force: :cascade do |t|
    t.bigint "organization_id", null: false
    t.string "name", null: false
    t.integer "position", default: 0, null: false
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "organization_id, lower((name)::text)", name: "index_work_types_on_organization_and_name", unique: true
    t.index ["organization_id"], name: "index_work_types_on_organization_id"
  end

  add_foreign_key "active_storage_attachments", "active_storage_blobs", column: "blob_id"
  add_foreign_key "active_storage_variant_records", "active_storage_blobs", column: "blob_id"
  add_foreign_key "admin_events", "users", column: "admin_id", on_delete: :nullify
  add_foreign_key "admin_events", "users", column: "target_user_id", on_delete: :nullify
  add_foreign_key "aerial_views", "drone_missions", on_delete: :nullify
  add_foreign_key "aerial_views", "maps"
  add_foreign_key "aerial_views", "mcp_uploads", column: "source_upload_id", on_delete: :nullify
  add_foreign_key "aerial_views", "plan_purchases", on_delete: :nullify
  add_foreign_key "aerial_views", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "agent_runs", "maps", on_delete: :cascade
  add_foreign_key "agent_runs", "organizations", on_delete: :cascade
  add_foreign_key "agent_runs", "team_agents", on_delete: :cascade
  add_foreign_key "agent_runs", "users", column: "requested_by_id", on_delete: :cascade
  add_foreign_key "ai_actions", "maps", on_delete: :cascade
  add_foreign_key "ai_actions", "users", on_delete: :cascade
  add_foreign_key "api_tokens", "users", on_delete: :cascade
  add_foreign_key "applauses", "comments"
  add_foreign_key "applauses", "users"
  add_foreign_key "billing_accounts", "users"
  add_foreign_key "billing_notices", "plan_grants"
  add_foreign_key "billing_notices", "plan_purchases"
  add_foreign_key "billing_payments", "invoice_requests"
  add_foreign_key "billing_payments", "plan_purchases"
  add_foreign_key "billing_payments", "plan_subscriptions"
  add_foreign_key "billing_payments", "users"
  add_foreign_key "billit_documents", "billing_payments"
  add_foreign_key "bioindicator_observations", "map_photos", on_delete: :nullify
  add_foreign_key "bioindicator_observations", "maps"
  add_foreign_key "bioindicator_observations", "users", column: "observed_by_id", on_delete: :nullify
  add_foreign_key "board_sections", "organizations", on_delete: :cascade
  add_foreign_key "client_channels", "maps", on_delete: :cascade
  add_foreign_key "client_guests", "client_channels", on_delete: :cascade
  add_foreign_key "client_guests", "users", column: "invited_by_id", on_delete: :nullify
  add_foreign_key "client_messages", "client_channels", on_delete: :cascade
  add_foreign_key "client_messages", "client_guests"
  add_foreign_key "client_messages", "client_messages", column: "parent_id", on_delete: :nullify
  add_foreign_key "client_messages", "map_documents", on_delete: :nullify
  add_foreign_key "client_messages", "map_photos", on_delete: :nullify
  add_foreign_key "client_messages", "users", column: "author_id"
  add_foreign_key "client_walk_editions", "client_walks", on_delete: :cascade
  add_foreign_key "client_walks", "maps", on_delete: :cascade
  add_foreign_key "comment_reads", "users"
  add_foreign_key "comment_subscriptions", "users"
  add_foreign_key "comments", "comments", column: "parent_id", on_delete: :nullify
  add_foreign_key "comments", "map_documents", on_delete: :nullify
  add_foreign_key "comments", "map_photos", on_delete: :nullify
  add_foreign_key "comments", "maps"
  add_foreign_key "comments", "team_agents", column: "agent_id", on_delete: :nullify
  add_foreign_key "comments", "users", column: "author_id"
  add_foreign_key "document_annotations", "map_documents", on_delete: :cascade
  add_foreign_key "document_annotations", "maps"
  add_foreign_key "document_annotations", "users", column: "author_id"
  add_foreign_key "document_annotations", "users", column: "resolved_by_id"
  add_foreign_key "drone_missions", "drone_pilots", on_delete: :restrict
  add_foreign_key "drone_missions", "maps", on_delete: :restrict
  add_foreign_key "drone_missions", "users", column: "client_id", on_delete: :restrict
  add_foreign_key "drone_pilots", "users", column: "reviewed_by_id", on_delete: :nullify
  add_foreign_key "drone_pilots", "users", on_delete: :cascade
  add_foreign_key "external_forms", "form_inboxes"
  add_foreign_key "feature_update_drafts", "map_features", on_delete: :cascade
  add_foreign_key "feature_update_drafts", "maps", on_delete: :cascade
  add_foreign_key "feature_update_drafts", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "feature_update_drafts", "users", column: "reviewed_by_id", on_delete: :nullify
  add_foreign_key "feedbacks", "maps", on_delete: :nullify
  add_foreign_key "feedbacks", "users", column: "handled_by_id", on_delete: :nullify
  add_foreign_key "feedbacks", "users", on_delete: :cascade
  add_foreign_key "financial_plans", "maps"
  add_foreign_key "financial_plans", "users", column: "updated_by_id"
  add_foreign_key "form_inboxes", "organizations"
  add_foreign_key "form_responses", "external_forms"
  add_foreign_key "form_responses", "map_documents", on_delete: :nullify
  add_foreign_key "form_responses", "maps", on_delete: :nullify
  add_foreign_key "frost_alerts", "maps"
  add_foreign_key "frost_alerts", "users"
  add_foreign_key "help_feedbacks", "users", on_delete: :nullify
  add_foreign_key "hub_links", "organizations", on_delete: :cascade
  add_foreign_key "hub_links", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "idempotent_requests", "users", on_delete: :cascade
  add_foreign_key "implementation_phases", "maps", on_delete: :cascade
  add_foreign_key "import_records", "maps", on_delete: :cascade
  add_foreign_key "internship_candidacies", "organizations", on_delete: :cascade
  add_foreign_key "internship_candidacies", "users", on_delete: :cascade
  add_foreign_key "internship_invitations", "organizations", on_delete: :cascade
  add_foreign_key "internship_invitations", "users", column: "invited_by_id", on_delete: :nullify
  add_foreign_key "internship_opportunities", "maps", on_delete: :nullify
  add_foreign_key "internship_opportunities", "organizations", on_delete: :cascade
  add_foreign_key "internship_placements", "internship_candidacies", on_delete: :cascade
  add_foreign_key "internship_placements", "maps", on_delete: :cascade
  add_foreign_key "internship_placements", "users", column: "placed_by_id", on_delete: :nullify
  add_foreign_key "invoice_requests", "users"
  add_foreign_key "invoice_requests", "users", column: "handled_by_id", on_delete: :nullify
  add_foreign_key "map_assignments", "maps", on_delete: :cascade
  add_foreign_key "map_assignments", "users", on_delete: :cascade
  add_foreign_key "map_document_collab_updates", "map_documents", on_delete: :cascade
  add_foreign_key "map_document_versions", "map_documents", on_delete: :cascade
  add_foreign_key "map_document_versions", "maps", on_delete: :cascade
  add_foreign_key "map_document_versions", "users", column: "decided_by_id", on_delete: :nullify
  add_foreign_key "map_document_versions", "users", column: "uploaded_by_id", on_delete: :nullify
  add_foreign_key "map_documents", "map_documents", column: "converted_from_id", on_delete: :nullify
  add_foreign_key "map_documents", "maps"
  add_foreign_key "map_documents", "project_sheet_links", on_delete: :nullify
  add_foreign_key "map_documents", "users", column: "content_edited_by_id", on_delete: :nullify
  add_foreign_key "map_documents", "users", column: "file_replaced_by_id", on_delete: :nullify
  add_foreign_key "map_documents", "users", column: "uploaded_by_id", on_delete: :nullify
  add_foreign_key "map_features", "map_variants", column: "variant_id", on_delete: :nullify
  add_foreign_key "map_features", "maps"
  add_foreign_key "map_features", "users", column: "created_by_id"
  add_foreign_key "map_features", "users", column: "updated_by_id"
  add_foreign_key "map_interventions", "map_documents", on_delete: :nullify
  add_foreign_key "map_interventions", "maps", on_delete: :cascade
  add_foreign_key "map_interventions", "users", column: "closed_by_id", on_delete: :nullify
  add_foreign_key "map_interventions", "users", column: "started_by_id", on_delete: :nullify
  add_foreign_key "map_invitations", "maps"
  add_foreign_key "map_invitations", "users", column: "invited_by_id"
  add_foreign_key "map_memberships", "maps"
  add_foreign_key "map_memberships", "users"
  add_foreign_key "map_memberships", "users", column: "invited_by_id"
  add_foreign_key "map_offline_sites", "maps", on_delete: :cascade
  add_foreign_key "map_offline_sites", "users", column: "requested_by_id", on_delete: :nullify
  add_foreign_key "map_phases", "maps", on_delete: :cascade
  add_foreign_key "map_phases", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "map_photos", "drone_missions", on_delete: :nullify
  add_foreign_key "map_photos", "map_features", on_delete: :nullify
  add_foreign_key "map_photos", "map_photos", column: "derived_from_id", on_delete: :nullify
  add_foreign_key "map_photos", "map_photos", column: "retake_of_id", on_delete: :nullify
  add_foreign_key "map_photos", "maps"
  add_foreign_key "map_photos", "photo_albums", on_delete: :nullify
  add_foreign_key "map_photos", "soil_samples", on_delete: :nullify
  add_foreign_key "map_photos", "users", column: "uploaded_by_id", on_delete: :nullify
  add_foreign_key "map_presentations", "maps", on_delete: :cascade
  add_foreign_key "map_print_views", "map_features", column: "zone_feature_id", on_delete: :nullify
  add_foreign_key "map_print_views", "maps", on_delete: :cascade
  add_foreign_key "map_print_views", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "map_publications", "maps"
  add_foreign_key "map_publications", "users", column: "published_by_id"
  add_foreign_key "map_risk_checks", "maps", on_delete: :cascade
  add_foreign_key "map_risk_checks", "users", on_delete: :nullify
  add_foreign_key "map_share_links", "maps"
  add_foreign_key "map_share_links", "users", column: "created_by_id"
  add_foreign_key "map_terrains", "maps"
  add_foreign_key "map_terrains", "territories", on_delete: :cascade
  add_foreign_key "map_transfers", "maps", on_delete: :cascade
  add_foreign_key "map_transfers", "users", column: "from_user_id", on_delete: :cascade
  add_foreign_key "map_transfers", "users", column: "to_user_id", on_delete: :cascade
  add_foreign_key "map_trials", "map_publications", column: "source_publication_id", on_delete: :nullify
  add_foreign_key "map_trials", "maps", column: "adopted_map_id", on_delete: :nullify
  add_foreign_key "map_trials", "regions"
  add_foreign_key "map_trials", "users", column: "claimant_id", on_delete: :nullify
  add_foreign_key "map_variants", "maps", on_delete: :cascade
  add_foreign_key "map_variants", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "map_visits", "maps", on_delete: :cascade
  add_foreign_key "map_visits", "users", on_delete: :cascade
  add_foreign_key "maps", "board_sections", on_delete: :nullify
  add_foreign_key "maps", "organizations"
  add_foreign_key "maps", "regions"
  add_foreign_key "maps", "users", column: "agent_enabled_by_id", on_delete: :nullify
  add_foreign_key "maps", "users", column: "lead_id", on_delete: :nullify
  add_foreign_key "maps", "users", column: "owner_id"
  add_foreign_key "mcp_uploads", "active_storage_blobs", column: "blob_id", on_delete: :cascade
  add_foreign_key "mcp_uploads", "map_documents", on_delete: :nullify
  add_foreign_key "mcp_uploads", "map_photos", on_delete: :nullify
  add_foreign_key "mcp_uploads", "maps", on_delete: :cascade
  add_foreign_key "mcp_uploads", "users", on_delete: :cascade
  add_foreign_key "oauth_access_tokens", "oauth_clients", on_delete: :cascade
  add_foreign_key "oauth_access_tokens", "oauth_grants", on_delete: :nullify
  add_foreign_key "oauth_access_tokens", "users", on_delete: :cascade
  add_foreign_key "oauth_grants", "oauth_clients", on_delete: :cascade
  add_foreign_key "oauth_grants", "users", on_delete: :cascade
  add_foreign_key "offer_versions", "offers"
  add_foreign_key "offer_versions", "users", column: "created_by_id"
  add_foreign_key "offers", "maps"
  add_foreign_key "offers", "offer_templates", on_delete: :nullify
  add_foreign_key "offers", "users", column: "updated_by_id"
  add_foreign_key "organization_invitations", "organizations"
  add_foreign_key "organization_invitations", "users", column: "invited_by_id"
  add_foreign_key "organization_memberships", "organizations"
  add_foreign_key "organization_memberships", "users"
  add_foreign_key "organizations", "users", column: "billing_user_id", on_delete: :nullify
  add_foreign_key "palette_items", "maps", on_delete: :cascade
  add_foreign_key "palette_items", "plant_species", column: "species_id"
  add_foreign_key "palette_items", "plant_varieties", column: "variety_id"
  add_foreign_key "palette_items", "users", column: "created_by_id"
  add_foreign_key "patch_items", "map_features", on_delete: :cascade
  add_foreign_key "patch_items", "maps", on_delete: :cascade
  add_foreign_key "patch_items", "plant_species", column: "species_id"
  add_foreign_key "patch_items", "plant_varieties", column: "variety_id"
  add_foreign_key "photo_albums", "maps"
  add_foreign_key "photo_renderings", "map_photos", column: "result_photo_id", on_delete: :nullify
  add_foreign_key "photo_renderings", "map_photos", on_delete: :cascade
  add_foreign_key "photo_renderings", "maps", on_delete: :cascade
  add_foreign_key "photo_renderings", "photo_sketches", on_delete: :nullify
  add_foreign_key "photo_renderings", "users", column: "requested_by_id", on_delete: :nullify
  add_foreign_key "photo_sketches", "map_photos", on_delete: :cascade
  add_foreign_key "photo_sketches", "maps", on_delete: :cascade
  add_foreign_key "photo_sketches", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "plan_grants", "invoice_requests"
  add_foreign_key "plan_grants", "users"
  add_foreign_key "plan_grants", "users", column: "granted_by_id", on_delete: :nullify
  add_foreign_key "plan_images", "maps"
  add_foreign_key "plan_images", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "plan_purchases", "users"
  add_foreign_key "plan_subscriptions", "users"
  add_foreign_key "plant_corrections", "plant_species", column: "species_id", on_delete: :cascade
  add_foreign_key "plant_corrections", "users", column: "reviewed_by_id", on_delete: :nullify
  add_foreign_key "plant_corrections", "users", on_delete: :cascade
  add_foreign_key "plant_harvests", "map_features", on_delete: :cascade
  add_foreign_key "plant_harvests", "maps", on_delete: :cascade
  add_foreign_key "plant_harvests", "plant_species", column: "species_id", on_delete: :nullify
  add_foreign_key "plant_harvests", "plant_varieties", column: "variety_id", on_delete: :nullify
  add_foreign_key "plant_harvests", "users", on_delete: :nullify
  add_foreign_key "plant_observations", "map_features", on_delete: :cascade
  add_foreign_key "plant_observations", "maps", on_delete: :cascade
  add_foreign_key "plant_observations", "plant_species", column: "species_id", on_delete: :nullify
  add_foreign_key "plant_observations", "plant_varieties", column: "variety_id", on_delete: :nullify
  add_foreign_key "plant_observations", "users", on_delete: :nullify
  add_foreign_key "plant_palette_views", "maps", on_delete: :cascade
  add_foreign_key "plant_palette_views", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "plant_photos", "plant_species", column: "species_id", on_delete: :cascade
  add_foreign_key "plant_reviews", "plant_species", column: "species_id", on_delete: :nullify
  add_foreign_key "plant_reviews", "users", column: "answered_by_id", on_delete: :nullify
  add_foreign_key "plant_reviews", "users", column: "asked_by_id", on_delete: :nullify
  add_foreign_key "plant_reviews", "users", on_delete: :nullify
  add_foreign_key "plant_species", "maps", column: "proposed_map_id", on_delete: :nullify
  add_foreign_key "plant_species", "plant_genera", column: "genus_id"
  add_foreign_key "plant_species", "users", column: "proposed_by_id", on_delete: :nullify
  add_foreign_key "plant_species", "users", column: "reviewed_by_id", on_delete: :nullify
  add_foreign_key "plant_value_checks", "plant_species", column: "species_id", on_delete: :cascade
  add_foreign_key "plant_varieties", "plant_species", column: "species_id", on_delete: :cascade
  add_foreign_key "project_expenses", "maps", on_delete: :cascade
  add_foreign_key "project_expenses", "users", on_delete: :nullify
  add_foreign_key "project_invoices", "maps", on_delete: :cascade
  add_foreign_key "project_invoices", "users", on_delete: :nullify
  add_foreign_key "project_request_messages", "project_requests", on_delete: :cascade
  add_foreign_key "project_request_messages", "users", column: "author_id", on_delete: :nullify
  add_foreign_key "project_requests", "maps", on_delete: :nullify
  add_foreign_key "project_requests", "regions"
  add_foreign_key "project_requests", "request_forms", on_delete: :cascade
  add_foreign_key "project_sheet_drafts", "maps", on_delete: :cascade
  add_foreign_key "project_sheet_drafts", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "project_sheet_links", "maps", on_delete: :cascade
  add_foreign_key "project_sheet_links", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "project_sheet_notes", "maps", on_delete: :cascade
  add_foreign_key "project_sheet_notes", "users", column: "updated_by_id", on_delete: :nullify
  add_foreign_key "propagation_requests", "maps", on_delete: :cascade
  add_foreign_key "propagation_requests", "plant_species", column: "species_id", on_delete: :cascade
  add_foreign_key "propagation_requests", "plant_varieties", column: "variety_id", on_delete: :nullify
  add_foreign_key "propagation_requests", "users", column: "answered_by_id", on_delete: :nullify
  add_foreign_key "propagation_requests", "users", column: "requester_id", on_delete: :cascade
  add_foreign_key "push_devices", "users", on_delete: :cascade
  add_foreign_key "region_layers", "regions"
  add_foreign_key "regions", "regions", column: "parent_id"
  add_foreign_key "release_note_likes", "release_notes", on_delete: :cascade
  add_foreign_key "release_note_likes", "users", on_delete: :cascade
  add_foreign_key "release_notes", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "season_step_people", "tasks", on_delete: :cascade
  add_foreign_key "season_step_people", "users", on_delete: :cascade
  add_foreign_key "service_requests", "maps"
  add_foreign_key "service_requests", "users"
  add_foreign_key "service_requests", "users", column: "handled_by_id", on_delete: :nullify
  add_foreign_key "session_replays", "users", on_delete: :cascade
  add_foreign_key "sessions", "users"
  add_foreign_key "sessions", "users", column: "impersonator_id", on_delete: :cascade
  add_foreign_key "site_visits", "map_documents", column: "audio_document_id", on_delete: :nullify
  add_foreign_key "site_visits", "map_documents", on_delete: :nullify
  add_foreign_key "site_visits", "maps", on_delete: :cascade
  add_foreign_key "site_visits", "users", on_delete: :nullify
  add_foreign_key "sketch_layers", "maps", on_delete: :cascade
  add_foreign_key "sketch_layers", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "soil_samples", "maps"
  add_foreign_key "soil_samples", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "storage_readings", "map_features", on_delete: :cascade
  add_foreign_key "storage_readings", "maps", on_delete: :cascade
  add_foreign_key "storage_readings", "users", on_delete: :nullify
  add_foreign_key "task_features", "map_features", on_delete: :cascade
  add_foreign_key "task_features", "tasks", on_delete: :cascade
  add_foreign_key "task_lists", "maps", on_delete: :cascade
  add_foreign_key "task_lists", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "tasks", "comments", on_delete: :nullify
  add_foreign_key "tasks", "maps", on_delete: :cascade
  add_foreign_key "tasks", "project_invoices", on_delete: :nullify
  add_foreign_key "tasks", "task_lists", on_delete: :cascade
  add_foreign_key "tasks", "team_agents", column: "agent_id", on_delete: :nullify
  add_foreign_key "tasks", "users", column: "assignee_id", on_delete: :nullify
  add_foreign_key "tasks", "users", column: "completed_by_id", on_delete: :nullify
  add_foreign_key "tasks", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "team_agents", "organizations"
  add_foreign_key "team_agents", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "team_channel_members", "team_channels", on_delete: :cascade
  add_foreign_key "team_channel_members", "users", on_delete: :cascade
  add_foreign_key "team_channels", "organizations", on_delete: :cascade
  add_foreign_key "team_channels", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "team_messages", "team_channels", on_delete: :cascade
  add_foreign_key "team_messages", "team_messages", column: "parent_id", on_delete: :nullify
  add_foreign_key "team_messages", "users", column: "author_id"
  add_foreign_key "territories", "organizations", on_delete: :cascade
  add_foreign_key "territories", "regions", on_delete: :nullify
  add_foreign_key "territories", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "territory_item_updates", "territories", on_delete: :cascade
  add_foreign_key "territory_item_updates", "territory_items", on_delete: :nullify
  add_foreign_key "territory_item_updates", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "territory_item_updates", "users", column: "reviewed_by_id", on_delete: :nullify
  add_foreign_key "territory_items", "territories", on_delete: :cascade
  add_foreign_key "territory_items", "users", column: "created_by_id", on_delete: :nullify
  add_foreign_key "territory_items", "users", column: "decided_by_id", on_delete: :nullify
  add_foreign_key "territory_models", "territories", on_delete: :cascade
  add_foreign_key "territory_models", "users", column: "requested_by_id", on_delete: :nullify
  add_foreign_key "territory_storms", "territories", on_delete: :cascade
  add_foreign_key "territory_storms", "users", column: "requested_by_id", on_delete: :nullify
  add_foreign_key "time_entries", "maps", on_delete: :cascade
  add_foreign_key "time_entries", "users", on_delete: :cascade
  add_foreign_key "time_entries", "work_types", column: "team_work_type_id", on_delete: :nullify
  add_foreign_key "users", "map_publications", column: "source_publication_id", on_delete: :nullify
  add_foreign_key "water_sources", "maps"
  add_foreign_key "work_types", "organizations", on_delete: :cascade
end
