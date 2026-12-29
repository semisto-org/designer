# Relief and water defaults per region (feature area "relief-water").
# Idempotent: merges two keys into the region settings, leaves the others.
#
# Wallonia: the SPW's LiDAR models and land cover, sampled through ArcGIS
# REST `identify` (see Providers::ArcgisElevation), and hydrology orders of
# magnitude for Walloon loamy soils. Land cover rates/storage come from
# Claudy's rain model (orders of magnitude from runoff models, not
# measurements): they only make the simulation indicative.
spw = "https://geoservices.wallonie.be/arcgis/rest/services"

if (wallonia = Region.find_by(key: "wallonia"))
  wallonia.settings = wallonia.settings.merge(
    "relief" => {
      "provider" => "arcgis_elevation",
      "label" => "Géoportail de la Wallonie (SPW)",
      "attribution" => "© SPW — Géoportail de la Wallonie (MNT/MNS LiDAR 2021-2022, WalOUS 2023, ortho 2026)",
      "timezone" => "Europe/Brussels",
      "margin_m" => 150,
      "chunk" => 20_000,
      "threads" => 3,
      "datasets" => {
        # Heights within 10 cm on flat open ground (4 cm of standard deviation over
        # 1,404 surveyed points): what Relief::Tolerance says to the person.
        "terrain" => { "url" => "#{spw}/RELIEF/WALLONIE_MNT_2021_2022/MapServer", "label" => "SPW, MNT LiDAR 2021-2022 (50 cm, terrain nu)",
                       "tolerance_m" => 0.10, "tolerance_source" => "SPW, rapport technique LIDAR 2021-2022 (FIC-065E-14724, V2), section 3" },
        "surface" => { "url" => "#{spw}/RELIEF/WALLONIE_MNS_2021_2022/MapServer", "label" => "SPW, MNS LiDAR 2021-2022 (arbres et toits)" },
        "landcover" => { "url" => "#{spw}/SOL_SOUS_SOL/WAL_OCS_IA__2023/MapServer", "label" => "SPW, occupation du sol WalOUS 2023 (IA)" },
        "texture" => { "url" => "#{spw}/IMAGERIE/ORTHO_2026_PRINTEMPS/MapServer", "label" => "SPW, orthophoto printemps 2026" }
      },
      # WalOUS 2023 codes (deduced in Claudy by crossing 2,500 points with
      # vegetation height; the service legend omits them). rate: what the
      # soil drinks (mm/h), storage: what it holds before saturating (mm),
      # kind: what the 3D view's blocks and Niva read it as (road, building,
      # water, forest; none = grass).
      "landcover_classes" => {
        "1" => { "label" => "Revêtement artificiel", "rate" => 1, "storage" => 1, "color" => "#787878", "kind" => "road" },
        "2" => { "label" => "Bâti", "rate" => 0, "storage" => 0, "color" => "#be463c", "kind" => "building" },
        "3" => { "label" => "Rail", "rate" => 10, "storage" => 30, "color" => "#5a505a" },
        "4" => { "label" => "Sol nu", "rate" => 5, "storage" => 25, "color" => "#c4a06e" },
        "5" => { "label" => "Eau", "rate" => 0, "storage" => 0, "color" => "#286ec8", "kind" => "water" },
        "6" => { "label" => "Culture annuelle", "rate" => 8, "storage" => 40, "color" => "#e6c85a" },
        "7" => { "label" => "Prairie permanente", "rate" => 15, "storage" => 50, "color" => "#96c864" },
        "8" => { "label" => "Résineux (> 3 m)", "rate" => 30, "storage" => 70, "color" => "#1e5a3c", "kind" => "forest" },
        "9" => { "label" => "Feuillus (> 3 m)", "rate" => 50, "storage" => 80, "color" => "#3c823c", "kind" => "forest" },
        "80" => { "label" => "Résineux (≤ 3 m)", "rate" => 20, "storage" => 60, "color" => "#5a8c64", "kind" => "forest" },
        "90" => { "label" => "Feuillus (≤ 3 m)", "rate" => 30, "storage" => 60, "color" => "#78aa5a", "kind" => "forest" }
      }
    },
    # What a commune's detailed model is built from (Maquette::Build): the
    # LiDAR survey at 1 m, published whole by province (CC BY 4.0), the
    # official footprints (PICC) and the aerial photos: summer for the
    # colours, early spring to tell the evergreens.
    "model" => {
      "srid" => 3812,
      "cell_offset" => 0.5,
      "survey" => {
        "areas" => { "url" => "#{spw}/LIMITES/LIMITES_ADMINISTRATIVES/MapServer/1", "field" => "NAMEFRE" },
        "archives" => {
          "Province du Brabant wallon" => "BRABANT_WALLON", "Province de Hainaut" => "HAINAUT", "Province de Liège" => "LIEGE",
          "Province de Luxembourg" => "LUXEMBOURG", "Province de Namur" => "NAMUR"
        }.transform_values do |province|
          files = "https://geoservices.wallonie.be/geotraitement/spwdatadownload/results"
          {
            "terrain" => "#{files}/fe13bc84-e371-46ca-9632-8ad4139f1ee5/RELIEF_WALLONIE_MNT_1M_2021_2022_GEOTIFF_3812_PROV_#{province}.zip",
            "surface" => "#{files}/e82665e2-4f89-4b7b-87a0-e77a4d4d9c5b/RELIEF_WALLONIE_MNS_1M_2021_2022_GEOTIFF_3812_PROV_#{province}.zip"
          }
        end
      },
      "buildings" => { "url" => "#{spw}/TOPOGRAPHIE/PICC_VDIFF/MapServer/11", "kind_field" => "NATUR_CODE", "annexes" => %w[ANE CPE] },
      "waters" => { "url" => "#{spw}/TOPOGRAPHIE/PICC_VDIFF/MapServer/30", "kind_field" => "NATUR_CODE" },
      "photos" => {
        "summer" => [ "#{spw}/IMAGERIE/ORTHO_2025_ETE/MapServer", "#{spw}/IMAGERIE/ORTHO_2023_ETE/MapServer", "#{spw}/IMAGERIE/ORTHO_2022_ETE/MapServer" ],
        "spring" => [ "#{spw}/IMAGERIE/ORTHO_2026_PRINTEMPS/MapServer", "#{spw}/IMAGERIE/ORTHO_2025_PRINTEMPS/MapServer" ]
      },
      "attribution" => "© SPW : LiDAR 2021-2022, PICC, orthophotos 2025-2026"
    },
    # What a past storm is replayed with on a commune's land (Flood::Build).
    # Measured rain and flows stay on the server: the network's licence
    # (hydrometrie.wallonie.be) does not let us hand them on.
    "flood" => {
      "gauges" => { "url" => "https://hydrometrie.wallonie.be/services/KiWIS/KiWIS", "rain" => "10-Precipitation.1h.Total", "flow" => "10-Debit.1h.Moyen" },
      # Widths by category (metres), when the land drained says no better.
      # Roughness: a slow brook, weedy in summer (Chow, 1959); it also stands for the bridges and bends
      # that cells of 10 m do not have. Chosen on the gauges of Néthen and Braine-le-Comte.
      "streams" => {
        "url" => "#{spw}/EAU/RES_HYDRO_WAL/MapServer/1", "category" => "CATEG", "cover" => "SAV", "underground" => %w[E V I X], "names" => %w[NOMA NOMB], "canal" => "CANAL", "navigable" => "NA",
        "widths" => { "NA" => 8, "01" => 6, "N1" => 6, "02" => 3, "N2" => 3, "03" => 1.5, "N3" => 1.5 }, "roughness" => 0.07
      },
      # WalOUS 2019: the land as it was before the storm, by the colours of
      # its legend. What soils drink and hold: the relief's own figures;
      # roughness (Manning): the usual ones of flood models. Set on cells of
      # 10 m, the ones a storm runs on: coarser ones give higher peaks. Once
      # full, the ground under trees still lets water down (`deep`): water
      # goes some forty times faster through the soil of a hedge than of
      # the field beside it (Holden et al., 2019: 102 mm/h for 3); 1 mm/h
      # keeps well under that.
      "cover" => {
        "url" => "#{spw}/SOL_SOUS_SOL/WAL_OCS_IA__2019/MapServer", "unknown" => "grass", "water" => "water", "built" => %w[sealed building],
        "classes" => {
          "sealed" => { "color" => [ 138, 138, 138 ], "rate" => 1, "storage" => 1, "roughness" => 0.03 },
          "building" => { "color" => [ 202, 15, 15 ], "rate" => 0, "storage" => 0, "roughness" => 0.1 },
          "rail" => { "color" => [ 78, 78, 78 ], "rate" => 10, "storage" => 30, "roughness" => 0.03 },
          "bare" => { "color" => [ 208, 208, 208 ], "rate" => 5, "storage" => 25, "roughness" => 0.04 },
          "water" => { "color" => [ 36, 97, 247 ], "rate" => 0, "storage" => 0, "roughness" => 0.03 },
          "crops" => { "color" => [ 255, 255, 155 ], "rate" => 8, "storage" => 40, "roughness" => 0.06 },
          "grass" => { "color" => [ 233, 255, 190 ], "rate" => 15, "storage" => 50, "roughness" => 0.06 },
          "conifers" => { "color" => [ 0, 50, 0 ], "rate" => 30, "storage" => 70, "roughness" => 0.12, "deep" => 1 },
          "broadleaves" => { "color" => [ 40, 200, 40 ], "rate" => 50, "storage" => 80, "roughness" => 0.12, "deep" => 1 },
          "young_conifers" => { "color" => [ 0, 120, 0 ], "rate" => 20, "storage" => 60, "roughness" => 0.12, "deep" => 1 },
          "young_broadleaves" => { "color" => [ 183, 232, 176 ], "rate" => 30, "storage" => 60, "roughness" => 0.12, "deep" => 1 }
        }
      },
      "soil" => { "percolation_mm_h" => 0.2 },
      # Rain that runs off as a film goes between the blades of grass, not over them: three times as rough
      # at first, as usual once 10 cm deep (what flood models that take the rain on their own cells do).
      "thin_water" => { "under_m" => 0.1, "rougher" => 3 },
      # The commune planted (Flood::Works). A trench 1 m wide and 0.3 m deep
      # behind a planted bank, as in the design guide « water »; the topsoil
      # under a hedge drinks like a wood's; a pond of 800 m³ for 8 ha of
      # fields, the size of those of Belford (Nicholson et al., 2012).
      "works" => {
        "on" => %w[crops grass], "clear_of" => %w[sealed building rail water], "houses" => "building", "hedge_as" => "broadleaves",
        "hedge_fall_m" => 4, "hedge_m3_per_m" => 0.3, "pond_every_ha" => 8, "pond_m3_per_ha" => 100
      },
      # The landscape regenerated: what a team asked for fewer floods, more
      # wild life and food for long would do, each work where the land asks for
      # it (Flood::Plan, native/flood/plan.c).
      # - Living soils (covered all year, not ploughed, grazed in rotation):
      #   cover crops raise infiltration by 35 % (81 comparisons in 23
      #   studies: Basche and DeLonge, 2019); perennials and covers raise the
      #   water a soil holds by 8 to 10 % (27 studies: Basche and DeLonge, 2017).
      #   What goes down below was not measured: the same as before.
      # - Planted trees: the topsoil of a wood, but no more water let down
      #   below than under the field: nobody has measured that (Monger et al.,
      #   2021, find no difference 15 cm down), and in July 2021 that alone
      #   would have carried nearly all the trees do.
      # - Valleys: roughness 0.15 as in the model of the River Cary (Thomas and
      #   Nisbet, 2007), 0.1 in a brook with dead wood (Chow, 1959).
      # - Basins that empty by themselves, 80 m³ for each hectare where the
      #   valley has the room. Their opening is set on July 2021 as worked out
      #   without them for 14 brooks of Braine-le-Comte, so that each fills just
      #   as its brook's flood ends: 11 l/s for each hectare at the highest,
      #   168 m³ in all. It lets no more than 5 l/s through for each, what
      #   Walloon guidance allows.
      # - Streets and roofs: one in two keeps 33 l/m² (Flanders' rainwater
      #   rule of 2023), so 16 mm over all.
      # - Homes for wild life: a tenth of the land around every field, the
      #   aim of the European biodiversity strategy for 2030.
      # - Fields planted in rows, each row one kind to be picked by machine,
      #   grass between them, after the food forest of Schijndel (Voedselbosbouw
      #   Nederland, 20 ha in North Brabant) and what ILVO and WUR advise:
      #   working lanes of 8 m, 10 beside the walnut trees, whose crowns come to 5 m,
      #   rows 3 to 5 m apart between two lanes, tall
      #   trees 10 m apart, all along the contour. They go first where the
      #   rain that runs off counts most for the houses below.
      # - Food: market gardens 24 t/ha once sorted (CRA-W, SYCMA trials),
      #   grazed orchards of standard trees 7 t/ha (GRAB), nuts 2 t/ha in a grown orchard
      #   (ILVO), half of it in a forest garden. A hectare in rows, a quarter
      #   taken off for the headlands: 34 walnut trees at 18.5 kg and 115 hazels at 5 kg, 77 fruit
      #   trees at 19.5 kg and 276 bushes at 5 kg (grown plants, ILVO, 2024), so 0.9 t of
      #   nuts and 2.2 t of fruit; modelled, for nobody has published a
      #   measured harvest yet. A person's year at what the
      #   health council advises (300 g of vegetables, 250 g of fruit, 25 g of
      #   nuts a day, 20 kg a year in their shells), about twice what Belgians eat (Sciensano, 2022-2023).
      # Larger ponds, or ponds that empty between two rains, were tried: they
      # changed next to nothing to this storm.
      "regenerated" => {
        "soils" => { "rate" => 1.35, "storage" => 1.1 },
        "maps" => {
          "fields" => { "url" => "#{spw}/AGRICULTURE/SIGEC_PARC_AGRI_ANON/MapServer/0", "kind_field" => "GROUPE_CULT", "meadow" => "Production fourragère" },
          "valleys" => { "url" => "#{spw}/SOL_SOUS_SOL/CNSW/MapServer/2", "where" => "DEV_PROFIL = 'p'" },
          "wet" => { "url" => "#{spw}/SOL_SOUS_SOL/CNSW/MapServer/2", "where" => "DRAINAGE IN ('e','f','g','h','i','F','G','I')" },
          "standing" => { "url" => "#{spw}/FAUNE_FLORE/ESP_LIGNEUX/MapServer/2" },
          # What people call the places. Not the farms and houses, which are somebody's, nor what a map notes by the way.
          "names" => {
            "url" => "#{spw}/TOPOGRAPHIE/PICC_VDIFF/MapServer/0", "field" => "LIEU_NOM",
            "skip" => %w[ferme maison château villa chapelle calvaire carrière pylone pylône camping station gendarmerie couvent clinique abattoir abatoir dépôt cité ancienne ancien captage antenne cimetière éolienne éoliennes institut gaz école usine zoning réservoir sucrerie hôpital home]
          }
        },
        "woods" => %w[conifers broadleaves young_conifers young_broadleaves], "paved" => %w[sealed building],
        "valleys" => { "rise_m" => 2, "reach_m" => 150, "least_m" => 12, "brook_width_m" => 5, "brook_up" => 0.5, "roughness" => 0.15, "brook_roughness" => 0.1 },
        "placing" => {
          "basins" => 60, "basin_m3_ha" => 80, "basin_peak" => 1.1, "basin_flood" => 168, "basin_release" => 0.5, "basin_high" => 2, "way_ha" => 5, "belt" => 400,
          "garden_share" => 0.01, "forest_share" => 0.015, "orchard_share" => 0.03, "steep" => 0.09, "wood_ha" => 2, "link" => 1500, "edge" => 20, "row_ha" => 3,
          "town_mm" => 16, "homes_enough" => 0.1, "alley_share" => 0.025, "alley_ha_min" => 1, "alley_ha_max" => 12
        },
        "alleys" => {
          "headland_m" => 12, "flat" => 0.015,
          "rows" => [ [ 10, 5, "nut", "alder" ], [ 5, 3, "hazel" ], [ 3, 2.5, "berry" ], [ 8, 4.5, "fruit" ], [ 3, 2.5, "berry" ] ]
        },
        "food" => { "garden" => [ 24_000, 110 ], "orchard" => [ 7_000, 91 ], "forest" => [ 1_000, 20 ], "alley_nuts" => [ 900, 20, "alley" ], "alley_fruit" => [ 2_200, 91, "alley" ] },
        "food_sources" => "CRA-W (SYCMA), GRAB, ILVO (2024), Sciensano (2022-2023)",
        # Where a first team could start (Flood::Pilots): valleys of the size where such works were measured,
        # as at Velm. The summer storm is the 35 mm in one hour the Walloon runoff unit takes as a calamity
        # (SPW, GISER), about once in thirty years, on soils half full and works half full: nobody
        # knows how dry the ground will be that day.
        "pilots" => { "km2" => [ 1, 3 ], "inside" => 0.8, "foreign" => 0.1, "rise_m" => 2, "up_m" => 400, "summer" => { "mm" => 35, "hours" => 6, "free" => 0.5, "free_works" => 0.5 } }
      },
      # `free`: what the soils could still hold that morning, the 14th's rain
      # drunk, set so that the rivers rise as they were measured to. `free_works`: ponds, trenches
      # and cisterns would have been half full by then.
      "storms" => {
        "2021-07" => {
          "from" => "2021-07-15T06:00:00+02:00", "hours" => 54, "free" => 0.2, "free_works" => 0.5,
          "seen" => { "url" => "#{spw}/EAU/ZONES_INONDEES/MapServer/0" }
        }
      },
      # Who helps a commune here, in the order to call them, read in December 2026 (texts in
      # config/locales/territories.*.yml, `partners`).
      "partners" => [
        [ "giser", "https://www.uvcw.be/environnement/actus/art-9811" ],
        [ "dafor", "https://uvcw.be/no_index/articles-pdf/download/10118.pdf" ],
        [ "ligneux", "https://wallonie.be/fr/demarches/utiliser-le-droit-de-tirage-pour-la-mise-en-oeuvre-et-le-renforcement-de-projets-de-plantation-de-ligneux-indigenes-de-2023-2027" ],
        [ "natagriwal", "https://www.natagriwal.be" ],
        [ "awaf", "https://www.awaf.be" ]
      ],
      "attribution" => "Sources des données : SPW (hydrometrie.wallonie.be, réseau hydrographique, WalOUS 2019, zones inondées de juillet 2021, parcellaire agricole anonyme 2023, carte numérique des sols, éléments ligneux du paysage 2021)"
    },
    "hydrology" => {
      # Belgian mean annual rainfall is ~850 mm (IRM normals 1991-2020 range
      # from ~750 mm in the north to >1,200 mm in the Ardennes).
      "annual_rainfall_mm" => 850,
      "roof_coefficient" => 0.8,
      "soil" => "loam",
      "uniform_rate_mm_h" => 10,
      "storage_mm" => 50,
      "percolation_mm_h" => 0.5,
      "soils" => {
        "clay" => { "rate_factor" => 0.4, "storage_factor" => 1.2 },
        "loam" => { "rate_factor" => 1.0, "storage_factor" => 1.0 },
        "stony" => { "rate_factor" => 1.4, "storage_factor" => 0.8 },
        "sandy" => { "rate_factor" => 2.5, "storage_factor" => 0.6 }
      }
    }
  )
  wallonia.save!
