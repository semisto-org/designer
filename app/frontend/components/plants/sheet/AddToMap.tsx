import { router } from '@inertiajs/react'
import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { ButtonLink } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { RowButton } from '@/components/ui/RowButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { MapForSpecies } from '@/types/plants'

/** « Où la planter ? »: one touch puts the plant in the palette of one of the person's maps. */
export function AddToMap({ open, onClose, speciesId, name, maps }: { open: boolean; onClose: () => void; speciesId: number; name: string; maps: MapForSpecies[] }) {
  const [added, setAdded] = useState<number[]>([])
  const [busy, setBusy] = useState(false)

  async function add(map: MapForSpecies) {
    setBusy(true)
    try {
      await api(`/maps/${map.id}/palette_items`, { method: 'POST', body: { palette_item: { species_id: speciesId } } })
      setAdded((ids) => [...ids, map.id])
      onClose()
      toast(t('plant_page.add.done', { plant: name, map: map.name }), {
        tone: 'success', action: { label: t('plant_page.add.open'), run: () => router.visit(`/maps/${map.id}?panel=palette`), roomy: true },
      })
    } catch {
      // The dialog hides what is under it: closed first, so the message is read.
      onClose()
      toast(t('plant_page.add.error'), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={t('plant_page.add.title')}>
      {maps.length === 0 ? (
        <div className="space-y-4 text-base text-loam-700">
          <p>{t('plant_page.add.no_maps')}</p>
          <ButtonLink href="/maps/new" size="lg">{t('plant_page.add.new_map')}</ButtonLink>
        </div>
      ) : (
        <>
          <p className="text-base text-loam-700">{t('plant_page.add.intro')}</p>
          <ul className="mt-3 divide-y divide-loam-200">
            {maps.map((map) => {
              const there = map.inPalette || added.includes(map.id)
              return (
                <li key={map.id}>
                  <RowButton
                    disabled={busy}
                    onClick={() => (there ? router.visit(`/maps/${map.id}?panel=palette`) : add(map))}
                    className="min-h-14 items-center justify-between px-2 py-2 text-base"
                  >
                    <span className="min-w-0 truncate font-semibold text-loam-900">{map.name}</span>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 ${there ? 'text-leaf-700' : 'text-prune-700'}`}>
                      {there ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                      {t(there ? 'plant_page.add.already' : 'plant_page.add.add')}
                    </span>
                  </RowButton>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Dialog>
  )
}
