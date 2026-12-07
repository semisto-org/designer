import { Head, usePage } from '@inertiajs/react'
import clsx from 'clsx'
import { ClipboardList, FilePen, FilePlus2, MessageSquareText, Search, Tag } from 'lucide-react'
import { useCallback, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { MapViewHeader } from '@/components/map_views/MapViews'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Field'
import { useCompressionRefresh } from '@/documents/compression'
import { DocumentTile } from '@/documents/DocumentTile'
import { DocumentViewer } from '@/documents/DocumentViewer'
import { toast } from '@/components/ui/toast'
import { usePdfConversionRefresh } from '@/documents/pdfConversion'
import { NewDocumentDialog } from '@/documents/markdown/NewDocumentDialog'
import { TagHeading } from '@/documents/TagHeading'
import { UploadList } from '@/documents/ProjectDocuments'
import { useDocumentUploads } from '@/documents/upload'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useFileDrag } from '@/lib/useFileDrag'
import { formatMegabytes } from '@/map/photos/format'
import { groupByTag, hasTag, tagCounts, UNTAGGED } from '@/map/tags/tags'
import type { DocumentLimits, MapDocumentData } from '@/types/documents'
import { readOpenParam, useOpenParam } from '@/lib/openParam'
import { localeTag } from '@/lib/locale'
import { useMapActivity } from '@/lib/mapActivity'
import type { SharedProps } from '@/types'

type Props = {
  map: { id: number; name: string; role: string | null; teamId?: number | null; offerBuilder?: boolean; timeEntries?: boolean; deliverable?: boolean }
  documents: MapDocumentData[]
  canEdit: boolean
  limits: DocumentLimits
}

type Sort = 'newest' | 'oldest' | 'title'
/** A tag, UNTAGGED, PROJECT_SHEET or null for everything. */
type Shelf = string | null
const PROJECT_SHEET = '\u0000project_sheet'
const FORMS = '\u0000forms'

// Shapes a document like a map element for the shared tag helpers.
const asTagged = (doc: MapDocumentData) => ({ doc, properties: { tags: doc.tags } })

/**
 * The map's document library: plans, reports, analyses, permits… Shelves
 * by tag on the side, sheets of paper in the middle, a preview of images
 * and PDFs on a click. Everyone on the map reads; editors add and tag.
 */
