import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from '@/components/ui/toast'
import { tf as t } from '@/lib/content'
import { showVariant, shownVariantId, useVariants, variantStore } from '@/map/variants/store'
import type { MapVariant } from '@/map/variants/variants'
import type { IdeaDone } from '@/relief/keep/keeper'
import { openedOn } from './reopen.ts'
import { failedSaid } from './say.ts'
import { Tab } from './Tab.tsx'
import { across, type Half, type IdeasProps } from './types.ts'
import { useThrown } from './useThrown.ts'
import './ideas.css'

const TwoIdeas = lazy(() => import('./TwoIdeas.tsx'))

const there = (id: number | null) => id != null && variantStore.get().variants.some((idea) => idea.id === id)

/**
 * A sheet of tracing paper that hangs beside « Ce samedi »: one pull and the
 * plan stands twice, side by side; the copy is the one to try things in.
 */
export default function Ideas(props: IdeasProps): ReactNode {
  const { map, land, half, onHalf, acts, free } = props
  const variants = useVariants((s) => s.variants)
  /** The two as they were before the page was loaded again. */
  const [before] = useState(() => openedOn(map.id))
  /** The idea in the other half. */
  const [other, setOther] = useState<number | null>(before?.other ?? null)
  const [starting, setStarting] = useState(false)
  const several = variants.length > 1
  const { thrown, ask, sure } = useThrown(map.id, variants)
  /** What there is to say once the new idea stands beside the plan. */
  const told = useRef<(() => void) | null>(null)
  const onStanding = useCallback(() => { told.current?.(); told.current = null }, [])
  /** What one was looking at, when an idea comes or goes. */
  const seen = useRef<{ worked: number | null; other: number | null; half: Half | null; free: boolean }>(null!)
  seen.current = { worked: shownVariantId(), other, half, free }

  const undo = (token: string) => ({ label: t('relief_ideas.undo'), roomy: true, run: () => { land.keeper.current?.takeBack(token).catch(tellFailed) } })
  const tellFailed = (error: unknown) => toast(failedSaid(error), { tone: 'error' })

  /** Another idea, from the one whose menu this is, or the one looked at: that one stays as it is. */
  async function start(from = shownVariantId()) {
    const keeper = land.keeper.current
    if (starting || !keeper) return
    setStarting(true)
    acts.clear()
    try {
      const token = await keeper.begin(from)
      const tell = () => toast(t('relief_ideas.started'), { action: undo(token) })
      if (half) tell()
      else told.current = tell
    } catch (error) {
      setStarting(false)
      tellFailed(error)
    }
  }

  async function takeBack(idea: { id: number; name: string }) {
    try {
      const token = await land.keeper.current?.act({ is: 'back', id: idea.id })
      if (token) toast(t('relief_ideas.thrown.came_back', { name: idea.name }), { tone: 'success', action: undo(token) })
    } catch (error) { tellFailed(error) }
  }

  // ---- An idea comes or goes, by the hand, « Annuler » or « Rétablir »: what lies side by side follows.
  const follow = useRef<(done: IdeaDone) => void | Promise<void>>(() => {})
  follow.current = ({ step, direction }) => {
    if (step.is === 'kept' || step.is === 'named') return
    const comes = (step.is === 'thrown') === (direction === 'undo')
    if (comes) return beside(step.id, step.is === 'begun' ? { from: step.from ?? step.plan } : null)
    leave(step.id, step.is === 'begun' ? step.from : null)
  }
  useEffect(() => {
    // Several steps in a row: each finds the page as the one before left it.
    let [turn, waiting]: [Promise<unknown>, number] = [Promise.resolve(), 0]
    land.acted.current = (done) => {
      const one = waiting ? turn.then(() => follow.current(done)) : Promise.resolve(follow.current(done))
      waiting++
      turn = one.catch(() => {}).then(() => new Promise((drawn) => setTimeout(drawn))).then(() => { waiting-- })
    }
    return () => { land.acted.current = null }
  }, [land])

  /** It lies beside the plan once its plants have grown. `begun`: it is the one to draw in, beside the idea it was copied from. */
  async function beside(id: number, begun: { from: number | null } | null) {
    try {
      await acts.reload()
    } finally {
      setStarting(false)
    }
    const { worked, other: with_, half: open, free: mayOpen } = seen.current
    if (!there(id) || (!open && !mayOpen && !begun)) return
    const kept = variantStore.get().variants.find((idea) => idea.retained && idea.id !== id)?.id ?? null
    if (!begun) {
      if (open) return id === worked ? undefined : setOther(id)
      setOther(id)
      if (worked != null) showVariant(worked)
      return onHalf(kept === worked ? 'first' : 'second')
    }
    // The plan never leaves the page for a new idea: it takes the place of the other one.
    const stays = open && (kept === worked || kept === with_) ? kept : begun.from
    const from = there(stays) ? stays : kept
    setOther(from)
    showVariant(id)
    onHalf(open ? (from === worked ? across(open) : open) : 'second')
  }

  /** What lay beside it stays where it lies; what it was copied from takes its place. */
  function leave(id: number, from: number | null) {
    const { worked, other: with_, half: open } = seen.current
    if (worked !== id) { if (with_ === id) setOther(null); return }
    if (open && there(with_)) {
      if (from !== with_ && there(from)) return showVariant(from)
      setOther(null)
      onHalf(across(open))
      return showVariant(with_)
    }
    showVariant(there(from) ? from : null)
  }

  // ---- Someone else threw away one of those on the page.
  const missed = useRef<(gone: MapVariant[]) => void>(() => {})
  missed.current = (gone) => {
    const { worked, other: with_, half: open } = seen.current
    const idea = gone.find(({ id }) => id === worked || (open && id === with_))
    if (!idea) return
    leave(idea.id, null)
    void ask().catch(() => []).then((waiting) => {
      const back = waiting.find(({ id }) => id === idea.id)
      toast(t(back ? 'relief_ideas.gone.thrown' : 'relief_ideas.gone.erased', { name: idea.name }), back ? { action: { label: t('relief_ideas.gone.back'), roomy: true, run: () => void takeBack(idea) } } : {})
    })
  }
  useEffect(() => {
    land.ideas.gone = (gone) => missed.current(gone)
    return () => { land.ideas.gone = null }
  }, [land])

  // ---- The page loaded again shows the two that were side by side.
  const again = useRef(before)
  useEffect(() => {
    const opened = again.current
    if (!opened || half || !free) return
    again.current = null
    if (there(opened.other) && opened.other !== shownVariantId()) onHalf(opened.half)
  }, [half, free]) // eslint-disable-line react-hooks/exhaustive-deps

  function look() {
    acts.clear()
    const shown = shownVariantId()
    // The plan kept has the first half, whichever of the two one looks at.
    const kept = variants.find((idea) => idea.retained)?.id
    setOther(kept !== shown && kept != null ? kept : variants.find((idea) => idea.id !== shown)?.id ?? null)
    // Each stays in its half, whichever of the two one keeps.
    if (shown != null) showVariant(shown)
    onHalf(kept === shown ? 'first' : 'second')
  }

  if (half) {
    return (
      <Suspense fallback={null}>
        <TwoIdeas
          {...props} half={half} other={other} onOther={setOther} onStart={(from) => void start(from)} starting={starting} onStanding={onStanding}
          before={before} thrown={thrown} onBack={(idea) => void takeBack(idea)} undo={undo}
        />
      </Suspense>
    )
  }
  if (!free && !starting) return null
  return <Tab starting={starting} several={several} thrown={several ? [] : thrown} sure={sure} onPull={() => (several ? look() : void start())} onBack={(idea) => void takeBack(idea)} />
}
