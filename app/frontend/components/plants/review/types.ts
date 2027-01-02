// The catalogue review as the server sends it (Catalog::ReviewSheet,
// Catalog::ReviewFields, Catalog::ReviewDecisions).

export type Kind = 'text' | 'one' | 'many' | 'metres' | 'months' | 'zone' | 'countries' | 'rating' | 'years' | 'count'
export type FieldSpec = { kind: Kind; main: boolean; options?: string[] }
export type FieldSpecs = Record<string, FieldSpec>

export type Value = string | number | string[] | number[] | null
export type PageKey = 'wikipedia_en' | 'wikipedia_fr' | 'gbif' | 'pfaf'
/** Where a decided value comes from: a page read here, another one, or the plant itself. */
export type Proof = 'wikipedia_en' | 'wikipedia_fr' | 'gbif' | 'web' | 'observed'

export type Evidence = {
  page: PageKey
  source: string
  url: string | null
  value: Value
  excerpt: string | null
  /** The datasets GBIF has a name from. */
  note?: string
  /** False for PFAF, which only cross-checks: its value is never taken. */
  citable: boolean
  relation: 'same' | 'part' | 'adds' | 'differs'
}

export type FieldState = 'decide' | 'ok' | 'partly' | 'cross' | 'open'
export type SheetField = {
  field: string
  value: Value
  state: FieldState
  evidence: Evidence[]
  warning?: { value: string; count: number; genus: string | null }
  source?: string
  crossCheckedWith?: string
}

export type FieldDecision = { value: Value; how: 'keep' | 'take' | 'edit'; page?: Proof; url?: string; excerpt?: string }
export type Naming = { act: 'keep' } | { act: 'rename'; to: string } | { act: 'merge'; target_id: number }
export type MergePick = 'kept' | 'this' | 'both'
export type PhotoPart = 'flower' | 'fruit'
export type PhotoChoices = { main?: number; out?: number[]; add?: { id: number; part: PhotoPart }[] }
export type Decisions = {
  naming?: Naming
  fields?: Record<string, FieldDecision>
  merge?: Record<string, MergePick>
  photos?: PhotoChoices
}

export type GbifNaming = {
  status: 'accepted' | 'synonym' | 'fuzzy' | 'unknown'
  suggestedName: string | null
  family: string | null
  key: number | null
  existing: Twin | null
}
export type Twin = { id: number; latinName: string; commonName: string | null }

export type SheetPhoto = {
  id: number; url: string; cardUrl: string; author: string | null; license: string; licenseUrl: string | null
  pageUrl: string; source: string; part: PhotoPart | null
}
export type PhotoCandidate = {
  id: number; part: PhotoPart; previewUrl: string; url: string; pageUrl: string
  author: string | null; license: string; licenseUrl: string
}

export type Question = { text: string; by: string | null; at: string | null; answer: string | null; answeredBy: string | null }
export type Outcome = 'published' | 'merged' | 'rejected' | 'asking'

export type ReviewSheet = {
  id: number
  reviewId?: number | null
  latinName: string
  outcome: Outcome | null
  question?: Question
  commonName: string | null
  slug: string
  plantType: string | null
  genus: string | null
  family: string | null
  gbifKey: number | null
  otherNames: { name: string; language: string }[]
  proposedBy: string | null
  proposedAt: string
  mapsCount: number
  check: 'none' | 'pending' | 'done' | 'error'
  naming: GbifNaming | null
  doubtfulName: boolean
  fields: SheetField[]
  photos: SheetPhoto[]
  decisions: Decisions
}

/** The species of the catalogue a sheet is merged into, with its values. */
export type MergeTarget = Twin & { slug: string; values: Record<string, Value> }

export type Article =
  | { title: string; url: string; lang: 'en' | 'fr'; sections: { heading: string | null; paragraphs: string[] }[] }
  | { missing: true } | { unavailable: true }

export type GbifAnswer =
  | { unavailable: true }
  | { naming: GbifNaming | null; doubtfulName: boolean; family: string | null; gbifKey: number | null; fields: SheetField[]; names: GbifName[] }
export type GbifName = { name: string; language: string; sources: string[] }
