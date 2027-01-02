module Mcp
  # Every tool of the MCP server, in the order of the documentation.
  module Tools
    def self.all
      [
        ListMaps, GetMap, ListFeatures, GetFeature, GetRegionLayers, GetAerialPhoto, IdentifyAtPoint, GetSiteData, TraceContour, GetCatchment, GetViewFromPoint, GetFlowAxes, FindKeypoints, TraceParallels, GetStormObservations, GetRainHarvest, GetRisks, GetDiagnosis, GetSeasonSigns, GetElementFunctions, GetDesignPhases, GetMasterPlan, GetSection, GetStakingPlan,
        ListTerritories, GetTerritory, GetHydrography, Geocode,
        SearchPlants, GetPlant, SuggestPlantCorrections, GetPlantReviews, GetDesignGuide, GetHelp, GetMyPlan, ListTeams, ListInterns, GetProjectSheet, GetImplementationPlan, GetBioindicatorPhoto, GetSoilSamples, GetSoilReport, GetOffer, GetDocumentTheme,
        ListTasks, ListTimeEntries, GetProjectBudget, GetFinancialOverview, GetTeamWorkload, ListDiscussion, ListChannels, GetNotifications, ListFeedback, ListHarvests, ListPlantObservations, ListStorageReadings, ListDocuments, GetDocument, ListDocumentNotes, ListSiteVisits, ListInterventions, ListPhotos, GetPhoto, ListDronePilots, ListDroneMissions, ListPropagationRequests,
        ProposeFeatures, ProposeSectors, ProposeZones, ProposeBubbles, ProposeFeatureUpdates, ProposeDeletions, ProposePalette, ProposeProjectSheet, ProposePhases, ProposePresentationSlides, ProposeBioindicators, ProposeSoilResults, ProposeOfferLetter, ProposeDocumentTheme, WithdrawDraft, FlagRisk,
        ProposeTerritoryItems, ProposeTerritoryUpdates, ProposeTerritoryDeletions, WithdrawTerritoryDrafts,
        CreateTasks, UpdateTasks, RecordTimeEntries, ImportTimeEntries, RecordProjectExpenses, RecordClientInvoices, SetProjectBudget, RecordHarvests, RecordPlantObservations, RecordPlantLooks, RecordStorageReadings, AddDocument, UpdateDocument, AddDocumentVersion, ConvertDocumentToPdf, AddPhoto, UpdatePhotos, DeletePhotos, UpdatePaletteBudget,
        CreateUpload, AttachPhotos, AttachDocuments, ImportFromUrl, DeleteDocuments, RenameDocumentTag, MarkForDeliverable, PrepareOfflineSite
      ]
    end
  end
end
