import type { FormResponseData } from '@/types/forms'

// The map's « Documents » library (Maps::DocumentsController, MapDocument#as_inertia).

export type DocumentKind = 'pdf' | 'image' | 'text' | 'sheet' | 'slides' | 'plan' | 'audio' | 'other'

export type MapDocumentData = {
  id: number
  title: string
  description: string | null
  tags: string[]
  /** « library »: added in Documents; « project_sheet »: sent with the project sheet; « form »: an answer to a team's form. */
  origin: 'library' | 'project_sheet' | 'form'
  /** False for a file joined to a message of the discussion only, not on the library's shelves. */
  inLibrary?: boolean
  kind: DocumentKind
  /** Shown to the client in the map's deliverable (« Livrable client »). */
  inDeliverable?: boolean
  /** « Lien public »: the address that opens this file alone, without an account. */
  publicPath?: string | null
  /** What the browser shows as is (« audio »: the visit recorded with the phone, played in place). */
  preview: 'image' | 'pdf' | 'audio' | null
  filename: string | null
  contentType: string | null
  byteSize: number | null
  /** A PDF over 5 Mo is compressed after upload; the lighter copy replaces it. */
  compression: 'pending' | 'compressed' | 'unchanged' | null
  /** The size as sent, when the compressed copy replaced it. */
  originalByteSize: number | null
  createdAt: string
  updatedAt: string
  uploadedBy: string | null
  /** Sent by the people behind the project, through the sheet's private link. */
  fromProjectLink: boolean
  /** The answer itself, for a document filed from a team's form. */
  form?: FormResponseData | null
  /** A Markdown file small enough to open as a page and edit in place. */
  markdown: boolean
  /** The first words of a Markdown page, for its tile (the map's library only). */
  excerpt?: string | null
  /** A word-processor file (.docx, .doc, .odt, .rtf) the server can turn into a PDF. */
  convertibleToPdf: boolean
  /** While the PDF is being made, or why it was not. */
  pdfConversion: 'pending' | 'failed' | 'storage_full' | null
  /** The PDF made from this file, a document of its own. */
  pdfCopyId: number | null
  /** On a PDF made here: the word-processor file it came from. */
  convertedFromId: number | null
  /** The number of the file shown now (1 until it is replaced by a new version). */
  versionNumber: number
  /** New versions proposed and waiting for an editor's decision. */
  pendingVersions: number
  /** What changed in the current version, said by whoever put it there. */
  versionNote: string | null
  versionSource: 'human' | 'ai' | null
  /** Who put the current file here, when it replaced an earlier one. */
  fileReplacedAt: string | null
  fileReplacedBy: string | null
  contentEditedAt: string | null
  contentEditedBy: string | null
  thumbUrl: string | null
  previewUrl: string | null
  fileUrl: string
  downloadUrl: string
}

/** A former file of a document (« past »), or a new one proposed for it (MapDocumentVersion#as_inertia). */
export type MapDocumentVersionData = {
  id: number
  /** The number it had as the current file (none for a proposal). */
  number: number | null
  status: 'past' | 'proposed' | 'declined'
  source: 'human' | 'ai'
  note: string | null
  /** Notes pinned on the document that this version says it answers (resolved on acceptance). */
  addressesNoteIds: number[]
  uploadedBy: string | null
  uploadedAt: string
  decidedBy: string | null
  decidedAt: string | null
  filename: string | null
  contentType: string | null
  byteSize: number | null
  preview: 'image' | 'pdf' | null
  kind: DocumentKind
  thumbUrl: string | null
  fileUrl: string
  downloadUrl: string
}

export type DocumentLimits = { maxBytes: number }

/** The logo at the top of a map's documents (Map#letterhead): its team's, else its pro owner's. */
export type Letterhead = { logoUrl: string; name: string } | null
