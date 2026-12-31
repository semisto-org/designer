import { router } from '@inertiajs/react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { cable } from '@/lib/cable'
import { t } from '@/lib/i18n'
import { StepRefused } from '@/map/editor/history'
import { editOf, walkActOf, type WalkStep } from '@/map/editor/walkSteps'
import { cameraFlash } from '@/map/presentation/flash'
import { WalkBook } from '../book.ts'
import { lookedAt } from '../near.ts'
import { Glide } from '../page/glide.ts'
import { saidBy } from '../said.ts'
import type { WalkDesk, WalkStop } from '../types.ts'
import { Answers } from './Answers.tsx'
import { pictureOf } from './picture.ts'
import { Strip } from './Strip.tsx'
import { WalkTab } from './WalkTab.tsx'
import type { WalkProps } from './types.ts'
import './strip.css'

const nothing = async () => {}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join('')

/** How a step to the walk is called in « Annuler » and in the thread of steps. */
function calledAs(step: WalkStep, stops: readonly WalkStop[]): string {
  if (step.is === 'moved') return t('relief_walk.steps.moved')
  if (step.is === 'kept' || step.is === 'removed') return t(`relief_walk.steps.${step.is}`, { name: step.stop.name })
  const name = step.to.name ?? stops.find((stop) => stop.id === step.id)?.name ?? ''
  if ('name' in step.to) return t('relief_walk.steps.renamed', { name })
  if ('sentence' in step.to) return t('relief_walk.steps.written', { name })
  return t('view' in step.to ? 'relief_walk.steps.retaken' : 'relief_walk.steps.before', { name })
}

/**
 * « La balade »: a few stops kept by going there, for someone the garden is
 * for. The tab at the top of the page, the thread the stops hang from, and
 * what the client wrote, at its place on the land.
 */
