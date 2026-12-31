import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import type { ClashDesk } from './desk.ts'

/** Beside the sheet, level with the field; above the sheet on a phone, where it covers the bottom. */
const CARD = 'fixed z-50 rounded-2xl bg-paper p-3.5 shadow-[0_8px_24px_rgb(26_26_26/0.24)] ring-1 ring-humus-500 inset-x-2 bottom-[calc(62dvh+0.5rem)] sm:inset-x-auto sm:bottom-auto sm:right-[24.75rem] sm:top-(--level) sm:w-80'
/** Kept in the window: the card and its buttons are never taller. */
const TALL = 230

/**
 * Two people on the same field: who changed it, what it now says, and one's
 * own words beside. The person chooses; the field keeps what one writes
 * until then.
 */
export function Clash({ desk, openId, elements }: {
  desk: ClashDesk
  /** The element whose sheet is open. */
  openId: number | null
  elements: MapFeature[]
}) {
  const question = useSyncExternalStore(desk.subscribe, desk.get)
  // One may close the sheet on a value: its save is still to come.
  const [last, setLast] = useState(openId)
  if (openId != null && openId !== last) setLast(openId)
  const copy = useMemo(() => elements.find((f) => f.properties.id === last), [elements, last])
  useEffect(() => { if (copy) desk.holds(copy) }, [desk, copy])

  if (!question) return null
  const value = desk.value(question)
  const over = question.is === 'over'
  // The field keeps the caret while one chooses.
  const still = { onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault() }
  const level = Math.max(72, Math.min((desk.level ?? 120) - 12, window.innerHeight - TALL))
  return (
    <div role="alert" data-clash={question.is} className={CARD} style={{ ['--level' as string]: `${level}px` }}>
      <p className="font-serif text-lg font-semibold leading-tight text-loam-900">{over ? t('relief_clash.over.title', { who: question.who }) : desk.words(question)}</p>
      <p className="mt-1 text-sm leading-snug text-loam-800">
        {over
          ? t(value && question.mine ? 'relief_clash.over.values' : 'relief_clash.over.plain', { who: question.who, theirs: value ?? '', mine: question.mine })
          : question.mine ? t('relief_clash.writing', { mine: question.mine }) : t('relief_clash.emptying')}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button size="sm" variant={over ? 'secondary' : 'primary'} className="min-h-12" {...still} onClick={desk.take}>
          {value ? t(over ? 'relief_clash.put_back_value' : 'relief_clash.take_value', { value }) : t(over ? 'relief_clash.put_back' : 'relief_clash.take', { who: question.who })}
        </Button>
        <Button size="sm" variant={over ? 'primary' : 'secondary'} className="min-h-12" {...still} onClick={desk.keep}>
          {question.mine ? t('relief_clash.keep_value', { value: question.mine }) : t('relief_clash.keep')}
        </Button>
      </div>
    </div>
  )
}
