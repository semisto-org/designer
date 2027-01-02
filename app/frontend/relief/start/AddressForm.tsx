import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { elides, townOf } from '@/lib/placeName'
import { AddressSearch } from '@/map/data/AddressSearch'
import type { MapData } from '@/types'

/** The name a map has from its address, when nobody gave it one (Map.name_for_address). */
function nameFor(address: string | null): string {
  const town = townOf(address ?? '')
  if (!town) return t('trials.map_name')
  return t(elides(town) ? 'trials.map_name_elided' : 'trials.map_name_in', { town })
}

/** Where the land is, said for the first time or put right: the map goes there, and its name with it when it came from the address. */
export function AddressForm({ map, size, onPlace }: { map: MapData; size?: 'lg'; onPlace: () => Promise<void> }) {
  const [going, setGoing] = useState(false)
  return (
    <>
      <AddressSearch
        size={size} regionId={map.region.id} label={t('relief_start.address.label')} placeholder={t('relief_start.address.placeholder')} submitLabel={t('relief_start.address.submit')}
        onSelect={({ lng, lat, label, zoom }) => {
          setGoing(true)
          const named = map.role === 'owner' && !!map.address && map.name === nameFor(map.address) ? { name: nameFor(label) } : {}
          api(`/maps/${map.id}`, { method: 'PATCH', body: { map: { address: label, center: [lng, lat], zoom, ...named } } })
            .then(onPlace)
            .catch(() => toast(t('relief_start.address.failed'), { tone: 'error' }))
            .finally(() => setGoing(false))
        }}
      />
      {going && <Loader2 className="mt-4 size-6 animate-spin text-prune-700" aria-hidden />}
    </>
  )
}
