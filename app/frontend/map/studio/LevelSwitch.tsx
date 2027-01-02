import { useRef, type KeyboardEvent } from 'react'
import { PlainButton } from '@/components/ui/PlainButton'
import { t } from '@/lib/i18n'
import type { StudioLevel } from './interface'
import { setLevel, useStudio } from './store'

const LEVELS: StudioLevel[] = ['simple', 'workshop']

/** « Simple | Atelier »: the same map and the same plan, with what everyone needs or with every tool. */
export function LevelSwitch() {
  const level = useStudio((s) => s.level)
  const group = useRef<HTMLDivElement>(null)
  const onKey = (event: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    setLevel(level === 'simple' ? 'workshop' : 'simple')
    // The choice moved: the focus follows it, wherever the switch now stands.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.studio-switch [aria-checked="true"]')?.focus())
  }
  return (
    <div ref={group} role="radiogroup" aria-label={t('studio.level.label')} onKeyDown={onKey} className="studio-switch pointer-events-auto">
      {LEVELS.map((option) => (
        <PlainButton
          key={option} role="radio" aria-checked={level === option} tabIndex={level === option ? 0 : -1}
          title={option === 'simple' ? t('studio.level.simple_hint') : t('studio.level.workshop_hint')} onClick={() => setLevel(option)}
        >
          {option === 'simple' ? t('studio.level.simple') : t('studio.level.workshop')}
        </PlainButton>
      ))}
    </div>
  )
}
