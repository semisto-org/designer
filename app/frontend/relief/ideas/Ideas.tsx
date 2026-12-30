import { lazy, Suspense, useCallback, useRef, useState, type ReactNode } from 'react'
import { router } from '@inertiajs/react'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { tf as t } from '@/lib/content'
import { setVariants, showVariant, shownVariantId, useVariants } from '@/map/variants/store'
import type { MapVariant } from '@/map/variants/variants'
import type { MapFeature } from '@/types'
import type { IdeasProps } from './types.ts'
import './ideas.css'

const TwoIdeas = lazy(() => import('./TwoIdeas.tsx'))

type Started = { variants: MapVariant[]; id: number; features: MapFeature[] }

/**
 * A sheet of tracing paper that hangs beside « Ce samedi »: one pull and the
 * plan stands twice, side by side; the copy is the one to try things in.
 */
export default function Ideas(props: IdeasProps): ReactNode {
  const { map, land, half, onHalf, acts, onFeatures, free } = props
  const variants = useVariants((s) => s.variants)
  /** The idea in the other half. */
  const [other, setOther] = useState<number | null>(null)
  const [starting, setStarting] = useState(false)
  const several = variants.length > 1
  /** What there is to say once the new idea stands beside the plan. */
  const told = useRef<(() => void) | null>(null)
  const onStanding = useCallback(() => { told.current?.(); told.current = null }, [])

  /** Another idea, from the one looked at: that one stays beside it, untouched. */
  async function start() {
    if (starting) return
    setStarting(true)
    acts.clear()
    const from = shownVariantId()
    try {
      // What was just drawn goes to the map first: the copy is made there.
      await land.keeper.current?.settled()
      const { variants: ideas, id, features } = await api<Started>(`/maps/${map.id}/ideas`, { method: 'POST', body: { from } })
      setVariants(ideas)
      onFeatures(features)
      // Its plants grow before it stands: the page brings them.
      await new Promise<void>((resolve) => router.reload({ only: ['growingPlants', 'features', 'variants'], onFinish: () => resolve() }))
      const plan = from ?? ideas.find((idea) => idea.id !== id)?.id ?? null
      setOther(plan)
      showVariant(id)
      onHalf('second')
      const tell = () => toast(t('relief_ideas.started'), { action: { label: t('relief_ideas.undo'), roomy: true, run: () => void takeBack(id, from == null ? plan : null) } })
      if (half) tell()
      else told.current = tell
    } catch (error) {
      toast((error as Error).message || t('relief_ideas.failed'), { tone: 'error' })
    } finally {
      setStarting(false)
    }
  }

  /** The new idea goes, and with it the name the plan had to take: as before the pull. */
  async function takeBack(id: number, named: number | null) {
    try {
      onHalf(null)
      showVariant(named)
      for (const gone of [id, ...(named ? [named] : [])]) {
        const { variants: left, trashed } = await api<{ variants: MapVariant[]; trashed: number[] }>(`/maps/${map.id}/variants/${gone}`, { method: 'DELETE' })
        land.learnt([], trashed)
        setVariants(left)
      }
      toast(t('relief_ideas.thrown'))
    } catch (error) {
      toast((error as Error).message || t('relief_ideas.failed'), { tone: 'error' })
    }
  }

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

  if (half) return <Suspense fallback={null}><TwoIdeas {...props} half={half} other={other} onOther={setOther} onStart={start} starting={starting} onStanding={onStanding} /></Suspense>
  if (!free && !starting) return null
  return (
    <Button
      variant="ghost" onClick={several ? look : start} aria-busy={starting} title={t(several ? 'relief_ideas.tab.two_hint' : 'relief_ideas.tab.new_hint')}
      className="idea-tab field-hang group absolute! right-[calc(var(--scene-right)+6.75rem)] top-0 z-20 h-20 w-32 items-start! p-0! hover:bg-transparent! max-sm:hidden"
    >
      <span className="idea-sheet idea-sheet-under" aria-hidden />
      <span className="idea-sheet flex items-center justify-center px-2 pt-1 text-center font-hand text-[1.45rem] font-bold leading-[0.95] text-prune-800">
        {t(starting ? 'relief_ideas.tab.starting' : several ? 'relief_ideas.tab.two' : 'relief_ideas.tab.new')}
      </span>
    </Button>
  )
}
