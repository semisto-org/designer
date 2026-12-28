import { Head, Link, router } from '@inertiajs/react'
import { Copy, Mail, MapPin, Navigation, Pencil, Phone, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MapViewHeader } from '@/components/map_views/MapViews'
import { Button, ButtonLink, buttonClass } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { CompanionEmpty } from '@/components/ui/Companion'
import { Field, Input } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { formatArea, localeTag, t } from '@/lib/i18n'
import { AddressSearch } from '@/map/data/AddressSearch'
import { installLocator } from '@/map/layers/locator'
import { useMapInstance } from '@/map/MapContext'
import { MapView } from '@/map/MapView'
import type { MapRole } from '@/types'
import type { GeocodeResult } from '@/types/map_data'

type Person = { name: string; role?: string; note?: string; phone?: string; email?: string }

type Info = {
  name: string
  address: string | null
  areaM2: number | null
  parcels: string[]
  point: [number, number] | null
  directionsUrl: string | null
  boundary: GeoJSON.Geometry | null
  region: { name: string | null; outline: GeoJSON.Geometry | null }
  people: Person[]
  profile: string | null
  owner: string
  team: string | null
  placeOwners: string[]
  createdAt: string | null
  publicView: { hidesAddress: boolean; hidesPlace: boolean } | null
}

type Props = {
  map: { id: number; name: string; role: MapRole | null; teamId: number | null; offerBuilder: boolean; timeEntries: boolean }
  info: Info
  canEdit: boolean
  canRename: boolean
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(done, { tone: 'success' })
  } catch {
    toast(t('map_info.place.copy_failed'), { tone: 'error' })
  }
}

/**
 * « Informations », a view of the project (Chris: « where is this place
 * again? »): the address with « Y aller », where the place lies in its
 * region, and the people who carry the project, with their phones and
 * e-mails for those who work on the map.
 */
export default function MapInfoPage({ map, info, canEdit, canRename }: Props) {
  return (
    <div>
      <Head title={`${t('map_info.title')} · ${map.name}`} />
      <MapViewHeader map={map} current="info" />
      <h1 className="text-3xl">{t('map_info.title')}</h1>
      <p className="mt-2 max-w-2xl text-loam-600">{t('map_info.intro')}</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <NameCard mapId={map.id} name={map.name} canRename={canRename} />
          <PlaceCard mapId={map.id} info={info} canEdit={canEdit} />
          <PeopleCard mapId={map.id} info={info} canEdit={canEdit} />
        </div>
        <div className="space-y-6 lg:col-span-2">
          <LocatorCard info={info} />
          <TeamCard info={info} />
        </div>
      </div>
    </div>
  )
}

/** The map's name: its owner renames it here (no longer in the editor's header). */
function NameCard({ mapId, name, canRename }: { mapId: number; name: string; canRename: boolean }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(name)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = () => { setValue(name); setError(null); setEditing(true) }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const next = value.trim()
    if (next === name) return setEditing(false)
    if (!next) return setError(t('maps.show.rename_blank'))
    setSaving(true)
    try {
      await api(`/maps/${mapId}`, { method: 'PATCH', body: { map: { name: next } } })
      toast(t('map_info.name.saved'), { tone: 'success' })
      setEditing(false)
      router.reload({ only: ['map', 'info'] })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('maps.show.rename_failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      {editing ? (
        <form onSubmit={save} className="space-y-3">
          <Field label={t('maps.show.rename_label')} error={error ?? undefined}>
            <Input value={value} onChange={(e) => setValue(e.target.value)} maxLength={120} autoFocus disabled={saving}
              onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false) }} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={saving}>{t('map_info.name.save')}</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={saving}>{t('map_info.place.cancel')}</Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-loam-500">{t('maps.show.rename_label')}</p>
            <p className="mt-1 break-words font-serif text-2xl leading-snug text-loam-900" data-testid="map-info-name">{name}</p>
          </div>
          {canRename && (
            <Button variant="ghost" size="sm" onClick={start}><Pencil className="h-4 w-4" aria-hidden />{t('maps.show.rename')}</Button>
          )}
        </div>
      )}
    </Card>
  )
}