export default function Walk({ map, controller, land, elements, whatIs, project, aside, acts, open, onOpen, free }: WalkProps) {
  const [book] = useState(() => new WalkBook(({ method, path, body }) => api<WalkDesk>(`/maps/${map.id}/client_walk${path}`, { method, body })))
  const desk = useSyncExternalStore(book.subscribe, book.get)
  const [shown, setShown] = useState<string | null>(null)
  const [making, setMaking] = useState(false)
  const latest = useRef({ acts, elements, whatIs, project })
  latest.current = { acts, elements, whatIs, project }
  const { history } = land

  useEffect(() => { void book.load().catch(() => {}) }, [book])

  // ---- What a client writes comes without asking again; the channel only says that something moved.
  const [came, setCame] = useState<number | null>(null)
  useEffect(() => {
    let timer = 0
    const subscription = cable().subscriptions.create({ channel: 'ClientChatChannel', map_id: map.id }, {
      received: (said: { type?: string; id?: number }) => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => void book.load().then(() => { if (said.id != null && said.type !== 'delete') setCame(said.id) }).catch(() => {}), 60)
      },
    })
    return () => { window.clearTimeout(timer); subscription.unsubscribe() }
  }, [book, map.id])

  // ---- Every change is a step of the same « Annuler » as what is drawn.
  const does = useCallback(async (step: WalkStep) => {
    const token = crypto.randomUUID()
    history.record({ label: calledAs(step, book.get()?.stops ?? []), walk: step, token, undo: nothing, redo: nothing })
    try {
      await book.act(walkActOf(step, 'redo'))
    } catch (error) {
      history.drop(token)
      await book.load().catch(() => {})
      toast(saidBy(error, t('relief_walk.failed')), { tone: 'error' })
    }
  }, [book, history])
  useEffect(() => {
    history.rewalk = async (step, direction) => {
      try {
        await book.act(walkActOf(step, direction))
      } catch (error) {
        await book.load().catch(() => {})
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) throw new StepRefused(saidBy(error, t('relief_walk.failed')))
        throw new Error(t('relief_walk.failed'))
      }
      setShown((id) => (book.get()?.stops.some((stop) => stop.id === id) ? id : null))
    }
    return () => { history.rewalk = undefined }
  }, [book, history])

  // ---- One gesture: the stop is where one is, with a name read on the land.
  const keeping = useRef(false)
  const keep = useCallback(async () => {
    const { acts, elements, whatIs, project } = latest.current
    const sight = acts.sight()
    const stops = book.get()?.stops
    if (!sight || !stops || keeping.current) return
    keeping.current = true
    try {
      const about = lookedAt(elements.flatMap(({ geometry, properties: p }) => (p.status === 'active' && (!sight.today || !(p.properties as { planned?: boolean } | undefined)?.planned)
        ? [{ id: p.id, layer: p.layer, kind: p.kind, named: !!p.name?.trim(), geometry }] : [])), sight.view.center)
      const name = (about != null && whatIs(about)) || t('relief_walk.strip.stop', { number: stops.length + 1 })
      const picture = await pictureOf(controller.current)
      cameraFlash()
      const stop: WalkStop = {
        id: newId(), sentence: '', ...sight, picture,
        name: stops.some((other) => other.name === name) ? t('relief_walk.strip.stop', { number: stops.length + 1 }) : name,
        // The first time the garden shows, it comes over the land as it is.
        compare: project && !sight.today && !stops.some((other) => other.today || other.compare),
      }
      setShown(stop.id)
      await does({ is: 'kept', stop, at: stops.length })
    } finally {
      keeping.current = false
    }
  }, [book, controller, does])

  const edit = useCallback((stop: WalkStop, to: Partial<WalkStop>) => {
    const step = editOf(stop, to)
    if (step) void does(step)
  }, [does])
  const retake = useCallback(async (stop: WalkStop) => {
    const sight = latest.current.acts.sight()
    if (!sight) return
    const picture = await pictureOf(controller.current)
    cameraFlash()
    edit(stop, { ...sight, picture, ...(sight.today ? { compare: false } : {}) })
  }, [controller, edit])

  // ---- Going to a stop: the eye glides there, and the land wears its year.
  const glide = useMemo(() => new Glide(() => controller.current, window.matchMedia('(prefers-reduced-motion: reduce)').matches), [controller])
  useEffect(() => {
    // The hand on the land always wins.
    const off = (event: Event) => { if (event.target instanceof HTMLCanvasElement) glide.stop() }
    window.addEventListener('pointerdown', off, true)
    window.addEventListener('wheel', off, { capture: true, passive: true })
    return () => { glide.stop(); window.removeEventListener('pointerdown', off, true); window.removeEventListener('wheel', off, true) }
  }, [glide])
  const go = useCallback((stop: WalkStop) => {
    setShown(stop.id)
    latest.current.acts.dress(stop)
    void glide.to(stop.view)
  }, [glide])
  const goToPlace = useCallback((at: [number, number]) => {
    const from = controller.current?.sharedView()
    if (from) void glide.to({ ...from, center: at, zoom: Math.max(from.zoom, 19), pitch: Math.min(62, Math.max(40, from.pitch)) })
  }, [controller, glide])

  /** What the client would open, made now and looked at first. */
  const see = useCallback(async () => {
    setMaking(true)
    try {
      const { path } = await api<{ path: string }>(`/maps/${map.id}/client_walk/editions`, { method: 'POST', body: { exaggeration: latest.current.acts.heights() } })
      router.visit(path, { onFinish: () => setMaking(false) })
    } catch (error) {
      setMaking(false)
      toast(saidBy(error, t('relief_walk.failed')), { tone: 'error' })
    }
  }, [map.id])

  /** The copy is made of the stops read in the slip and given at once: a walk that changed meanwhile is read again first. */
  const giveAgain = useCallback(async () => {
    const [desk, to] = [book.get(), book.get()?.links[0]]
    if (!desk || !to) return
    try {
      const { id } = await api<{ id: number }>(`/maps/${map.id}/client_walk/editions`, { method: 'POST', body: { exaggeration: latest.current.acts.heights(), version: desk.version } })
      const { walk } = await api<{ walk: WalkDesk }>(`/maps/${map.id}/client_walk/links`, { method: 'POST', body: { edition_id: id, guest_id: to.guestId } })
      book.learn(walk)
      toast(t('relief_walk.give.updated'), { tone: 'success' })
    } catch (error) {
      await book.load().catch(() => {})
      toast(saidBy(error, t('relief_walk.give.failed')), { tone: 'error' })
    }
  }, [book, map.id])

  if (!desk || !(desk.open || desk.links.length || desk.answers.length || desk.elsewhere)) return null
  const waiting = desk.answers.filter((answer) => !answer.answered && !answer.look)
  return (
    <>
      {free && !open && <WalkTab stops={desk.stops} answers={waiting.length + (desk.elsewhere?.count ?? 0)} onPull={() => onOpen(true)} />}
      {open && (
        <Strip
          mapId={map.id} desk={desk} shown={shown} onShown={setShown} canCompare={project} aside={aside} making={making} here={acts.sight} onToday={acts.show}
          onKeep={() => void keep()} onGo={go} onEdit={edit} onRetake={(stop) => void retake(stop)} onDo={(step) => void does(step)}
          onSee={() => void see()} onGiveAgain={giveAgain} onDesk={(next) => book.learn(next)} onClose={() => { setShown(null); onOpen(false) }}
        />
      )}
      <Answers map={map} controller={controller} answers={desk.answers} elsewhere={desk.elsewhere} open={open} came={came} onSeen={() => setCame(null)} onDesk={(next) => book.learn(next)} onGo={goToPlace} reload={() => book.load()} />
    </>
  )
}
