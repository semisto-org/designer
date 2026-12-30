import { Check, Footprints, House, Shrub, TreeDeciduous } from 'lucide-react'
import clsx from 'clsx'
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { edited, stateOf } from '@/map/editor/steps'
import type { MapFeature } from '@/types'
import { formatNumber } from '../format.ts'
import { hedgeLine, lengthM, marksOf } from './marks.ts'
import type { Tool } from './session.ts'
import { hedgeHeight, readsTrees } from './treeAt.ts'
import { FineStrip, Title, type PageProps } from './StartBook.tsx'

const TREES = ['walnut', 'oak', 'lime', 'beech', 'apple', 'spruce'] as const

const half = (value: number) => formatNumber(value, value % 1 ? 1 : 0)

/** Three things one would find with one's eyes shut: they give the land its scale, and the ground its first question. */
export function MarksPage({ kit, elements, controller, fine, onFirst, go, landed }: PageProps) {
  const { tool, answer, noTree, hint } = useSyncExternalStore(kit.session.subscribe, kit.session.get)
  const marks = marksOf(elements)
  const meta = controller.current?.strokeLand?.meta ?? null
  const take = (next: Tool) => kit.session.take(next)

  // Left before the relief was asked for (a reload, a network that went): asked for again by itself.
  useEffect(() => { if (onFirst && fine.is === 'none') void fine.ask() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Come back to the page: the hand takes up where it was.
  useEffect(() => {
    if (tool === 'house' && marks.house) take(!marks.tree ? 'tree' : !marks.hedge ? 'hedge' : null)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function name(tree: MapFeature, species: string) {
    const before = stateOf(tree)
    const change = edited(tree.properties.id, before, { ...before, properties: { ...before.properties, species } })
    if (change) kit.get()?.keeper.do(t('relief_start.marks.steps.tree_named'), [change])
  }

  const { tree, hedge, house } = marks
  const height = Number(tree?.properties.height_m) || null
  const crown = Number(tree?.properties.crown_diameter_m) || null
  // Said only as it is measured: what the sheet of a hedge begins with is the usual height.
  const { line, top } = useMemo(() => {
    const land = controller.current?.standingLand
    if (!hedge || !land) return { line: 0, top: null }
    const along = hedgeLine(land.meta, hedge)
    return { line: lengthM(along), top: readsTrees(land) ? hedgeHeight(land, along) : null }
  }, [hedge, controller, landed]) // eslint-disable-line react-hooks/exhaustive-deps
  const species = typeof tree?.properties.species === 'string' ? tree.properties.species : null
  return (
    <>
      <Title>{t('relief_start.marks.title')}</Title>
      <p className="mt-2 text-base leading-snug text-loam-700">{t('relief_start.marks.intro')}</p>
      <FineStrip fine={fine} cellM={meta?.cellSizeM ?? null} className="mt-3" />

      <div className="mt-3 space-y-2">
        <Mark on={tool === 'house' || tool === 'walls'} done={!!house} icon={<House aria-hidden />} title={t('relief_start.marks.house')} onTake={() => take('house')}>
          {tool === 'walls' ? t('relief_start.marks.walls_how') : tool === 'house' ? t('relief_start.marks.house_how') : null}
        </Mark>
        {tool === 'house' && answer && (
          <Answer words={answer}><Button variant="secondary" className="min-h-[44px]" onClick={() => take('walls')}>{t('relief_start.marks.walls')}</Button></Answer>
        )}
        <Mark on={tool === 'tree'} done={!!tree} icon={<TreeDeciduous aria-hidden />} title={species ?? t('relief_start.marks.tree')} onTake={() => take('tree')}>
          {tree ? (height && crown ? t('relief_start.marks.tree_size', { height: half(height), crown: half(crown) }) : onFirst ? t('relief_start.marks.tree_later') : null) : tool === 'tree' ? t('relief_start.marks.tree_how') : null}
        </Mark>
        {tool === 'tree' && answer && (
          <Answer words={answer}>
            {noTree && <Button variant="secondary" className="min-h-[44px]" onClick={() => kit.plant?.(noTree)}>{t('relief_start.marks.plant_anyway')}</Button>}
          </Answer>
        )}
        {tree && !species && (
          <div className="start-write pl-3">
            <p className="font-hand text-xl leading-none text-prune-700">{t('relief_start.marks.tree_kind')}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {TREES.map((kind) => <ChipButton key={kind} className="min-h-[44px] px-3.5 text-base" onClick={() => name(tree, t(`relief_start.marks.trees.${kind}`))}>{t(`relief_start.marks.trees.${kind}`)}</ChipButton>)}
            </div>
          </div>
        )}
        <Mark on={tool === 'hedge'} done={!!hedge} icon={<Shrub aria-hidden />} title={t('relief_start.marks.hedge')} onTake={() => take('hedge')}>
          {hedge ? (top ? t('relief_start.marks.hedge_size', { length: formatNumber(line), height: half(top) }) : t('relief_start.marks.hedge_length', { length: formatNumber(line) })) : tool === 'hedge' ? t('relief_start.marks.hedge_how') : null}
        </Mark>
        <Mark on={tool == null} done={false} icon={<Footprints aria-hidden />} title={t('relief_start.marks.ground')} onTake={() => take(null)}>
          {t('relief_start.marks.ground_how')}
        </Mark>
      </div>
      {((answer && tool !== 'house' && tool !== 'tree') || hint) && <p role="status" className="mt-3 rounded-xl bg-humus-50 px-3 py-2 text-base text-loam-900">{hint ? t(`relief_start.outline.hints.${hint}`) : answer}</p>}

      <Button size="lg" className="mt-4 w-full" disabled={onFirst && fine.is !== 'failed'} onClick={() => go('december')}>{t(!onFirst ? 'relief_start.marks.next' : fine.is === 'failed' ? 'relief_start.marks.next_first' : 'relief_start.marks.next_waits')}</Button>
    </>
  )
}

function Mark({ on, done, icon, title, children, onTake }: { on: boolean; done: boolean; icon: ReactNode; title: string; children: ReactNode; onTake: () => void }) {
  return (
    <RowButton aria-pressed={on} onClick={onTake}
      className={clsx('min-h-14 items-center! px-3 py-2 [&>svg]:size-6 [&>svg]:shrink-0', on ? 'bg-prune-700 text-white hover:bg-prune-700!' : 'bg-white/80 text-loam-900 ring-1 ring-loam-200')}>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold leading-tight">{title}</span>
        {children && <span className={clsx('block text-base leading-snug', on ? 'text-white' : 'text-loam-700')}>{children}</span>}
      </span>
      {done && <Check className={on ? 'text-white' : 'text-leaf-700'} strokeWidth={3} aria-hidden />}
    </RowButton>
  )
}

function Answer({ words, children }: { words: string; children?: ReactNode }) {
  return (
    <div role="status" className="start-write rounded-xl bg-humus-50 px-3 py-2">
      <p className="text-base leading-snug text-loam-900">{words}</p>
      {children && <div className="mt-2 empty:hidden">{children}</div>}
    </div>
  )
}