function PlaceCard({ mapId, info, canEdit }: { mapId: number; info: Info; canEdit: boolean }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const coordinates = info.point && `${info.point[1].toFixed(5)}, ${info.point[0].toFixed(5)}`

  async function choose(result: GeocodeResult) {
    setSaving(true)
    try {
      // The outline, once drawn, keeps the map's centre: only a map without
      // one moves its point to the address found.
      const center = info.boundary ? undefined : [result.lng, result.lat]
      await api(`/maps/${mapId}`, { method: 'PATCH', body: { map: { address: result.label, center } } })
      toast(t('map_info.place.address_saved'), { tone: 'success' })
      setEditing(false)
      router.reload({ only: ['info'] })
    } catch {
      toast(t('map_info.place.address_failed'), { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl"><MapPin className="h-5 w-5 text-prune-600" aria-hidden />{t('map_info.place.title')}</h2>
        {canEdit && !editing && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" aria-hidden />{info.address ? t('map_info.place.edit_address') : t('map_info.place.add_address')}
          </Button>
        )}
      </div>

      {editing ? (
        <div className="mt-4 space-y-3">
          <AddressSearch label={t('map_info.place.find_address')} initialQuery={info.address ?? ''} onSelect={choose} />
          <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={saving}>{t('map_info.place.cancel')}</Button>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-start gap-2">
          {info.address ? (
            <p className="min-w-0 flex-1 font-serif text-2xl leading-snug text-loam-900" data-testid="map-info-address">{info.address}</p>
          ) : (
            <p className="min-w-0 flex-1 text-loam-500">{t('map_info.place.no_address')}</p>
          )}
          {info.address && (
            <IconButton label={t('map_info.place.copy_address')} size="sm" onClick={() => copy(info.address!, t('map_info.place.copied_address'))}>
              <Copy />
            </IconButton>
          )}
        </div>
      )}

      {info.directionsUrl && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <a href={info.directionsUrl} target="_blank" rel="noreferrer noopener" className={buttonClass('leaf', 'lg')}>
            <Navigation className="h-5 w-5" aria-hidden />{t('map_info.place.go')}
          </a>
          <HandNote tone="loam" arrow="left">{t('map_info.place.go_hint')}</HandNote>
        </div>
      )}

      <dl className="mt-6 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
        {coordinates && (
          <div>
            <dt className="text-loam-500">{t('map_info.place.coordinates')}</dt>
            <dd className="mt-0.5 flex items-center gap-1 font-medium tabular-nums text-loam-900">
              {coordinates}
              <IconButton label={t('map_info.place.copy_coordinates')} size="sm" onClick={() => copy(coordinates, t('map_info.place.copied_coordinates'))}>
                <Copy />
              </IconButton>
            </dd>
          </div>
        )}
        {info.areaM2 != null && info.areaM2 > 0 && (
          <div>
            <dt className="text-loam-500">{t('map_info.place.area')}</dt>
            <dd className="mt-0.5 font-medium text-loam-900">{formatArea(info.areaM2)}</dd>
          </div>
        )}
        {info.region.name && (
          <div>
            <dt className="text-loam-500">{t('map_info.place.region')}</dt>
            <dd className="mt-0.5 font-medium text-loam-900">{info.region.name}</dd>
          </div>
        )}
        {info.parcels.length > 0 && (
          <div className="sm:col-span-2">
            <dt className="text-loam-500">{t('map_info.place.parcels')}</dt>
            <dd className="mt-0.5 break-words font-medium text-loam-900">{info.parcels.join(' · ')}</dd>
          </div>
        )}
      </dl>

      {info.publicView && (
        <p className="mt-5 text-sm text-loam-500">
          {info.publicView.hidesPlace ? t('map_info.place.public_hides_place')
            : info.publicView.hidesAddress ? t('map_info.place.public_hides_address')
              : t('map_info.place.public_shows_address')}
        </p>
      )}
    </Card>
  )
}

const roleLabel = (role: string) => t(`journey.project.sections.who.fields.people.item.role.options.${role}`)

function PeopleCard({ mapId, info, canEdit }: { mapId: number; info: Info; canEdit: boolean }) {
  const sheet = `/maps/${mapId}/project`
  if (info.people.length === 0) {
    return canEdit ? (
      <CompanionEmpty
        title={t('map_info.people.empty_title')}
        why={t('map_info.people.empty_why')}
        action={<ButtonLink href={sheet} variant="secondary">{t('map_info.people.open_sheet')}</ButtonLink>}
      />
    ) : (
      <Card>
        <h2 className="flex items-center gap-2 text-xl"><Users className="h-5 w-5 text-prune-600" aria-hidden />{t('map_info.people.title')}</h2>
        <p className="mt-3 text-sm text-loam-500">{t('map_info.people.empty_viewer')}</p>
      </Card>
    )
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl"><Users className="h-5 w-5 text-prune-600" aria-hidden />{t('map_info.people.title')}</h2>
        {canEdit && (
          <Link href={sheet} className="text-sm font-medium text-prune-700 hover:text-prune-900">{t('map_info.people.edit_in_sheet')}</Link>
        )}
      </div>
      <ul className="mt-4 divide-y divide-loam-100">
        {info.people.map((person, i) => (
          <li key={`${person.name}-${i}`} className="py-3 first:pt-0 last:pb-0" data-testid="map-info-person">
            <p className="font-medium text-loam-900">
              {person.name}
              {person.role && <span className="font-normal text-loam-500"> · {roleLabel(person.role)}</span>}
            </p>
            {person.note && <p className="text-sm text-loam-600">{person.note}</p>}
            {canEdit && (
              person.phone || person.email ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {person.phone && (
                    <a href={`tel:${person.phone.replace(/[^\d+]/g, '')}`} aria-label={t('map_info.people.call', { name: person.name })} className={buttonClass('secondary', 'sm')}>
                      <Phone className="h-4 w-4" aria-hidden />{person.phone}
                    </a>
                  )}
                  {person.email && (
                    <a href={`mailto:${person.email}`} aria-label={t('map_info.people.write', { name: person.name })} className={buttonClass('secondary', 'sm', 'max-w-full')}>
                      <Mail className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{person.email}</span>
                    </a>
                  )}
                </div>
              ) : <p className="mt-1 text-sm text-loam-500">{t('map_info.people.no_contact')}</p>
            )}
          </li>
        ))}
      </ul>
      {info.profile && (
        <p className="mt-4 text-sm text-loam-600">
          {t('map_info.people.profile', { value: t(`journey.project.sections.who.fields.profile.options.${info.profile}`) })}
        </p>
      )}
      <p className="mt-4 text-sm text-loam-500">{canEdit ? t('map_info.people.private_editor') : t('map_info.people.private_viewer')}</p>
    </Card>
  )
}

