import { useEffect, useRef, useState, type ComponentType, type Ref, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { t } from '@/lib/i18n'
import { importInPlace } from '@/lib/staleChunks'
import type { ReliefController } from '@/relief/controller'
import type { StudioHandle } from '@/relief/elements/ElementStudio'
import type { MapFeature } from '@/types'
import type { Return } from './returns.ts'
import type { Phased } from './types.ts'
import './fieldDay.css'

export type FieldDayHandle = {
  /** An element touched on the land while the notebook is open. */
  touched: (id: number | null) => void
}
export type FieldDayProps = {
  ref?: Ref<FieldDayHandle>
  map: { id: number; name: string }
  controller: RefObject<ReliefController | null>
  studio: RefObject<StudioHandle | null>
  elements: MapFeature[]
  touch: boolean
  canEdit: boolean
  open: boolean
  /** Whether the ribbon can be pulled now: no other tool holds the page. */
  free: boolean
  onOpen: (open: boolean) => void
  /** The work whose stakes it opens on, when one comes back from its printed page. */
  first: number[] | null
  /** The land as it is, or the project on it. */
  onToday: (today: boolean) => void
  onFeatures: (features: MapFeature[]) => void
}
/**
 * `onReturn`: one came back and changed the plan; `again` goes up when
 * « Annuler » or « Rétablir » touched the tasks too. `phased`: the phases
 * just kept, which can still be taken back once the notebook was closed.
 */
export type BookProps = FieldDayProps & { onReturn: (made: Return) => void; again: number; phased: Phased | null; onPhased: (made: Phased | null) => void }

let notebook: ComponentType<BookProps> | null = null
/** The whole notebook at once, its words and its page maker with it: once open, it needs no connection to make the page one takes away. */
const fetchNotebook = async () => (notebook ??= (await importInPlace(() => import('./Book.tsx'))).default)
const serverAnswers = () => fetch('/up', { cache: 'no-store' }).then((response) => response.ok).catch(() => false)

/** « Ce samedi »: from the 3D view, a ribbon to pull, and the notebook opens on what to do first on this land. Nothing of it is fetched before. */
export default function FieldDay(props: FieldDayProps) {
  const { map, elements, open, free, onOpen } = props
  const [Book, setBook] = useState<ComponentType<BookProps> | null>(() => notebook)
  const [pulling, setPulling] = useState(false)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  async function pull() {
    if (pulling) return
    setPulling(true)
    try {
      const found = await fetchNotebook()
      if (!here.current) return
      setBook(() => found)
      if (!open) onOpen(true)
    } catch {
      // The land stays as it is; when the server answers, it is this page that has grown old.
      const answers = await serverAnswers()
      if (!here.current) return
      onOpen(false)
      if (answers) toast(t('field_day.ribbon.old'), { tone: 'error', action: { label: t('field_day.ribbon.reload'), run: () => window.location.reload() } })
      else toast(t('field_day.ribbon.lost'), { tone: 'error' })
    } finally {
      if (here.current) setPulling(false)
    }
  }
  // The address asked for the stakes of a work: nobody has to pull the ribbon.
  useEffect(() => { if (open && !Book) void pull() }, [open, Book]) // eslint-disable-line react-hooks/exhaustive-deps

  // « Annuler » works with the notebook closed too: what a return ticked follows from here.
  const returns = useRef<Return[]>([])
  const [again, setAgain] = useState(0)
  const [phased, setPhased] = useState<Phased | null>(null)
  useEffect(() => {
    if (returns.current.length) void Promise.all(returns.current.map((made) => made.follow(elements).catch(() => false))).then((told) => { if (here.current && told.some(Boolean)) setAgain((n) => n + 1) })
  }, [elements])

  if (open && Book) return <Book key={map.id} {...props} again={again} phased={phased} onPhased={setPhased} onReturn={(made) => { returns.current.push(made) }} />
  return free || open ? <Ribbon pulling={pulling} onPull={() => void pull()} /> : null
}

/** The Saturday to come, as FieldDay.saturday counts it. */
function saturday(): Date {
  const day = new Date()
  day.setDate(day.getDate() + ((6 - day.getDay() + 7) % 7))
  return day
}

function Ribbon({ pulling, onPull }: { pulling: boolean; onPull: () => void }) {
  const day = saturday()
  return (
    <Button
      variant="ghost" onClick={onPull} aria-label={t('field_day.ribbon.open')} title={t('field_day.ribbon.open')} aria-busy={pulling}
      className="field-hang group absolute! right-(--scene-right) top-0 z-20 h-24 w-24 items-start! p-0! drop-shadow-[0_4px_8px_rgb(26_26_26/0.28)] hover:bg-transparent!"
    >
      <span className={`field-ribbon flex w-full flex-col items-center gap-0.5 bg-humus-400 px-1 pb-4 pt-3 font-hand font-bold leading-[0.95] text-loam-950 transition-[height] duration-200 ${pulling ? 'h-[calc(100%+14px)]' : 'h-full group-hover:h-[calc(100%+6px)]'}`}>
        <span className="text-[1.45rem]">{t('field_day.ribbon.this_saturday')}</span>
        <span className="text-xl font-semibold">{day.toLocaleDateString(document.documentElement.lang || 'fr', { day: 'numeric', month: 'short' })}</span>
      </span>
    </Button>
  )
}
