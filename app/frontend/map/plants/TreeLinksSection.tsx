import { Fence, Home, Link2, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Input } from '@/components/ui/Field'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { isNeighbour, neighbourToStore, outsideBoundary } from '@/map/plants/neighbour'
import { numberProperty, ownProperties } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import type { MapFeature } from '@/types'
import type { PlantSearchResult, SpeciesSummary } from '@/types/plants'

/**
 * Two things a tree's sheet says about where it belongs:
 * - « Chez le voisin » (plants and existing trees, Eric at Barsy): it shades
 *   and shows in 3D, but leaves the palette, the counts and the budget.
 *   Outside the boundary it is ticked on its own; the box corrects it.
 * - « Espèce du catalogue » (existing trees, Eric: they only had a text
 *   field): linked, the tree joins its species' row in the palette.
 * - « En pot, rentrée l'hiver » (plants, Eric's basil): no longer « à
 *   risque » for the cold; a frost forecast says to bring it in instead.
 */
export default function TreeLinksSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const boundary = editor.map.boundary
  const neighbour = isNeighbour(feature, boundary)
  const outside = outsideBoundary(feature, boundary)

  const save = async (patch: Record<string, unknown>) => {
    const properties = ownProperties(feature)
    for (const [key, value] of Object.entries(patch)) {
      if (value == null) delete properties[key]
      else properties[key] = value
    }
    try {
      await editor.updateFeature(feature.properties.id, { properties })
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  return (
    <section className="space-y-3 border-t border-loam-100 pt-3 text-sm">
      {feature.properties.kind === 'existing_tree' && <TreeSpecies feature={feature} onSave={save} />}
      <label className="flex items-start gap-2.5 text-loam-700">
        <input
          type="checkbox"
          checked={neighbour}
          disabled={!editor.canEdit}
          onChange={(e) => void save({ neighbour: neighbourToStore(e.target.checked, feature, boundary) })}
          className="mt-0.5 h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
        />
        <span>
          <span className="flex items-center gap-1.5 font-medium text-loam-800"><Fence className="h-4 w-4 text-loam-500" aria-hidden />{t('plants.neighbour.label')}</span>
          <span className="block text-loam-500">
            {neighbour ? t(outside ? 'plants.neighbour.outside' : 'plants.neighbour.marked') : t(outside ? 'plants.neighbour.kept' : 'plants.neighbour.hint')}
          </span>
        </span>
      </label>
      {feature.properties.kind === 'plant' && (
        <label className="flex items-start gap-2.5 text-loam-700">
          <input
            type="checkbox"
            checked={feature.properties.potted === true}
            disabled={!editor.canEdit}
            onChange={(e) => void save({ potted: e.target.checked ? true : null })}
            className="mt-0.5 h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
          />
          <span>
            <span className="flex items-center gap-1.5 font-medium text-loam-800"><Home className="h-4 w-4 text-loam-500" aria-hidden />{t('plants.potted.label')}</span>
            <span className="block text-loam-500">{t('plants.potted.hint')}</span>
          </span>
        </label>
      )}
    </section>
  )
}

function TreeSpecies({ feature, onSave }: { feature: MapFeature; onSave: (patch: Record<string, unknown>) => Promise<void> }) {
  const editor = useEditor()
  const { data } = usePlanting(editor.map.id)
  const speciesId = numberProperty(feature, 'species_id')
  const linked = speciesId != null ? data?.species[String(speciesId)] : undefined
  const text = typeof feature.properties.species === 'string' ? feature.properties.species : ''
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<SpeciesSummary[] | null>(null)
  const typed = query.trim()

  // The text already typed is the first guess.
  useEffect(() => { if (open && !query) setQuery(text) }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || typed.length < 2) { setResults(null); return }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api<PlantSearchResult>(`/plants?${new URLSearchParams({ q: typed })}`, { signal: controller.signal })
        .then((r) => setResults(r.results.slice(0, 6)))
        .catch(() => undefined)
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [open, typed])

  const choose = async (species: SpeciesSummary) => {
    await onSave({ species_id: species.id, species: species.commonName ?? species.latinName })
    setOpen(false)
    setQuery('')
  }

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-loam-500">{t('plants.tree_species.title')}</h3>
      {speciesId != null ? (
        <div className="flex items-center gap-2 rounded-lg bg-leaf-50 px-3 py-2">
          <Link2 className="h-4 w-4 shrink-0 text-leaf-600" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-loam-900">{linked?.commonName ?? linked?.latinName ?? text}</span>
            {linked?.latinName && <span className="block truncate text-loam-500">{linked.latinName}</span>}
          </span>
          {editor.canEdit && (
            <IconButton size="sm" label={t('plants.tree_species.unlink')} onClick={() => void onSave({ species_id: null })}>
              <X aria-hidden />
            </IconButton>
          )}
        </div>
      ) : (
        <p className="text-loam-600">{t(text ? 'plants.tree_species.text_only' : 'plants.tree_species.none', { text })}</p>
      )}
      {editor.canEdit && !open && (
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          <Search className="h-4 w-4" aria-hidden />
          {t(speciesId != null ? 'plants.tree_species.change' : 'plants.tree_species.link')}
        </Button>
      )}
      {open && (
        <div className="space-y-2">
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('plants.tree_species.placeholder')}
            aria-label={t('plants.tree_species.placeholder')}
          />
          {results && results.length === 0 && <p className="text-loam-500">{t('plants.tree_species.no_result')}</p>}
          {results && results.length > 0 && (
            <ul className="divide-y divide-loam-100 rounded-lg ring-1 ring-loam-100">
              {results.map((species) => (
                <li key={species.id}>
                  <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => void choose(species)}>
                    <span className="truncate">{species.commonName ?? species.latinName}</span>
                    {species.commonName && <span className="truncate font-normal text-loam-500">{species.latinName}</span>}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setQuery('') }}>{t('plants.tree_species.cancel')}</Button>
        </div>
      )}
    </div>
  )
}