end

# Europe (inherited by every region without its own relief): the Copernicus
# DEM GLO-30, read from its open data COGs on AWS (Providers::CopernicusDem).
# A 30 m SURFACE model, trees and roofs included: indicative only. Licence:
# Copernicus DEM, free including commercial use, with this attribution.
# Hydrology: the soil model without a rainfall figure (no single value makes
# sense for a continent; a map can set its own).
if (europe = Region.find_by(key: Region::EUROPE_KEY))
  europe.settings = europe.settings.merge(
    "relief" => {
      "provider" => "copernicus_dem",
      "label" => "Copernicus DEM GLO-30 (Europe)",
      "attribution" => "© DLR e.V. 2010-2014 et © Airbus Defence and Space GmbH 2014-2018, fourni sous COPERNICUS par l'Union européenne et l'ESA",
      "timezone" => "Europe/Brussels",
      "margin_m" => 150,
      "datasets" => {
        "terrain" => { "url" => "https://copernicus-dem-30m.s3.amazonaws.com",
                       "label" => "Copernicus DEM GLO-30 (30 m, modèle de surface : arbres et toits compris)",
                       "tolerance_m" => 4.0, "tolerance_source" => "Copernicus DEM Product Handbook: absolute vertical accuracy under 4 m (LE90)" }
      }
    },
    "hydrology" => {
      "roof_coefficient" => 0.8,
      "soil" => "loam",
      "uniform_rate_mm_h" => 10,
      "storage_mm" => 50,
      "percolation_mm_h" => 0.5,
      "soils" => {
        "clay" => { "rate_factor" => 0.4, "storage_factor" => 1.2 },
        "loam" => { "rate_factor" => 1.0, "storage_factor" => 1.0 },
        "stony" => { "rate_factor" => 1.4, "storage_factor" => 0.8 },
        "sandy" => { "rate_factor" => 2.5, "storage_factor" => 0.6 }
      }
    }
  )
  europe.save!