function LocatorCard({ info }: { info: Info }) {
  const region = info.region.name
  return (
    <Card>
      <h2 className="text-xl">{t('map_info.locator.title')}</h2>
      {info.point ? (
        <>
          <div className="relative mt-4 aspect-[4/3] overflow-hidden rounded-xl ring-1 ring-loam-200" role="img" aria-label={t('map_info.locator.label', { region: region ?? info.name })}>
            <MapView className="absolute inset-0" center={info.point} zoom={9} compact scalePosition="bottom-right">
              <Locator info={info} />
            </MapView>
          </div>
          <p className="mt-2 text-sm text-loam-600">{t('map_info.locator.dot', { name: info.name })}</p>
        </>
      ) : (
        <p className="mt-3 text-sm text-loam-500">{t('map_info.locator.no_point')}</p>
      )}
    </Card>
  )
}

/** Draws the region and the place on the small map, once its style is ready. */
function Locator({ info }: { info: Info }) {
  const instance = useMapInstance()
  useEffect(() => {
    if (!instance || !info.point) return
    const install = () => installLocator(instance, { point: info.point!, boundary: info.boundary, region: info.region.outline })
    if (instance.isStyleLoaded()) install()
    else instance.once('load', install)
  }, [instance, info])
  return null
}

function TeamCard({ info }: { info: Info }) {
  return (
    <Card>
      <h2 className="text-xl">{t('map_info.team.title')}</h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="text-loam-500">{t('map_info.team.owner')}</dt>
          <dd className="mt-0.5 font-medium text-loam-900">{info.owner}</dd>
        </div>
        {info.team && (
          <div>
            <dt className="text-loam-500">{t('map_info.team.team')}</dt>
            <dd className="mt-0.5 font-medium text-loam-900">{info.team}</dd>
          </div>
        )}
        {info.placeOwners.length > 0 && (
          <div>
            <dt className="text-loam-500">{t('map_info.team.place_owners')}</dt>
            <dd className="mt-0.5 font-medium text-loam-900">{info.placeOwners.join(', ')}</dd>
          </div>
        )}
      </dl>
      {info.createdAt && (
        <p className="mt-4 text-sm text-loam-500">
          {t('map_info.team.since', { date: new Date(info.createdAt).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }) })}
        </p>
      )}
    </Card>
  )
}
