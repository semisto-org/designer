Rails.application.routes.draw do
  # Sign-in: Google, a magic link (or the code sent with it), or a password.
  resource :session, only: %i[new create destroy]
  post "session/code", to: "sessions#code", as: :session_code
  # « Changer de compte »: another account signed in on this browser.
  post "session/switch/:id", to: "sessions#switch", as: :switch_session
  post "session/password", to: "sessions#password", as: :session_password
  get "magic/:token", to: "magic_links#show", as: :magic_link
  post "magic/:token", to: "magic_links#create"
  get "auth/google_oauth2/callback", to: "omniauth_callbacks#google"
  post "auth/apple/return", to: "auth/apple_returns#create"
  post "auth/apple/callback", to: "omniauth_callbacks#apple"
  get "auth/failure", to: "omniauth_callbacks#failure"
  get "dev/login", to: "dev/logins#show" if Rails.env.local?

  # Cmd+J / Ctrl+J: the maps to jump to (QuickSwitcher).
  get "quick_switcher", to: "quick_switcher#index", as: :quick_switcher, defaults: { format: :json }
  get "quick_switcher/:id", to: "quick_switcher#show", as: :quick_switcher_map, defaults: { format: :json }

  # « Mes cartes »: who is on which map right now.
  get "maps/presence", to: "maps/presences#show", as: :maps_presence, defaults: { format: :json }
  resources :maps, except: :edit do
    scope module: :maps do
      resources :features, only: %i[index create update destroy] do
        post :restore, on: :member
      end
      # A row of plants drawn in the 3D view: every plant or none.
      resource :plant_row, only: %i[create destroy] do
        post :restore
      end
      # Several elements arranged by one gesture in the 3D view: all of it or none.
      resource :arrangement, only: :create
    end
  end

  # --- collab ---
  # Joining from a link: e-mail invitation or the map's share link.
  get "invitations/:token", to: "invitations#show", as: :invitation
  get "join/:token", to: "joins#show", as: :join
  resource :comment_preference, only: :update
  # The bell in the header and « Mon compte » › Notifications.
  resources :notifications, only: :index do
    post :read_all, on: :collection
  end
  resource :notification_preference, only: %i[show update]

  # « Messages »: every discussion the person takes part in, on one page,
  # and the team's channels outside any project.
  get "messages", to: "messages#index", as: :messages
  get "messages/rooms", to: "messages#rooms", as: :messages_rooms, defaults: { format: :json }
  get "messages/channels/:id", to: "messages#channel", as: :messages_channel, constraints: { id: /\d+/ }
  get "messages/maps/:id", to: "messages#map", as: :messages_map, constraints: { id: /\d+/ }
  get "messages/maps/:id/client", to: "messages#client", as: :messages_client, constraints: { id: /\d+/ }
  get "messages/maps/:id/context", to: "messages#map_context", as: :messages_map_context, defaults: { format: :json }
  scope "teams/:team_id" do
    resources :channels, only: :create, controller: "team_channels", as: :team_channels
  end
  resources :channels, only: :update, controller: "team_channels" do
    resource :archive, only: %i[create destroy], controller: "team_channels/archives"
    resources :messages, only: %i[index show create update destroy], controller: "team_channels/messages" do
      post :read, on: :collection
      patch :subscribe, on: :collection
      get :voice, on: :member
      resource :applause, only: %i[create destroy], controller: "team_channels/applauses"
    end
  end

  resources :maps, only: [] do
    scope module: :maps do
      resource :sharing, only: :show
      # « Voici ton lieu »: the place's first reading (show), and the page
      # read once (update, editors).
      resource :place_reading, only: %i[show update]
      # Archive (create) and bring back (destroy): the owner only.
      resource :archive, only: %i[create destroy]
      resources :memberships, only: %i[update destroy]
      resources :invitations, only: %i[create update destroy] do
        post :resend, on: :member
      end
      # The choices of the place's owners (« Le lieu »).
      resource :place_sharing, only: :update
      resource :share_link, only: %i[create update destroy] do
        post :reset
      end
      resources :comments, only: %i[index show create update destroy] do
        collection do
          get :threads
          post :read
          post :subscribe, to: "comment_subscriptions#create"
          delete :subscribe, to: "comment_subscriptions#destroy"
          patch :subscribe, to: "comment_subscriptions#update"
        end
        get :voice, on: :member
        resource :applause, only: %i[create destroy], controller: "comments/applauses"
        # « À voir sur place »: the message becomes a task of the map.
        resource :field_check, only: :create, controller: "comments/field_checks"
      end
      # « Avec le client »: the project's second conversation, and its guests.
      resources :client_messages, only: %i[index show create update destroy] do
        collection do
          post :read
          patch :subscribe
        end
        get :voice, on: :member
        resource :applause, only: %i[create destroy], controller: "client_messages/applauses"
      end
      resources :client_guests, only: %i[index create destroy]
      # « La balade »: the stops kept in 3D for the clients, what they will see, and who has the link.
      resource :client_walk, only: :show, defaults: { format: :json } do
        resources :stops, only: %i[create update destroy], controller: "client_walks/stops"
        resources :links, only: %i[create destroy], controller: "client_walks/links"
        resources :looks, only: :create, controller: "client_walks/looks"
      end
      resources :client_walk_editions, path: "client_walk/editions", only: %i[create show], controller: "client_walks/editions" do
        member do
          get "terrain/:kind", action: :file, as: :file, constraints: { kind: /grid|surface|landcover|texture/ }
          get "around/:kind", action: :around, as: :around, constraints: { kind: /buildings|roads/ }, defaults: { format: :json }
        end
      end
      resource :publication, only: %i[show create update destroy] do
        post :renew
        resource :preview, only: :create, controller: "publication_previews"
      end
      # « Livrable client »: the plan and the files the team marks, at a private link.
      resource :deliverable, only: %i[show create update destroy] do
        post :renew
      end
    end
  end

  # « La balade »: what a client was given to walk through in 3D, without an
  # account (ClientGuest#walk_token). Everything it reads was frozen for it.
  scope "walk/:token", controller: "client_walks", constraints: { token: /[A-Za-z0-9]{40}/ } do
    get "/", action: :show, as: :client_walk
    get "terrain/:kind", action: :file, as: :client_walk_file, constraints: { kind: /grid|surface|landcover|texture/ }
    get "around/:kind", action: :around, as: :client_walk_around, constraints: { kind: /buildings|roads/ }, defaults: { format: :json }
    post "answers", action: :answer, as: :client_walk_answers, defaults: { format: :json }
  end
  # The page of a project's client, without an account (ClientGuest#token).
  scope "conversation/:token", controller: "client_conversations", constraints: { token: /[A-Za-z0-9]{40}/ } do
    get "/", action: :show, as: :client_conversation
    patch "/", action: :update
    get "messages", action: :messages, as: :client_conversation_messages, defaults: { format: :json }
    post "messages", action: :create
    post "read", action: :read, as: :client_conversation_read
    get "voices/:id", action: :voice, as: :client_conversation_voice
    get "photos/:id", action: :photo, as: :client_conversation_photo
    get "documents/:id", action: :document, as: :client_conversation_document
  end

  # Public, account-free view of a published map (snapshot) and its tiles.
  constraints token: MapPublication::TOKEN_PATTERN do
    get "p/:token", to: "public_maps#show", as: :public_map
    get "p/:token/tiles/:layer_key/:z/:x/:y", to: "public_maps/tiles#show", as: :public_map_tile
    get "p/:token/aerial-view", to: "public_maps/aerial_views#show", as: :public_map_aerial_view
    get "p/:token/preview.png", to: "public_maps/previews#show", as: :public_map_preview, format: false
    get "p/:token/3d", to: "public_maps/reliefs#show", as: :public_map_relief
    get "p/:token/3d/files/:kind", to: "public_maps/reliefs#file", as: :public_map_relief_file, constraints: { kind: /grid|surface|landcover|texture/ }
    get "p/:token/3d/buildings", to: "public_maps/reliefs#buildings", as: :public_map_relief_buildings
    get "p/:token/3d/roads", to: "public_maps/reliefs#roads", as: :public_map_relief_roads
    # The client deliverable (« Livrable client ») and its files: the plan's
    # tiles, drone view and 3D are served by the routes above.
    get "livrable/:token", to: "deliverables#show", as: :deliverable
    get "livrable/:token/documents/:id/file", to: "deliverables#document", as: :deliverable_document
    get "livrable/:token/photos/:id/image", to: "deliverables#photo", as: :deliverable_photo
    get "livrable/:token/soil/:id/reports/:report_id", to: "deliverables#soil_report", as: :deliverable_soil_report
    # « En faire une tâche » from the garden calendar, for a signed-in client.
    post "livrable/:token/tasks", to: "deliverables#create_task", as: :deliverable_tasks
  end
  # « Lien public » of one photo, video or document (SharedFilesController).
  get "partage/photo/:token", to: "shared_files#photo", as: :shared_photo
  get "partage/document/:token", to: "shared_files#document", as: :shared_document
  # « Et chez toi ? »: a map tried from an address, without an account.
  get "essai", to: "trials#new", as: :new_trial
  post "essai", to: "trials#create", as: :trials
  get "essai/geocode", to: "trials#geocode", as: :trials_geocode
  constraints token: /[A-Za-z0-9]{24,40}/ do
    get "essai/:token", to: "trials#show", as: :trial
    get "essai/:token/reading", to: "trials#reading", as: :trial_reading
    post "essai/:token/parcel", to: "trials#parcel", as: :trial_parcel
    post "essai/:token/keep", to: "trials#keep", as: :keep_trial
  end
  # --- end collab ---
  # --- journey ---
  # Project sheet, journey checklists and requests sent to Semisto from a map;
  # staff triage of those requests.
  resources :maps, only: [] do
    resource :project, only: %i[show update], controller: "maps/projects"
    # « Informations »: the place, how to get there, who carries the project.
    resource :info, only: :show, controller: "maps/infos"
    resource :project_link, path: "project/link", only: %i[create destroy], controller: "maps/project_links" do
      post :reset
    end
    resources :project_drafts, path: "project/drafts", only: [], controller: "maps/project_drafts" do
      member do
        post :accept
        post :reject
      end
    end
    # The team's own notes, one per section of the sheet (ProjectSheetNote).
    resources :project_notes, path: "project/notes", param: :section, only: :update, controller: "maps/project_notes"
    resource :journey, only: :show, controller: "maps/journeys"
    resources :service_requests, path: "requests", only: %i[index create], controller: "maps/service_requests"
  end
  # The project sheet's form alone, for the people behind the project: no
  # account, no map (see ProjectSheetLink).
  constraints token: /[A-Za-z0-9]{24,64}/ do
    get "fiche-projet/:token", to: "project_forms#show", as: :project_form
    patch "fiche-projet/:token", to: "project_forms#update"
    post "fiche-projet/:token/submit", to: "project_forms#submit", as: :submit_project_form
    get "fiche-projet/:token/documents", to: "project_form_documents#index", as: :project_form_documents
    post "fiche-projet/:token/documents", to: "project_form_documents#create"
    delete "fiche-projet/:token/documents/:id", to: "project_form_documents#destroy", as: :project_form_document
    get "fiche-projet/:token/documents/:id/file", to: "project_form_documents#file", as: :project_form_document_file
  end
  namespace :admin do
    resources :requests, only: %i[index update], controller: "service_requests"
  end
  # --- end journey ---
  # --- map-data ---
  # Tile relay with cache (public, narrow: see RegionLayerTilesController).
  get "regions/:region_id/layers/:key/tiles/:z/:x/:y", to: "region_layer_tiles#show", as: :region_layer_tile,
    constraints: { z: /\d+/, x: /\d+/, y: /\d+/, key: /[a-z0-9_]+/ }, format: false
  # Elevation tiles of a territory's maquette (signed-in, see TerrainTilesController).
  get "terrain-tiles/:z/:x/:y", to: "terrain_tiles#show", as: :terrain_tile,
    constraints: { z: /\d+/, x: /\d+/, y: /\d+/ }, format: false
  # Heights of the trees, for the same maquette (see CanopyTilesController).
  get "canopy-tiles/:z/:x/:y", to: "canopy_tiles#show", as: :canopy_tile,
    constraints: { z: /\d+/, x: /\d+/, y: /\d+/ }, format: false
  get "geocode", to: "geocoding#index", as: :geocode
  get "regions/locate", to: "regions#locate", as: :locate_region
  resources :maps, only: [] do
    scope module: :maps do
      get "identify", to: "identify#show", as: :identify
      get "parcels/lookup", to: "parcels#lookup", as: :parcel_lookup
      post "parcels", to: "parcels#create", as: :parcels
      post "boundary_import", to: "boundary_imports#create", as: :boundary_import
    end
  end
  # --- end map-data ---
  # --- mobile ---
  # Semisto's phone app (mobile/, MobileApp): its own endpoints; it also
  # calls the editor's JSON endpoints with the same bearer token.
  post "session/review", to: "sessions#review", as: :session_review
  namespace :api do
    namespace :v1 do
      resource :me, only: :show, controller: "me" do
        post :deletion_request
      end
      resources :push_devices, only: :create
      delete "push_devices", to: "push_devices#destroy"
      resources :maps, only: %i[index show] do
        get :style, on: :member, defaults: { format: :json }
        # A drone view's tiles, cut out of its PMTiles archive (AerialTilesController).
        get "aerial_views/:aerial_view_id/tiles/:z/:x/:y", to: "aerial_tiles#show", as: :aerial_tile,
          constraints: { aerial_view_id: /\d+/, z: /\d+/, x: /\d+/, y: /\d+/ }
      end
    end
  end
  # --- end mobile ---
  # --- hub ---
  # My Semisto, server to server: the discussions of its team's maps (HubLink).
  namespace :api do
    namespace :hub do
      resource :team, only: :show
      resources :rooms, only: :index
      # Each map has two sides: its team's discussion, and « Avec le client ».
      { "maps/:map_id" => "team", "maps/:map_id/client" => "client" }.each do |path, side|
        scope path:, as: side, defaults: { side: } do
          post :read, to: "messages#read"
          put :level, to: "messages#level"
          resources :messages, only: %i[index create update destroy] do
            member do
              get :voice
              get :photo
              get :document
            end
            resource :applause, only: %i[create destroy]
          end
        end
      end
    end
  end
  # --- end hub ---
  # --- mcp ---
  # Remote MCP server (Streamable HTTP, stateless) and its OAuth 2.1
  # authorization server, for Claude and other agents.
  post "mcp", to: "mcp#create", as: :mcp
  match "mcp", to: "mcp#method_not_allowed", via: %i[get delete]
  match "mcp", to: "mcp#preflight", via: :options
  # One part of a large file sent after create_upload (McpUpload#part_size).
  put "mcp/uploads/:token/parts/:number", to: "mcp/upload_parts#update", as: :mcp_upload_part,
    constraints: { token: %r{[^/]+}, number: /\d+/ }
  get ".well-known/oauth-authorization-server", to: "oauth/metadata#authorization_server", as: :oauth_authorization_server_metadata
  get ".well-known/oauth-protected-resource", to: "oauth/metadata#protected_resource", as: :oauth_protected_resource_metadata
  get ".well-known/oauth-protected-resource/mcp", to: "oauth/metadata#protected_resource"
  match ".well-known/*path", to: "oauth/metadata#preflight", via: :options
  namespace :oauth do
    post "register", to: "registrations#create"
    get "authorize", to: "authorizations#new"
    post "authorize", to: "authorizations#create"
    post "token", to: "tokens#create"
    post "revoke", to: "revocations#create"
    match "register", to: "registrations#preflight", via: :options
    match "token", to: "tokens#preflight", via: :options
    match "revoke", to: "revocations#preflight", via: :options
  end
  namespace :account do
    get "ai", to: "ai#show"
    resources :api_tokens, path: "ai/tokens", only: %i[create destroy]
    resources :oauth_apps, path: "ai/apps", only: :destroy
    resource :tour, only: :update
    resource :password, only: %i[update destroy]
    resource :avatar, only: %i[update destroy]
    resource :logo, only: %i[update destroy]
    # « Charte graphique »: colours, fonts, cover and footer of the account's documents.
    resource :document_theme, path: "charte", only: %i[show update] do
      post :accept_draft
      delete :reject_draft
    end
  end
  # A person's uploaded picture, by its blob's signed id (User#avatar_url).
  get "avatars/:key", to: "avatars#show", as: :avatar
  # A team's or a pro account's logo, by its blob's signed id (HasLogo#logo_url).
  get "logos/:key", to: "logos#show", as: :logo
  resources :maps, only: [] do
    scope module: :maps do
      resources :drafts, only: :index do
        member do
          post :accept
          post :reject
        end
        collection do
          post :accept_all
          post :reject_all
        end
      end
      resources :feature_updates, only: :index do
        member do
          post :accept
          post :reject
        end
        collection do
          post :accept_all
          post :reject_all
        end
      end
      resources :ai_actions, only: :index
    end
  end
  get "docs/mcp", to: "docs#mcp", as: :mcp_docs
  # --- end mcp ---
  # --- relief-water ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :relief, only: :show do
        get "files/:kind", action: :file, as: :file, constraints: { kind: /grid|surface|landcover|texture/ }
        get :buildings
        get :roads
        get :contour
        get :catchment
        get :overflow
        get :keypoints
        get :parallels
        get :storm
      end
      resource :terrain, only: %i[show create]
      # The quick relief around the address, before the outline is drawn.
      resource :first_relief, only: %i[show create] do
        get "files/:kind", action: :file, as: :file, constraints: { kind: /grid|texture/ }
        get :buildings
      end
      # The outline drawn on the relief itself: a stroke, corners, a parcel touched.
      resource :outline, only: %i[show update] do
        post :parcel
      end
      # The one thing to go and see that closes the first hour in 3D.
      resource :first_visit, only: %i[show create]
      # « Fenêtre sur l'an 15 »: the design's plants grown into the camera's view.
      resource :window, only: :show
      resource :water_settings, only: :update
      resources :water_sources, only: %i[index create update destroy]
      resources :water_links, only: :show
      resources :sketch_layers, only: %i[index create update destroy]
      resources :plan_images, only: %i[index create update destroy] do
        get :image, on: :member
      end
    end
  end
  # --- end relief-water ---
  # --- billing-site ---
  # Public website (server-side meta tags). French URLs below; the Dutch
  # site has its own, under /nl/ (config/site_paths.yml, SitePaths).
  SitePaths.all.each do |page, paths|
    paths.except(:fr).each do |locale, path|
      get path, to: "pages##{SitePaths::ACTIONS.fetch(page)}", defaults: { lang: locale.to_s }, as: :"#{locale}_#{page}_page"
    end
  end
  get "fonctionnalites", to: "pages#features", as: :features_page
  get "farms", to: "pages#farms", as: :farms_page
  get "professionals", to: "pages#professionals", as: :professionals_page
  get "municipalities", to: "pages#municipalities", as: :municipalities_page
  get "about", to: "pages#about", as: :about_page
  get "guides", to: "pages#guides", as: :guides_page
  SitePaths.all.fetch(:guides).each { |locale, path| get "#{path}/:slug", to: "pages#guide", defaults: { lang: locale.to_s }, as: :"#{locale}_guide" }
  get "tarifs", to: "pages#pricing", as: :pricing
  get "carnets-ouverts", to: "pages#gallery", as: :gallery_page
  get "mission-drone", to: "pages#drone", as: :drone_mission_page
  get "open-source", to: "pages#open_source", as: :open_source
  get "ecoconception", to: "pages#ecoconception", as: :ecoconception
  # The plant database's public page (plantes.semisto.org, on Notion before, leads here).
  get "plant-database", to: "pages#plants", as: :plant_database_page
  # Measurements of the « EcoIndex » workflow (ECOINDEX_TOKEN).
  post "eco_measurements", to: "eco_measurements#create"
  get "confidentialite", to: "pages#privacy", as: :privacy
  get "conditions", to: "pages#terms", as: :terms
  get "llms.txt", to: "pages#llms", format: false
  get "sitemap", to: "pages#sitemap", defaults: { format: "xml" }, as: :sitemap
  # Help center (Markdown articles in app/help); /help/:slug.json feeds the help drawer.
  get "help", to: "help#index", as: :help_center
  get "help/:slug", to: "help#show", as: :help_article, constraints: { slug: /[a-z0-9-]+/ }
  # « Ce guide t'a aidé ? »: the answer, then the optional comment.
  post "help/:slug/feedback", to: "help/feedbacks#create", as: :help_article_feedback, constraints: { slug: /[a-z0-9-]+/ }
  patch "help/feedback", to: "help/feedbacks#update", as: :help_feedback
  namespace :admin do
    get "help", to: "help#show", as: :help
    delete "help/misses/:id", to: "help#destroy_miss", as: :help_miss
  end
  # Plans and payments (Stripe) and the account page.
  get "billing", to: "billing#show", as: :billing
  post "billing/checkout", to: "billing_checkouts#create", as: :billing_checkout
  post "billing/portal", to: "billing_portals#create", as: :billing_portal
  resource :account, only: %i[show update]
  # Asked once after the first sign-in: own place or clients (account kind).
  resource :welcome, only: %i[show update]
  post "account/deletion_request", to: "accounts#deletion_request", as: :account_deletion_request
  post "webhooks/stripe", to: "webhooks/stripe#create"
  # Answers to a team's Tally forms (FormInbox), filed in the map's documents.
  # E-mail answers of the projects' clients, received by Amazon SES.
  post "webhooks/inbound_emails", to: "webhooks/inbound_emails#create"
  post "webhooks/tally/:token", to: "webhooks/tally#create", as: :tally_webhook, constraints: { token: /[A-Za-z0-9]{20,64}/ }
  # A team map's « Formulaires » view: the links to send, the answers received.
  get "maps/:map_id/forms", to: "maps/forms#index", as: :map_forms
  get "maps/:map_id/ai_journal", to: "maps/ai_journals#show", as: :map_ai_journal
  # --- end billing-site ---
  # --- plants ---
  # Before /plants/:id. The plants waiting to join the shared catalogue, for
  # its reviewers: the stock, one's lot, and a sheet next to its sources.
  get "plants/review/stock", to: "catalogue_reviews/stocks#show", as: :catalogue_reviews_stock
  post "plants/review/stock/check", to: "catalogue_reviews/stocks#check", as: :check_catalogue_reviews_stock
  post "plants/review/stock/accept_ready", to: "catalogue_reviews/stocks#accept_ready", as: :accept_ready_catalogue_reviews_stock
  resource :catalogue_reviews_lot, path: "plants/review/lot", only: %i[create destroy], controller: "catalogue_reviews/lots"
  resources :catalogue_reviews, path: "plants/review", only: %i[index update] do
    member do
      post :publish
      post :reject
      post :reopen
      post :ask
      post :answer
      post :gbif, to: "catalogue_reviews/sources#gbif"
      post :check, to: "catalogue_reviews/sources#check"
      get :page, to: "catalogue_reviews/sources#page"
      get :photos, to: "catalogue_reviews/sources#photos"
      get :compare, to: "catalogue_reviews/sources#compare"
    end
  end
  # Corrections suggested for a species of the catalogue (« Suggérer une
  # correction »), accepted or rejected by a catalogue reviewer.
  resources :plant_corrections, path: "plants/review/corrections", only: [] do
    member do
      post :accept
      post :reject
    end
  end
  resources :plants, only: %i[index show] do
    resources :corrections, only: :create, controller: "plants/corrections"
  end
  # --- drone pilots ---
  # The directory of drone pilots, my pilot profile, and the missions booked
  # with a pilot (DronePilotsController, DronePilotProfilesController,
  # DroneMissionsController); the files a pilot delivers with a mission.
  resources :drone_pilots, path: "pilotes-drone", only: %i[index show]
  resource :drone_pilot_profile, path: "mon-profil-pilote", only: %i[show create update] do
    post :stripe
    get :stripe_return
  end
  resources :drone_missions, path: "missions-drone", only: %i[index show create update] do
    post :checkout, on: :member
    resources :files, module: :drone_missions, only: %i[create show destroy] do
      post :complete, on: :member
    end
  end
  namespace :admin do
    resources :drone_pilots, path: "drone-pilots", only: %i[index update] do
      post "missions/:id", action: :mission, on: :collection, as: :mission
    end
  end
  # --- end drone pilots ---
  # Requests for scions, cuttings or seeds between gardeners (« Multiplication »).
  resources :propagation_requests, path: "propagation", only: %i[index create update destroy]
  resources :maps, only: [] do
    scope module: :maps do
      resource :planting, only: :show
      resources :plant_proposals, only: :create do
        collection { get :check }
      end
      resources :palette_items, only: %i[index create update destroy] do
        collection do
          get :suggestions
          post :undo_retarget
        end
        member do
          post :accept
          post :reject
          post :retarget
        end
      end
      resources :features, only: [] do
        resources :patch_items, only: %i[index create update destroy]
        resources :plant_observations, only: %i[index create destroy] do
          member { get :photo }
        end
        resources :plant_harvests, only: %i[index create destroy]
        resources :storage_readings, only: %i[index create destroy]
      end
      resource :plant_list, only: :show do
        get :print
      end
      resources :harvests, only: %i[index create]
    end
  end
  # --- end plants ---
  # --- sun ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :sun, only: :show do
        get :plant
      end
    end
  end
  # --- end sun ---
  # --- weather_stations ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :weather_stations, only: :show do
        get :stations
        get :now
      end
    end
  end
  # --- end weather_stations ---
  # --- photo archive ---
  # Which partial aerial flights have no photo over the map (PhotoArchive::Coverage).
  resources :maps, only: [] do
    scope module: :maps do
      resource :photo_coverage, only: :show
    end
  end
  # --- end photo archive ---

  # --- canopy ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :canopy, only: :show
      resource :tree_heights, only: :show
    end
  end
  # --- end canopy ---
  # --- observed_climate ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :observed_climate, only: :show
      resource :water_balance, only: :show
    end
  end
  # --- end observed_climate ---
  # --- wind ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :wind, only: :show do
        get :shelter
      end
    end
  end
  # --- end wind ---
  # --- site_rules ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :site_rules, only: :show
    end
  end
  # --- end site_rules ---
  # --- climate-finance ---
  resources :maps, only: [] do
    scope module: :maps do
      resource :climate, only: :show do
        get :forecast
      end
      resource :week, only: :show
      resource :finances, only: %i[show update] do
        post :sync
      end
    end
  end
  # --- end climate-finance ---
  # --- soil-photos ---
  resources :maps, only: [] do
    scope module: :maps do
      # A large video, sent in parts (Maps::PhotoUploadsController).
      resources :photo_uploads, only: %i[create show] do
        post :complete, on: :member
      end
      # A large document, sent in parts (Maps::DocumentUploadsController).
      resources :document_uploads, only: %i[create show] do
        post :complete, on: :member
      end
      resources :photos, only: %i[index create update destroy] do
        collection do
          patch :bulk, action: :bulk_update
          delete :bulk, action: :bulk_destroy
        end
        member do
          get :image
          get :same_spot
        end
        resources :sketches, only: %i[index create update destroy], controller: "photo_sketches"
        resources :renderings, only: %i[index create show], controller: "photo_renderings"
      end
      resources :photo_albums, only: %i[create update destroy]
      resources :documents, only: %i[index show create update destroy] do
        # Notes pinned on its pages (« Commenter un PDF »); answers go through comments.
        resources :annotations, only: %i[index create update destroy], controller: "document_annotations"
        # Renames a tag (a shelf of the library) on every document carrying it.
        patch :tags, action: :rename_tag, on: :collection
        member do
          get :file
          # The text of a Markdown document, read and saved by its editor.
          get :content
          patch :content, action: :update_content
          # Where the shared editor starts (MapDocumentChannel).
          get :collab
          # A PDF made from a word-processor file (ConvertMapDocumentToPdfJob).
          post :pdf, action: :convert_to_pdf
        end
        # Former files of the document and proposed new versions.
        resources :versions, only: %i[index create destroy], controller: "document_versions" do
          member do
            get :file
            post :accept
            post :decline
            post :restore
          end
        end
      end
      resources :soil_samples, only: %i[index create update destroy] do
        collection do
          post :suggestions
          post :bulk
        end
        resources :reports, only: %i[show create destroy], controller: "soil_sample_reports"
        resource :draft, only: %i[update destroy], controller: "soil_sample_drafts"
        resource :photos, only: %i[show update], controller: "soil_sample_photos"
      end
      resources :bioindicator_observations, only: %i[index create update destroy] do
        get :species, on: :collection
        post :accept, on: :member
      end
    end
  end
  # --- end soil-photos ---
  # --- map-drawing ---
  scope "maps/:map_id", module: :maps, as: :map, constraints: { map_id: /\d+/ } do
    get "alerts", to: "alerts#index", as: :alerts, defaults: { format: :json }
    get "functions", to: "functions#show", as: :functions, defaults: { format: :json }
    get "export.geojson", to: "exports#show", as: :geojson_export, format: false
  end
  # --- end map-drawing ---
  # --- plantnet ---
  # Species identification from photos (Pl@ntNet), from a plant's inspector.
  resources :maps, only: [] do
    scope module: :maps do
      resources :plant_identifications, only: :create
    end
  end
  # --- end plantnet ---

  # --- offer templates ---
  resources :offer_templates, only: %i[index create edit update destroy]
  # Request forms (« Demandes »): each pro account's public form and the
  # requests it brought in; the form itself at /request/:slug (French) and
  # /nl/request/:slug (Dutch): the address says the language, so a link can
  # be sent in either. The first address, /demande/:slug, still works: it
  # sends the visitor to the form in their language.
  resources :request_forms, only: %i[index create update] do
    resources :requests, only: %i[show update], controller: "request_forms/requests" do
      post :map, on: :member
      resources :messages, only: %i[create destroy], controller: "request_forms/request_messages"
    end
  end
  constraints slug: /[a-z0-9][a-z0-9-]{1,62}/ do
    scope defaults: { lang: "fr" } do
      get "request/:slug", to: "public_request_forms#show", as: :public_request_form
      post "request/:slug", to: "public_request_forms#create"
      get "request/:slug/locate", to: "public_request_forms#locate", as: :public_request_form_locate
      get "request/:slug/parcel", to: "public_request_forms#parcel", as: :public_request_form_parcel
      get "request/:slug/geocode", to: "public_request_forms#geocode", as: :public_request_form_geocode
    end
    scope "nl", defaults: { lang: "nl" }, as: :nl do
      get "request/:slug", to: "public_request_forms#show", as: :public_request_form
      post "request/:slug", to: "public_request_forms#create"
      get "request/:slug/locate", to: "public_request_forms#locate", as: :public_request_form_locate
      get "request/:slug/parcel", to: "public_request_forms#parcel", as: :public_request_form_parcel
      get "request/:slug/geocode", to: "public_request_forms#geocode", as: :public_request_form_geocode
    end
    get "demande/:slug", to: "public_request_forms#legacy", as: :legacy_public_request_form
    # A form opened before the move still sends to its old address.
    post "demande/:slug", to: "public_request_forms#create"
    get "demande/:slug/locate", to: "public_request_forms#locate"
    get "demande/:slug/parcel", to: "public_request_forms#parcel"
    get "demande/:slug/geocode", to: "public_request_forms#geocode"
  end

  # A team's public internship page (« Stagiaires », Team plan).
  constraints slug: /[a-z0-9][a-z0-9-]*/ do
    get "internships/:slug", to: "internships#show", as: :internship_page
    post "internships/:slug", to: "internships#create"
    patch "internships/:slug", to: "internships#update"
    delete "internships/:slug", to: "internships#destroy"
    get "internships/:slug/join", to: "internships#join", as: :join_internship_page
    get "internships/:slug/geocode", to: "internships#geocode", as: :internship_page_geocode
  end

  # --- teams ---
  # Teams ("équipes"): members edit every map of the team. The invitation
  # link comes first so "invitations" is never read as a team id.
  get "teams/invitations/:token", to: "team_invitations#show", as: :accept_team_invitation
  # The main menu's « Équipe »: the board of the team I opened last.
  get "team", to: "teams#home", as: :team_home
  resources :teams, only: %i[index create show update destroy] do
    # « Situation financière » of the team's projects.
    resource :financial_overview, only: :show, path: "financial-overview"
    scope module: :teams do
      resources :memberships, only: %i[update destroy] do
        patch :hours, on: :member
      end
      # « Types de travail » of the team's noted hours (admins add, rename, archive).
      resources :work_types, only: %i[create update]
      # « Forfait de l'équipe »: an admin's plan pays for every team map.
      resource :billing, only: %i[update destroy]
      # « Collègue IA »: the team's AI colleague, her settings and the maps
      # where an admin switched her on.
      resource :agent, path: "collegue", only: %i[show update] do
        resources :maps, only: :update, controller: "agent_maps"
        resource :avatar, only: %i[update destroy], controller: "agent_avatars"
      end
      # The logo printed at the top of the team maps' documents.
      resource :logo, only: %i[update destroy]
      # « Charte graphique » of the team's documents (admins change it).
      resource :document_theme, path: "charte", only: %i[show update] do
        post :accept_draft
        delete :reject_draft
      end
      resources :invitations, only: %i[create destroy] do
        post :resend, on: :member
      end
      # The team board (« Tableau de l'équipe »): new requests, projects on
      # one timeline, the season's steps, who carries what.
      resource :board, only: :show do
        resources :projects, only: %i[show update], controller: "board_projects" do
          # « Aperçu du projet »: what the team reads before opening the map.
          get :preview, on: :member
        end
        resources :steps, only: %i[create update destroy], controller: "board_steps"
        # The team's own sections inside a column (« Pré-design », « Design détaillé »…).
        resources :sections, only: %i[create update destroy], controller: "board_sections"
        resources :requests, only: :update, controller: "board_requests" do
          post :qualify, on: :member
        end
      end
      # The team's own forms (Tally) and the answers they bring in.
      resources :forms, only: %i[index create destroy] do
        collection do
          post :connect
          post :reset
        end
      end
      resources :form_responses, only: %i[update destroy]
      # « Stagiaires » (Team plan): the pool, the projects interns are
      # welcomed on, the public page's settings, its opportunities and the
      # invitations sent to it.
      resources :interns, only: %i[index update destroy] do
        resources :placements, only: %i[create destroy], controller: "intern_placements"
      end
      resource :internship_page, only: :update
      resources :internship_opportunities, only: %i[create update destroy]
      resources :internship_invitations, only: %i[create destroy]
    end
  end
  resources :maps, only: [] do
    resource :team, only: :update, controller: "maps/teams"
  end
  # --- end teams ---

  # --- territories ---
  # « Territoires »: a commune read whole (the module Semisto grants a team),
  # its dossier and the « carnet du territoire ».
  get "territories/communes", to: "territories#communes_search", as: :territory_communes
  resources :territories, only: %i[index create show update] do
    member do
      post :archive
      post :unarchive
      get :notebook
      get :confirmations
      get :works
      get "works/sheets", action: :work_sheets, as: :work_sheets
    end
    # The commune's detailed model: built on demand, read tile by tile.
    resource :model, only: %i[show create], controller: "territories/models" do
      get ":kind/:z/:x/:y", action: :tile, on: :member, as: :tile,
          constraints: { kind: /ground|buildings|trees/, z: /\d+/, x: /\d+/, y: /\d+/ }
    end
    # Past storms replayed on its land, read hour by hour.
    resource :storm, path: "storms/:storm", only: %i[show create], controller: "territories/storms" do
      get "sheets/:sheet", action: :sheet, on: :member, as: :sheet, constraints: { sheet: /\d+|top|seen|plan|change/ }
      get "plants/:z/:x/:y", action: :plants, on: :member, as: :plants, constraints: { z: /\d+/, x: /\d+/, y: /\d+/ }
    end
    resources :items, only: %i[create update destroy], controller: "territories/items" do
      member do
        post :accept
        post :reject
        post :verify
        get :file
      end
    end
    resources :item_updates, only: [], path: "updates", controller: "territories/item_updates" do
      member do
        post :accept
        post :reject
      end
    end
  end
  # --- end territories ---

  # --- dossier ---
  # The printable project dossier (page and its JSON).
  resources :maps, only: [] do
    resource :dossier, only: :show, controller: "maps/dossiers"
  end
  # --- end dossier ---

  # --- offers ---
  # The offer builder of a team map: the working offer and its versions.
  resources :maps, only: [] do
    resource :offer, only: %i[show update], controller: "maps/offers" do
      # The client document of the working offer, before it is saved as a version.
      get :preview, on: :member
      # The team accepts or refuses the letter its AI proposed.
      post :letter_draft, on: :member, action: :accept_letter
      delete :letter_draft, on: :member, action: :reject_letter
      resources :versions, only: %i[create show update], param: :number, controller: "maps/offer_versions" do
        post :restore, on: :member
      end
      # Two or three formulas for the client to choose from (Offer::Formulas).
      resources :formulas, only: %i[create update destroy], param: :key, controller: "maps/offer_formulas"
    end
  end
  # --- end offers ---

  # --- invoicing ---
  # « Payer sur facture »: the request form (signed in; from /billing and
  # /tarifs) and its confirmation, and the staff screen.
  get "billing/invoice", to: "invoice_requests#new", as: :new_invoice_request
  post "billing/invoice", to: "invoice_requests#create", as: :invoice_requests
  get "billing/invoice/:id", to: "invoice_requests#show", as: :invoice_request, constraints: { id: /\d+/ }
  namespace :admin do
    resources :invoice_requests, path: "invoice-requests", only: :index do
      member do
        post :invoice
        post :mark_paid, path: "mark-paid"
        post :cancel
        post :activate
      end
    end
  end
  # --- end invoicing ---

  # --- drone ---
  # « Vues drone »: the staff screen where Semisto adds the dated aerial view
  # of a drone order (or of any map) and removes one. The map editor gets a
  # map's views in its props (MapsController#show).
  namespace :admin do
    resources :aerial_views, path: "drone-views", only: %i[index create destroy] do
      post :copy, on: :member
    end
  end
  # Drone views anyone editing the map imports from a file (Couches panel):
  # sent in parts (PUT /mcp/uploads/:token/parts/:n), then converted in the
  # background; `archive` serves the PMTiles archive to whoever sees the map.
  resources :maps, only: [] do
    scope module: :maps do
      resources :aerial_views, only: %i[index create destroy] do
        member do
          post :complete
          post :align
          get :archive
        end
      end
    end
  end
  # --- end drone ---

  # --- transfer ---
  # « Transférer la carte »: the owner proposes the map to an editor, who
  # accepts or declines (/maps/:map_id/transfers/:id is the recipient's screen).
  resources :maps, only: [] do
    resources :transfers, only: %i[index create show destroy], controller: "maps/transfers" do
      member do
        post :accept
        post :decline
      end
    end
  end
  # --- end transfer ---

  # --- release-notes ---
  # « Nouveautés »: what changed in the Designer, with a thumbs up per entry;
  # staff write them in /admin/release-notes.
  get "nouveautes", to: "release_notes#index", as: :release_notes
  resources :release_notes, path: "nouveautes", only: [] do
    get :screenshot, on: :member
    resource :like, only: %i[create destroy], controller: "release_notes/likes"
  end
  namespace :admin do
    resources :release_notes, path: "release-notes", except: :show
  end
  # --- end release-notes ---

  # --- super-admin ---
  # The staff dashboard (figures, latest accounts and maps, admin log), the
  # accounts list and « Se connecter en tant que », ended from the banner, and
  # « Tech » (version, files and backup, jobs, services), and how complete the
  # plant catalogue is (« Catalogue »).
  namespace :admin do
    get "/", to: "dashboard#show", as: :dashboard
    resources :users, only: %i[index update] do
      resource :impersonation, only: :create
      # « Offrir une formule » (Billing::PlanGift).
      resources :plan_gifts, path: "plan-gifts", only: :create
    end
    post "plan-gifts", to: "plan_gifts#create_all", as: :plan_gifts
    post "plan-gifts/:id/revoke", to: "plan_gifts#revoke", as: :revoke_plan_gift, constraints: { id: /\d+/ }
    resources :maps, only: :index
    # « Équipes »: every team and the modules Semisto grants it (« Territoire »).
    resources :teams, only: %i[index update] do
      resource :hub_link, path: "hub-link", only: %i[create destroy]
    end
    # « Carnets ouverts »: the maps the public site's gallery shows.
    resources :gallery, only: %i[index update]
    get "tech", to: "tech#show", as: :tech
    # « Design »: the « carnet » primitives and what remains to migrate.
    get "design", to: "design#show", as: :design
    get "catalogue", to: "catalogue#show", as: :catalogue
    # « Codes promo »: Stripe promotion codes made and switched off here.
    resources :promo_codes, path: "promo-codes", only: %i[index create] do
      post :deactivate, on: :member
    end
  end
  resource :impersonation, only: :destroy
  # --- end super-admin ---

  # --- plant-palette ---
  # « Palette végétale »: the table of a map's plants (existing, chosen,
  # planned, planted), its saved views and each plant's sheet on the land.
  resources :maps, only: [] do
    scope module: :maps do
      resource :plant_palette, path: "palette", only: :show do
        get "plants/:key", action: :plant, as: :plant, constraints: { key: %r{[^/]+} }
        patch "plants/:key", action: :update_plant, constraints: { key: %r{[^/]+} }
        post "batch", action: :batch
        post "batch/undo", action: :undo_batch, as: :undo_batch
      end
      resources :plant_palette_views, path: "palette/views", only: %i[create update destroy]
      # A6 field labels of the plants, to print and laminate (PlantLabels).
      resource :plant_labels, path: "palette/labels", only: :show
    end
  end
  # --- end plant-palette ---
  # --- tasks ---
  # A map's task lists (« Tâches »), and the tasks of all my maps and my
  # teams' maps (/tasks).
  resources :maps, only: [] do
    resources :tasks, only: %i[index create update destroy], controller: "maps/tasks"
    # The project's season steps (design, work site, planting) on its frieze.
    resources :season_steps, only: %i[create update destroy], controller: "maps/season_steps" do
      get :invoicing, on: :collection
      get :staffing, on: :collection
    end
    resources :task_lists, only: %i[create update destroy], controller: "maps/task_lists" do
      post :defaults, on: :collection
    end
  end
  get "tasks", to: "tasks#index", as: :my_tasks
  # --- end tasks ---
  # --- time entries ---
  # « Temps et dépenses »: hours and trips per project (Pro and Team). The
  # project's tab, « Mes heures » and the « relevé de prestations » to attach
  # to one's invoice.
  resources :maps, only: [] do
    resources :time_entries, only: :index, controller: "maps/time_entries"
    resources :project_expenses, only: %i[create update destroy], path: "expenses", controller: "maps/project_expenses" do
      get :receipt, on: :member
    end
    resource :time_sharing, only: :update, controller: "maps/time_sharings"
    # « Budget du projet »: the invoices sent to the client, recorded, and
    # the budget of the four items set by hand.
    resources :project_invoices, only: %i[create update destroy], path: "invoices", controller: "maps/project_invoices" do
      get :document, on: :member
    end
    resource :project_budget, only: :update, path: "budget", controller: "maps/project_budgets"
  end
  resource :time_statement, only: %i[show create destroy], path: "time_entries/statement", controller: "time_entries/statements"
  resources :time_entries, only: %i[index create update destroy]
  # « Situation financière »: every project's budget, invoices and hours on
  # one page, for my own projects (teams have theirs under /teams/:id).
  resource :financial_overview, only: :show, path: "financial-overview"
  # --- end time entries ---
  # --- interventions ---
  # A half-day of work on the land: closing it files its report (MapIntervention).
  resources :maps, only: [] do
    resources :interventions, only: %i[index create update], controller: "maps/interventions" do
      member { post :close }
    end
  end
  # « Me prévenir du gel »: the signed-in person's own frost alert on a map.
  resources :maps, only: [] do
    resource :frost_alert, only: %i[show update destroy], controller: "maps/frost_alerts"
    resource :risks, only: :show, controller: "maps/risks"
    resource :risk_check, only: %i[create destroy], controller: "maps/risk_checks"
  end
  # --- end interventions ---
  # --- site visits ---
  # Walks on the land with the phone: closing one files its report (SiteVisit).
  resources :maps, only: [] do
    resources :site_visits, only: %i[index create], controller: "maps/site_visits", param: :key do
      # The recording of the walk, filed in the documents.
      member { post :audio }
    end
  end
  # --- end site visits ---
  # --- offline site ---
  # The map packed as a website that opens without Terranova (MapOfflineSite).
  resources :maps, only: [] do
    resource :offline_site, only: %i[show create], controller: "maps/offline_sites" do
      get :download
    end
  end
  # --- end offline site ---

  # --- implementation ---
  # The implementation plan of a map (« Mise en œuvre »): its phases, Semisto's
  # proposed phasing, and elements given to a phase.
  resources :maps, only: [] do
    resource :implementation, only: :show, controller: "maps/implementations" do
      post :proposal
      post :assign
    end
    resources :implementation_phases, path: "implementation/phases", only: %i[create update destroy], controller: "maps/implementation_phases" do
      member do
        post :accept
        post :reject
      end
    end
  end
  # From the plan to the ground (« Ce samedi »): what to do first, and the
  # stakes of a work with their notebook page.
  resources :maps, only: [] do
    resource :field_day, only: %i[show create], controller: "maps/field_days", defaults: { format: :json } do
      resource :phasing, only: %i[show create destroy], controller: "maps/phasings"
    end
    resource :staking, only: %i[show create], controller: "maps/stakings"
  end
  # --- end implementation ---

  # --- presentations ---
  # « Présenter »: a map's sequences of views to walk a client through.
  resources :maps, only: [] do
    resources :presentations, only: %i[index create update destroy], controller: "maps/presentations"
  end
  # --- end presentations ---

  # --- print views ---
  # The framed views of a map's « Jeu de plans » (PDF at scale, several sheets).
  resources :maps, only: [] do
    resources :print_views, only: %i[index create update destroy], controller: "maps/print_views"
  end
  # --- end print views ---

  # --- variants ---
  # Project variants (« Projet 1 », « Projet 2 »), one retained.
  resources :maps, only: [] do
    resources :variants, only: %i[index create update destroy], controller: "maps/variants" do
      post :duplicate, on: :member
      post :take_tag, on: :member
      post :untag, on: :member
      post :copy, on: :collection
    end
    # Two of them side by side in the 3D view (relief/ideas).
    resource :ideas, only: %i[show create], controller: "maps/ideas", defaults: { format: :json } do
      get :thrown
      post :outside
    end
  end
  # --- end variants ---

  # --- design phases ---
  # Design phases put away (« Ranger la phase »), reopened read-only.
  resources :maps, only: [] do
    resources :design_phases, path: "design/phases", only: %i[index show create update destroy], controller: "maps/design_phases" do
      post :take, on: :member
    end
    patch "design/phase", to: "maps/design_phases#rename_current", as: :current_design_phase
    # « Plan directeur »: the design numbered theme by theme.
    get "design/master_plan", to: "maps/master_plans#show", as: :master_plan
    # « Coupe dans le temps »: a section through the land along a drawn line.
    get "design/section", to: "maps/sections#show", as: :design_section
  end
  # --- end design phases ---

  # --- first-hours ---
  # The beta's « Premières heures »: « Un retour ? » from any page, the answer
  # to the session recording question and the replays it starts, the plan's
  # first print, and the staff page that reads them all.
  post "feedback", to: "feedbacks#create", as: :feedback
  get "feedback", to: "feedbacks#index", as: :feedbacks
  get "feedback/:id/try", to: "feedbacks#try", as: :try_feedback, constraints: { id: /\d+/ }
  namespace :account do
    resource :replay_consent, only: :update
    resources :session_replays, only: :create
  end
  resources :maps, only: [] do
    scope module: :maps do
      resource :print, only: :create
    end
  end
  namespace :admin do
    get "first-hours", to: "first_hours#show", as: :first_hours
    resources :feedbacks, only: %i[index update]
  end
  # --- end first-hours ---

  get "up" => "rails/health#show", as: :rails_health_check
  get "version", to: "app_versions#show", as: :app_version, defaults: { format: :json }
  # Only the JSON manifest exists: /manifest.js (scanners) is a 404, not a missing template.
  get "manifest" => "rails/pwa#manifest", as: :pwa_manifest, defaults: { format: :json }, constraints: { format: :json }
  get "service-worker" => "rails/pwa#service_worker", as: :pwa_service_worker

  root "pages#home"
end
