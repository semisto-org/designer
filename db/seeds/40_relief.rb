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
        "terrain" => { "url" => "#{spw}/RELIEF/WALLONIE_MNT_2021_2022/MapServer", "label" => "SPW, MNT LiDAR 2021-2022 (50 cm, terrain nu)" },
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
      "buildings" => { "url" => "#{spw}/TOPOGRAPHIE/PICC_VDIFF/MapServer/11", "kind_field" => "NATUR_CODE" },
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
      "streams" => {
        "url" => "#{spw}/EAU/RES_HYDRO_WAL/MapServer/1", "category" => "CATEG", "cover" => "SAV", "underground" => %w[E V I X], "names" => %w[NOMA NOMB], "canal" => "CANAL", "navigable" => "NA",
        "widths" => { "NA" => 8, "01" => 6, "N1" => 6, "02" => 3, "N2" => 3, "03" => 1.5, "N3" => 1.5 }, "roughness" => 0.04
      },
      # WalOUS 2019: the land as it was before the storm, by the colours of
      # its legend. What soils drink and hold: the relief's own figures;
      # roughness (Manning): the usual ones of flood models. Set on cells of
      # 10 m, the ones a storm runs on: coarser ones give higher peaks.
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
          "conifers" => { "color" => [ 0, 50, 0 ], "rate" => 30, "storage" => 70, "roughness" => 0.12 },
          "broadleaves" => { "color" => [ 40, 200, 40 ], "rate" => 50, "storage" => 80, "roughness" => 0.12 },
          "young_conifers" => { "color" => [ 0, 120, 0 ], "rate" => 20, "storage" => 60, "roughness" => 0.12 },
          "young_broadleaves" => { "color" => [ 183, 232, 176 ], "rate" => 30, "storage" => 60, "roughness" => 0.12 }
        }
      },
      "soil" => { "percolation_mm_h" => 0.2 },
      # The commune planted (Flood::Works). A trench 1 m wide and 0.3 m deep
      # behind a planted bank, as in the design guide « water »; the ground
      # under a hedge drinks like a wood's; a pond of 800 m³ for 8 ha of
      # fields, the size of those of Belford (Nicholson et al., 2012).
      "works" => {
        "on" => %w[crops grass], "clear_of" => %w[sealed building rail water], "houses" => "building", "hedge_as" => "broadleaves",
        "hedge_fall_m" => 4, "hedge_m3_per_m" => 0.3, "pond_every_ha" => 8, "pond_m3_per_ha" => 100
      },
      # The landscape regenerated: those works, and
      # - living soils (covered all year, not ploughed, grazed in rotation):
      #   cover crops raise infiltration by 35 % over 89 field trials (Basche
      #   and DeLonge, 2019), and the retention of a loam under contoured,
      #   covered crops or a good pasture is a third higher than under bare
      #   rows or a fair one (curve numbers 81 for 85, 74 for 79: USDA TR-55);
      # - wet woods beside the brooks: roughness 0.15 as in the model of the
      #   River Cary (Thomas and Nisbet, 2007), 0.1 in a brook with dead wood
      #   (Chow, 1959).
      # Larger ponds, or ponds that empty between two rains, were tried: they
      # changed next to nothing to this storm.
      "regenerated" => {
        "soils" => { "rate" => 1.35, "storage" => 1.33 },
        "banks" => { "rise_m" => 1, "reach_m" => 50, "brook_width_m" => 5, "roughness" => 0.15, "brook_roughness" => 0.1 }
      },
      # `free`: what the soils could still hold that morning, the 14th's rain
      # drunk, set so that the rivers rise as they were measured to.
      "storms" => {
        "2021-07" => {
          "from" => "2021-07-15T06:00:00+02:00", "hours" => 54, "free" => 0.2,
          "seen" => { "url" => "#{spw}/EAU/ZONES_INONDEES/MapServer/0" }
        }
      },
      "attribution" => "Sources des données : SPW (hydrometrie.wallonie.be, réseau hydrographique, WalOUS 2019, zones inondées de juillet 2021)"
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
                       "label" => "Copernicus DEM GLO-30 (30 m, modèle de surface : arbres et toits compris)" }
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
                       "resource" => "ign_rge_alti_wld", "label" => "IGN, RGE ALTI (1 m, terrain nu)" },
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
