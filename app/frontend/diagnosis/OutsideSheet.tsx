import { Link } from '@inertiajs/react'
import { Camera, Compass, Footprints } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, buttonClass } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { Sheet } from '@/components/ui/Sheet'
import { t } from '@/lib/i18n'
import { uploadActions, useUploads } from '@/map/photos/upload'
import { watchPosition } from '@/relief/window/sensors'
import { wayTo, type LngLat, type NumberedRemark } from './model'

/** Close enough to look: a phone is right to a few metres at best. */
const THERE_M = 8

/**
 * « Aller voir dehors »: one remark taken along on the phone. What to look
 * at once there, the way to the spot, a photo kept on the map, and the
 * answer one comes back with: I change it, or it stays.
 */
export function OutsideSheet({ mapId, remark, canEdit, onKeep, onClose }: {
  mapId: number
  remark: NumberedRemark | null
  canEdit: boolean
  onKeep: (remark: NumberedRemark) => Promise<void>
  onClose: () => void
}) {
  return (
    <Sheet open={remark !== null} onClose={onClose} title={t('diagnosis.outside.title')}>
      {remark && <Visit key={remark.key} mapId={mapId} remark={remark} canEdit={canEdit} onKeep={onKeep} />}
    </Sheet>
  )
}

function Visit({ mapId, remark, canEdit, onKeep }: { mapId: number; remark: NumberedRemark; canEdit: boolean; onKeep: (remark: NumberedRemark) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const target = remark.featureIds[0]
  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-serif text-xl font-semibold text-prune-800">{remark.number}. {remark.title}</h3>
        <HandNote tone="leaf" className="mt-3 text-2xl">{remark.go}</HandNote>
      </div>
      {remark.point && <TheWay point={remark.point} number={remark.number} />}
      {canEdit && <KeepPhoto mapId={mapId} remark={remark} />}
      {canEdit && (
        <div className="grid gap-2 border-t border-loam-200 pt-4">
          <Button variant="leaf" size="lg" disabled={busy} onClick={() => { setBusy(true); void onKeep(remark).finally(() => setBusy(false)) }}>{t('diagnosis.outside.keep')}</Button>
          <Link href={target ? `/maps/${mapId}?feature=${target}` : `/maps/${mapId}`} className={buttonClass('secondary', 'lg')}>{t('diagnosis.outside.change')}</Link>
        </div>
      )}
    </div>
  )
}

function TheWay({ point, number }: { point: LngLat; number: number }) {
  const [guided, setGuided] = useState(false)
  const [here, setHere] = useState<LngLat | null>(null)
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    if (!guided) return
    return watchPosition((p) => setHere([p.lng, p.lat]), () => setRefused(true))
  }, [guided])

  const way = here && wayTo(here, point)
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-loam-900/10">
      <p className="flex items-center gap-2 text-loam-800" aria-live="polite">
        <Footprints className="h-5 w-5 shrink-0 text-leaf-600" aria-hidden />
        {refused && !way ? t('diagnosis.outside.no_position')
          : way ? (way.distance <= THERE_M ? t('diagnosis.outside.arrived') : t('diagnosis.outside.here', { distance: way.distance, direction: t(`diagnosis.directions.${way.direction}`) }))
            : guided ? t('diagnosis.outside.locating') : t('diagnosis.outside.go_there', { number })}
      </p>
      {!guided && <Button variant="secondary" className="mt-3 min-h-11" onClick={() => setGuided(true)}><Compass className="h-4 w-4" aria-hidden />{t('diagnosis.outside.locate')}</Button>}
    </div>
  )
}

function KeepPhoto({ mapId, remark }: { mapId: number; remark: NumberedRemark }) {
  const input = useRef<HTMLInputElement>(null)
  const [key, setKey] = useState<string | null>(null)
  const upload = useUploads().find((u) => u.key === key)
  const sending = upload?.status === 'pending' || upload?.status === 'uploading'
  const send = (files: FileList | null) => {
    if (!files?.length) return
    const [added] = uploadActions.add(mapId, Array.from(files), {
      featureId: remark.featureIds[0] ?? null, useDevicePosition: true,
      fallbackPosition: remark.point && { lng: remark.point[0], lat: remark.point[1] },
    })
    setKey(added)
  }
  return (
    <div>
      <Button variant="secondary" size="lg" className="w-full" disabled={sending} onClick={() => input.current?.click()}>
        <Camera className="h-5 w-5" aria-hidden />{sending ? `${upload.progress} %` : t('diagnosis.outside.photo')}
      </Button>
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label={t('diagnosis.outside.photo')}
        onChange={(e) => { send(e.target.files); e.target.value = '' }} />
      <p className="mt-2 text-sm text-loam-700" aria-live="polite">
        {upload?.status === 'done' || upload?.status === 'duplicate' ? t('diagnosis.outside.photo_saved') : upload?.status === 'error' ? (upload.message ?? t('diagnosis.outside.photo_error')) : null}
      </p>
    </div>
  )
}