export default function MapDocuments({ map, documents, canEdit, limits }: Props) {
  const [docs, setDocs] = useState(documents)
  const [shelf, setShelf] = useState<Shelf>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('newest')
  const [grouped, setGrouped] = useState(true)
  // ?open=ID (from the editor's panel, or a shared link) opens that document
  // at once; the address follows the open document, so it can be shared.
  const [openId, setOpenId] = useState<number | null>(readOpenParam)
  useOpenParam(openId)
  const dragging = useFileDrag(canEdit)
  const [error, setError] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const endpoint = `/maps/${map.id}/documents`

  const onSaved = useCallback((doc: MapDocumentData) => setDocs((list) => [doc, ...list]), [])
  const { uploads, add, dismiss } = useDocumentUploads(endpoint, limits, onSaved)
  useCompressionRefresh(endpoint, docs, setDocs)
  usePdfConversionRefresh(endpoint, docs, setDocs)
  // Live: a document added, renamed or removed by someone else shows here at once.
  const userId = usePage<SharedProps>().props.currentUser?.id
  const shown = useRef(docs)
  shown.current = docs
  useMapActivity(map.id, 'documents', userId, (batch) => {
    void api<{ documents: MapDocumentData[] }>(endpoint).then(({ documents: fresh }) => {
      const known = new Set(shown.current.map((d) => d.id))
      const added = fresh.filter((d) => !known.has(d.id)).length
      setDocs(fresh)
      if (added > 0 && batch.others.length > 0) toast(t('live.shelves.documents_added', { count: added }))
    }).catch(() => undefined)
  })

  const tags = useMemo(() => tagCounts(docs.map(asTagged)), [docs])
  const fromSheet = docs.filter((d) => d.origin === 'project_sheet').length
  const fromForms = docs.filter((d) => d.origin === 'form').length
  const untagged = docs.filter((d) => d.tags.length === 0).length

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(localeTag())
    const list = docs.filter((doc) => {
      if (shelf === PROJECT_SHEET && doc.origin !== 'project_sheet') return false
      if (shelf === FORMS && doc.origin !== 'form') return false
      if (shelf && shelf !== PROJECT_SHEET && shelf !== FORMS && !hasTag(asTagged(doc), shelf)) return false
      if (!needle) return true
      return [doc.title, doc.filename, doc.description, ...doc.tags].some((v) => v?.toLocaleLowerCase(localeTag()).includes(needle))
    })
    const sorted = [...list]
    if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title, localeTag(), { numeric: true, sensitivity: 'base' }))
    else sorted.sort((a, b) => (sort === 'newest' ? -1 : 1) * (a.createdAt.localeCompare(b.createdAt) || a.id - b.id))
    return sorted
  }, [docs, shelf, query, sort])

  // On one shelf, grouping again by tag would only repeat it.
  const groups = useMemo(() => (grouped && shelf == null
    ? groupByTag(visible.map(asTagged)).map((g) => ({ tag: g.tag, docs: g.items.map((i) => i.doc) }))
    : [{ tag: undefined as string | null | undefined, docs: visible }]), [grouped, shelf, visible])
  // The viewer moves through what is on screen, in order, each document once.
  const ordered = useMemo(() => [...new Map(groups.flatMap((g) => g.docs).map((d) => [d.id, d])).values()], [groups])

  function addFiles(files: FileList | File[] | null) {
    const shelfTag = shelf && shelf !== PROJECT_SHEET && shelf !== FORMS && shelf !== UNTAGGED ? [shelf] : []
    add(files, shelf === PROJECT_SHEET ? { origin: 'project_sheet' } : { tags: shelfTag })
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    if (canEdit) addFiles(event.dataTransfer.files)
  }

  async function save(doc: MapDocumentData, patch: { title?: string; description?: string; tags?: string[]; in_deliverable?: boolean; public_link?: boolean }) {
    setError(null)
    try {
      const saved = await api<MapDocumentData>(`${endpoint}/${doc.id}`, { method: 'PATCH', body: { document: patch } })
      setDocs((list) => list.map((d) => (d.id === saved.id ? saved : d)))
      if (patch.in_deliverable !== undefined) toast(t(patch.in_deliverable ? 'deliverables.mark.saved_on' : 'deliverables.mark.saved_off'))
      return true
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('documents.errors.generic'))
      return false
    }
  }

  // Renames a shelf on every document carrying it; the field stays open on a failure.
  async function renameTag(from: string, to: string) {
    setError(null)
    try {
      const result = await api<{ documents: MapDocumentData[] }>(`${endpoint}/tags`, { method: 'PATCH', body: { from, to } })
      setDocs(result.documents)
      setShelf((current) => (current != null && current.toLowerCase() === from.toLowerCase() ? to : current))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('documents.errors.generic'))
      throw e
    }
  }

  async function convert(doc: MapDocumentData) {
    setError(null)
    try {
      const saved = await api<MapDocumentData>(`${endpoint}/${doc.id}/pdf`, { method: 'POST' })
      setDocs((list) => list.map((d) => (d.id === saved.id ? saved : d)))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('documents.errors.generic'))
    }
  }

  const replaced = useCallback((doc: MapDocumentData) => setDocs((list) => list.map((d) => (d.id === doc.id ? doc : d))), [])

  async function remove(doc: MapDocumentData) {
    setError(null)
    try {
      await api(`${endpoint}/${doc.id}`, { method: 'DELETE' })
      setDocs((list) => list.filter((d) => d.id !== doc.id))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('documents.errors.generic'))
    }
  }

  const shelfButton = (value: Shelf, label: string, count: number, icon?: ReactNode) => (
    <button
      type="button" aria-pressed={shelf === value} onClick={() => setShelf(value)}
      className={clsx(
        'flex w-full shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-left text-sm lg:rounded-lg',
        shelf === value ? 'bg-prune-600 text-white' : 'bg-white text-loam-700 ring-1 ring-inset ring-loam-200 hover:bg-loam-50 lg:bg-transparent lg:ring-0',
      )}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      <span className={clsx('text-sm', shelf === value ? 'text-prune-100' : 'text-loam-500')}>{count}</span>
    </button>
  )

  const empty = docs.length === 0 && uploads.length === 0

  return (
    <div onDragOver={(e) => { if (canEdit) e.preventDefault() }} onDrop={onDrop}>
      <Head title={t('documents.page_title', { map: map.name })} />
      <MapViewHeader map={map} current="documents" />

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h1 className="text-3xl">{t('documents.title')}</h1>
        {/* The empty library has its own buttons, in the same order. */}
        {canEdit && !empty && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => input.current?.click()}>
              <FilePlus2 className="h-4 w-4" />{t('documents.add')}
            </Button>
            <Button variant="secondary" onClick={() => setWriting(true)}>
              <FilePen className="h-4 w-4" />{t('documents.markdown.new')}
            </Button>
          </div>
        )}
      </div>
      <p className="mt-1 max-w-2xl text-loam-600">{t('documents.intro')}</p>
      {/* Dropping files only makes sense with a mouse. */}
      {canEdit && <p className="mt-1 hidden max-w-2xl text-sm text-loam-500 sm:block">{t('documents.drop_hint', { max: formatMegabytes(limits.maxBytes) })}</p>}
      {canEdit && (
        <input ref={input} type="file" multiple className="sr-only" aria-label={t('documents.add')}
          onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
      )}
      {!canEdit && <p className="mt-3 rounded-lg bg-loam-100 px-3 py-2 text-sm text-loam-600">{t('documents.read_only')}</p>}

      <UploadList uploads={uploads} onDismiss={dismiss} />
      {error && <p className="mt-3 text-sm text-clay-600" role="alert">{error}</p>}

      {empty ? (
        <EmptyLibrary canEdit={canEdit} onAdd={() => input.current?.click()} onWrite={() => setWriting(true)} />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav aria-label={t('documents.shelves')} className="-mx-4 overflow-x-auto px-4 lg:sticky lg:top-4 lg:mx-0 lg:self-start lg:overflow-visible lg:px-0">
            <p className="mb-2 hidden text-sm font-medium text-loam-500 lg:block">{t('documents.shelves')}</p>
            <ul className="flex gap-2 lg:flex-col lg:gap-0.5">
              <li>{shelfButton(null, t('documents.all'), docs.length)}</li>
              {fromSheet > 0 && <li>{shelfButton(PROJECT_SHEET, t('documents.project_sheet_shelf'), fromSheet, <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />)}</li>}
              {fromForms > 0 && <li>{shelfButton(FORMS, t('forms.shelf'), fromForms, <MessageSquareText className="h-4 w-4 shrink-0" aria-hidden />)}</li>}
              {tags.map(({ tag, count }) => <li key={tag}>{shelfButton(tag, tag, count, <Tag className="h-4 w-4 shrink-0 opacity-60" aria-hidden />)}</li>)}
              {tags.length > 0 && untagged > 0 && <li>{shelfButton(UNTAGGED, t('tags.untagged'), untagged)}</li>}
            </ul>
          </nav>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-48 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-loam-400" aria-hidden />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('documents.search')} aria-label={t('documents.search')} className="!pl-9" type="search" />
              </label>
              <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t('documents.sort.label')} className="!w-auto">
                {(['newest', 'oldest', 'title'] as const).map((s) => <option key={s} value={s}>{t(`documents.sort.${s}`)}</option>)}
              </Select>
              {shelf == null && tags.length > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-loam-700">
                  <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} className="rounded border-loam-300 text-prune-600" />
                  {t('documents.group_by_tag')}
                </label>
              )}
            </div>
            <p className="mt-3 text-sm text-loam-500">{t('documents.count', { count: visible.length })}</p>

            {visible.length === 0 && <p className="mt-6 text-loam-500">{t('documents.none_found')}</p>}
            {groups.map((group) => (group.docs.length > 0 && (
              <section key={group.tag ?? 'all'} className="mt-5">
                {typeof group.tag === 'string' && (
                  <TagHeading tag={group.tag} count={group.docs.length} canRename={canEdit} onRename={(to) => renameTag(group.tag as string, to)} />
                )}
                {group.tag === null && (
                  <h2 className="mb-3 flex items-baseline gap-2 font-serif text-xl text-loam-900">
                    {t('tags.untagged')}
                    <span className="font-sans text-sm text-loam-500">{group.docs.length}</span>
                  </h2>
                )}
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {group.docs.map((doc) => <li key={doc.id}><DocumentTile doc={doc} onOpen={(d) => setOpenId(d.id)} /></li>)}
                </ul>
              </section>
            )))}
          </div>
        </div>
      )}

      {dragging && canEdit && (
        <div className="pointer-events-none fixed inset-4 z-50 grid place-items-center rounded-3xl border-2 border-dashed border-prune-500 bg-prune-50/80">
          <p className="font-serif text-2xl text-prune-800">{t('documents.drop_now')}</p>
        </div>
      )}

      <DocumentViewer
        docs={ordered} openId={openId} onOpen={setOpenId} canEdit={canEdit}
        tagSuggestions={tags.map((c) => c.tag).concat(t('documents.suggested_tags').split(',').map((s) => s.trim()))
          .filter((tag, i, all) => all.findIndex((o) => o.toLowerCase() === tag.toLowerCase()) === i)}
        onSave={save} onDelete={remove} onConvert={convert}
        pageUrl={(doc) => `${endpoint}/${doc.id}`}
        sharePath={(doc) => (doc.inLibrary ? `${endpoint}?open=${doc.id}` : null)}
        deliverable={!!map.deliverable}
        notesMapId={map.id}
        versionsUrl={(doc) => `${endpoint}/${doc.id}/versions`}
        onChanged={replaced}
      />
      {canEdit && (
        <NewDocumentDialog open={writing} onClose={() => setWriting(false)} endpoint={endpoint}
          tags={shelf && shelf !== PROJECT_SHEET && shelf !== FORMS && shelf !== UNTAGGED ? [shelf] : []} />
      )}
    </div>
  )
}

/** The library before its first document: what is worth gathering, and why. */
function EmptyLibrary({ canEdit, onAdd, onWrite }: { canEdit: boolean; onAdd: () => void; onWrite: () => void }) {
  const ideas = t('documents.empty.ideas').split('|')
  return (
    <div className="mt-8 grid gap-6 rounded-2xl bg-[#f7f3ea] p-6 ring-1 ring-loam-900/10 sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <h2 className="font-serif text-2xl text-loam-900">{t('documents.empty.title')}</h2>
        <p className="mt-2 text-loam-700">{t('documents.empty.body')}</p>
        {canEdit && (
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={onAdd}><FilePlus2 className="h-4 w-4" />{t('documents.add')}</Button>
            <Button variant="secondary" onClick={onWrite}><FilePen className="h-4 w-4" />{t('documents.markdown.new')}</Button>
          </div>
        )}
      </div>
      <ul className="space-y-2 text-loam-700">
        {ideas.map((idea) => (
          <li key={idea} className="flex gap-2 border-b border-dashed border-loam-300 pb-2 last:border-0">
            <span aria-hidden className="text-leaf-600">✎</span>{idea}
          </li>
        ))}
      </ul>
    </div>
  )
}
