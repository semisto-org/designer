import { bbox as turfBbox, featureCollection } from '@turf/turf'
import { Check, CloudRain, MapPin, X } from 'lucide-react'
import { openHelp } from '@/components/help/openHelp'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { PlainButton } from '@/components/ui/PlainButton'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { openFirstHour } from '@/map/first_hour/FirstHourOverlay'
import { MissionList } from '@/map/first_hour/Missions'
import { useReliefOverlay } from '@/relief/overlayStore'
import type { TaskData } from '@/tasks/types'
import { useOutings } from './outings'
import { openOnly, useStudio } from './store'

/** « Dehors »: what the screen does not know, to go and see on the land. */
export function Outside() {
  return useStudio((s) => s.outsideOpen) ? <Card /> : null
}

function Card() {
  const editor = useEditor()
  const { missions, season, tasks, count, tick } = useOutings()
  const wet = useReliefOverlay(editor.map.id).mode === 'flow'
  const show = (task: TaskData) => {
    const ids = new Set(task.features?.map((f) => f.id))
    const here = editor.features.filter((f) => ids.has(f.properties.id))
    if (!here.length) return
    const [west, south, east, north] = turfBbox(featureCollection(here))
    editor.instance.fitBounds([[west, south], [east, north]], { padding: 160, maxZoom: 20, duration: 700 })
  }
  return (
    <section aria-label={t('studio.outside.title')} className="studio-card studio-outside pointer-events-auto">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-2xl text-prune-800">{t('studio.outside.title')}</h2>
          <p className="text-sm text-loam-700">{count ? t('studio.outside.intro') : t('studio.outside.nothing')}</p>
        </div>
        <IconButton label={t('common.close')} onClick={() => openOnly({})}><X aria-hidden /></IconButton>
      </header>
      <div className="mt-3 flex min-h-0 flex-col gap-4 overflow-y-auto">
        {missions && (
          <div className="flex flex-col gap-3">
            <MissionList data={missions} />
            <Button variant="leaf" size="sm" className="self-start" onClick={() => { openOnly({}); openFirstHour() }}>{t('place_reading.missions.open')}</Button>
          </div>
        )}
        {season && (
          <div className="flex flex-col gap-1.5">
            <h3 className="text-base font-semibold text-loam-900">{t(`journey.season.title.${season}`)}</h3>
            <p className="text-sm text-loam-700">{t(`journey.season.body.${season}`)}</p>
            <Button variant="leaf" size="sm" className="mt-1 self-start" onClick={() => openHelp('le-carnet-des-saisons')}>{t('journey.season.how')}</Button>
          </div>
        )}
        {wet && <p className="flex gap-2.5 text-sm text-loam-800"><CloudRain className="mt-0.5 h-5 w-5 shrink-0 text-prune-600" aria-hidden />{t('studio.outside.after_rain')}</p>}
        {tasks.length > 0 && (
          <ul className="flex flex-col">
            {tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-1 border-t border-loam-200 py-1 first:border-0">
                {editor.canEdit
                  ? <IconButton label={t('studio.outside.seen', { title: task.title })} onClick={() => void tick(task)} className="!text-leaf-700"><span className="grid h-5 w-5 place-items-center rounded-full ring-2 ring-leaf-500"><Check className="!h-3 !w-3 opacity-0 hover:opacity-100" aria-hidden /></span></IconButton>
                  : <MapPin className="mx-2.5 h-5 w-5 text-leaf-600" aria-hidden />}
                <PlainButton onClick={() => show(task)} title={t('studio.outside.show')} className="min-h-11 min-w-0 flex-1 rounded-lg px-1 text-left text-sm text-loam-900 hover:text-prune-700">{task.title}</PlainButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