end

# France: the IGN altimetry API (RGE ALTI, 1 m, bare ground; 5,000 points
# per request) and the IGN orthophoto under the relief
# (Providers::GeopfAltimetry). Licence Ouverte 2.0.
if (france = Region.find_by(key: "france"))
  france.settings = france.settings.merge(
    "relief" => {
      "provider" => "geopf_altimetry",
      "label" => "IGN – Géoplateforme (RGE ALTI)",
      "attribution" => "© IGN – Géoplateforme (RGE ALTI, BD ORTHO)",
      "timezone" => "Europe/Paris",
      "margin_m" => 150,
      "chunk" => 5_000,
      "threads" => 3,
      "datasets" => {
        "terrain" => { "url" => "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json",
                       "resource" => "ign_rge_alti_wld", "label" => "IGN, RGE ALTI (1 m, terrain nu)",
                       # 0.2 to 0.5 m where flown by LiDAR, 0.5 to 0.7 m where read from photos: the API
                       # does not say which it was here, so the wider of the two.
                       "tolerance_m" => 0.70, "tolerance_source" => "IGN, RGE ALTI 2.0, descriptif de contenu" },
        "texture" => { "url" => "https://data.geopf.fr/wms-r", "layers" => "HR.ORTHOIMAGERY.ORTHOPHOTOS",
                       "label" => "IGN, BD ORTHO (photo aérienne)" }
      }
    }
  )
  france.save!
end

# A relief imported before its region had a photo for the 3D view (Brussels
# and Flanders, under the Copernicus DEM) is imported again once, to lay the
# photo under it. A photo that failed then leaves a warning: never retried.
texture_warning = I18n.t("relief.warnings.texture", locale: :fr)
MapTerrain.where(status: "ready").where.missing(:texture_attachment).includes(map: :region).find_each do |terrain|
  next if Array(terrain.metadata["warnings"]).include?(texture_warning)
  next unless terrain.map&.region && Providers::Elevation.for(terrain.map.region)&.dataset?(:texture)

  ReliefImportJob.perform_later(terrain)
end
