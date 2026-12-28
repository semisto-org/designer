// The shell of the 3D view's settings: a card on the left that folds into a
// strip of its four tabs; on a phone, a bar at the foot and a half sheet over
// it, so the terrain stays in sight.
import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { ArrowLeft, ChevronsDownUp, ChevronsUpDown, CircleHelp, CloudRain, Eye, MoonStar, PanelLeftClose, PanelLeftOpen, Plus, SunMedium, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HelpButton } from '@/components/help/HelpButton'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { PANEL_TABS, type PanelTab } from './logic.ts'

const ICONS = { view: Eye, rain: CloudRain, sun: SunMedium, night: MoonStar } as const

export type PanelShellProps = {
  mapId: number
  mapName: string
  tab: PanelTab
  onTab: (tab: PanelTab) => void
  open: boolean
  onOpen: (open: boolean) => void
  /** What runs over the scene, whatever the tab open: a dot on its tab. */
  live: Record<PanelTab, boolean>
  /** « Aujourd'hui | Le projet », on a map that has both. */
  scenario: ReactNode
  /** Which variant of the project, once it has some. */
  variants?: ReactNode
  /** Where the relief comes from. */
  sources: ReactNode
  touch: boolean
  children: ReactNode
  foot?: ReactNode
}

function Dot({ className }: { className?: string }) {
  return <span className={clsx('h-2 w-2 rounded-full bg-humus-400 ring-2 ring-paper', className)} aria-hidden />
}

/** From a small tablet up. */
export function PanelCard({ mapId, mapName, tab, onTab, open, onOpen, live, scenario, variants, sources, touch, children, foot, hidden }: PanelShellProps & { hidden?: boolean }) {
  const [help, setHelp] = useState(false)
  const back = (
    <Link href={`/maps/${mapId}`} aria-label={t('relief.page.back')} title={t('relief.page.back')}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-loam-600 transition-colors hover:bg-loam-100 hover:text-prune-700 focus-visible:outline-2 focus-visible:outline-prune-600">
      <ArrowLeft className="h-5 w-5" aria-hidden />
    </Link>
  )
  if (!open) {
    return (
      <aside aria-label={t('relief_panel.title')} className={clsx('absolute left-3 top-3 z-20 w-16 flex-col items-center gap-1 rounded-2xl bg-paper p-1.5 shadow-lg ring-1 ring-loam-200', hidden ? 'hidden' : 'flex')}>
        {back}
        <IconButton label={t('relief.page.expand')} onClick={() => onOpen(true)}><PanelLeftOpen /></IconButton>
        <span className="my-1 h-px w-9 bg-loam-200" aria-hidden />
        {PANEL_TABS.map((key) => {
          const Icon = ICONS[key]
          return (
            <RowButton key={key} onClick={() => onTab(key)} className="relative min-h-13 flex-col items-center! justify-center gap-0.5! text-sm text-loam-700">
              <Icon className="h-5 w-5 text-prune-700" aria-hidden />{t(`relief.page.tabs.${key}`)}
              {live[key] && <Dot className="absolute right-2.5 top-1.5" />}
            </RowButton>
          )
        })}
      </aside>
    )
  }
  return (
    <>
      <aside aria-label={t('relief_panel.title')} className={clsx('absolute left-3 top-3 z-20 max-h-[calc(100%-1.5rem)] w-93 flex-col overflow-hidden rounded-2xl bg-paper shadow-lg ring-1 ring-loam-200', hidden ? 'hidden' : 'flex')}>
        <header className="flex shrink-0 items-center gap-0.5 px-1.5 pb-1 pt-2">
          {back}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-serif text-2xl leading-tight text-loam-900">{t('relief_panel.title')}</h1>
            <p className="truncate text-sm leading-tight text-loam-500">{mapName}</p>
          </div>
          <IconButton label={t('relief_panel.help.open')} pressed={help} aria-expanded={help} onClick={() => setHelp(!help)}><CircleHelp /></IconButton>
          <IconButton label={t('relief.page.collapse')} onClick={() => { setHelp(false); onOpen(false) }}><PanelLeftClose /></IconButton>
        </header>
        {scenario && <div className="shrink-0 px-4 pb-1 pt-1">{scenario}{variants && <div className="pt-2">{variants}</div>}</div>}
        <Tabs tab={tab} onTab={onTab} live={live} />
        <Body key={tab}>{children}</Body>
        {foot && <div className="shrink-0 border-t border-loam-200 px-4 py-3">{foot}</div>}
      </aside>
      {help && !hidden && <HelpCard sources={sources} touch={touch} onClose={() => setHelp(false)} className="absolute left-[24.75rem] top-3 z-40 w-80" />}
    </>
  )
}

function Tabs({ tab, onTab, live }: Pick<PanelShellProps, 'tab' | 'onTab' | 'live'>) {
  const list = useRef<HTMLDivElement>(null)
  function onKeyDown(event: React.KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    // The arrows also move over the terrain.
    event.stopPropagation()
    const next = PANEL_TABS[(PANEL_TABS.indexOf(tab) + step + PANEL_TABS.length) % PANEL_TABS.length]
    onTab(next)
    list.current?.querySelector<HTMLElement>(`[data-tab=${next}]`)?.focus()
  }
  return (
    <div ref={list} role="tablist" aria-label={t('relief_panel.title')} onKeyDown={onKeyDown} className="grid shrink-0 grid-cols-4 border-b border-loam-200 px-2">
      {PANEL_TABS.map((key) => {
        const Icon = ICONS[key]
        const on = key === tab
        return (
          <RowButton key={key} data-tab={key} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onTab(key)}
            className={clsx('relative min-h-12 items-center! justify-center gap-1.5! rounded-b-none text-sm', on ? 'font-semibold text-prune-700' : 'text-loam-600')}>
            <Icon className="h-[18px] w-[18px]" aria-hidden />
            {t(`relief.page.tabs.${key}`)}
            {live[key] && <Dot className="absolute right-1.5 top-2" />}
            {on && <span className="absolute inset-x-1 -bottom-px h-[3px] rounded-t bg-prune-600" aria-hidden />}
          </RowButton>
        )
      })}
    </div>
  )
}

/** The tab's content, fading at its foot when there is more below. */
function Body({ children }: { children: ReactNode }) {
  return (
    <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3">
      {children}
      <div className="pointer-events-none sticky bottom-0 -mx-4 h-6 bg-linear-to-t from-paper to-transparent" aria-hidden />
    </div>
  )
}

function HelpCard({ sources, touch, onClose, className }: { sources: ReactNode; touch: boolean; onClose: () => void; className?: string }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <section aria-label={t('relief_panel.help.open')} className={clsx('max-h-[70dvh] space-y-3 overflow-y-auto rounded-2xl bg-paper p-4 text-sm text-loam-700 shadow-lg ring-1 ring-loam-200', className)}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-serif text-xl leading-tight text-loam-900">{t('relief_panel.help.move')}</h2>
        <IconButton size="sm" className="-mr-1.5 -mt-1" label={t('common.close')} onClick={onClose}><X /></IconButton>
      </div>
      <ul className="list-disc space-y-1 pl-4">
        {(touch ? ['touch_turn', 'touch_open'] : ['turn', 'fly', 'open']).map((key) => <li key={key}>{t(`relief_panel.help.ways.${key}`)}</li>)}
      </ul>
      <h2 className="font-serif text-xl leading-tight text-loam-900">{t('relief_panel.help.from')}</h2>
      <div className="space-y-1">{sources}</div>
      <HelpButton slug="la-vue-3d-du-terrain" label={t('relief_panel.help.guide')} className="-ml-2.5 text-prune-700!" />
    </section>
  )
}

/** On a phone: the place above, the four tabs and « Ajouter » below, the settings in between when asked for. */
export function PanelPhone({ mapId, mapName, tab, onTab, open, onOpen, live, scenario, variants, sources, touch, children, foot, onAdd, bars }: PanelShellProps & {
  /** Editors: opens « Ajouter ». */
  onAdd?: () => void
  /** The bars around the scene; without them (a presentation), only the sheet. */
  bars: boolean
}) {
  const [help, setHelp] = useState(false)
  const [tall, setTall] = useState(false)
  return (
    <>
      {bars && (
        <header className="absolute inset-x-2 top-2 z-20 flex items-center gap-1 rounded-full bg-paper p-1 shadow-md ring-1 ring-loam-200 sm:hidden">
          <Link href={`/maps/${mapId}`} aria-label={t('relief.page.back')} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-loam-600"><ArrowLeft className="h-5 w-5" aria-hidden /></Link>
          <h1 className="sr-only">{t('relief_panel.title')}</h1>
          <div className="min-w-0 flex-1">{scenario ?? <p className="truncate text-center font-medium text-loam-900">{mapName}</p>}</div>
          <IconButton label={t('relief_panel.help.open')} aria-expanded={help} onClick={() => setHelp(!help)}><CircleHelp /></IconButton>
        </header>
      )}
      {bars && help && <HelpCard sources={sources} touch={touch} onClose={() => setHelp(false)} className="absolute inset-x-2 top-16 z-40 sm:hidden" />}
      {open && (
        <section aria-label={t(`relief_panel.sheets.${tab}`)}
          className={clsx('absolute inset-x-0 z-20 flex flex-col rounded-t-3xl bg-paper shadow-[0_-8px_24px_rgb(26_26_26/0.18)] transition-[height] duration-200 motion-reduce:transition-none sm:hidden',
            bars ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]' : 'bottom-0 pb-[env(safe-area-inset-bottom)]', tall ? 'h-[72dvh]' : 'h-[46dvh]')}>
          <header className="flex shrink-0 items-center gap-1 pl-4 pr-1.5 pt-1.5">
            <h2 className="min-w-0 flex-1 truncate font-serif text-2xl text-loam-900">{t(`relief_panel.sheets.${tab}`)}</h2>
            <IconButton label={t(tall ? 'relief_panel.lower' : 'relief_panel.taller')} onClick={() => setTall(!tall)}>{tall ? <ChevronsDownUp /> : <ChevronsUpDown />}</IconButton>
            <IconButton label={t('common.close')} onClick={() => onOpen(false)}><X /></IconButton>
          </header>
          <Body key={tab}>{tab === 'view' && variants && <div className="pb-3">{variants}</div>}{children}</Body>
          {foot && <div className="shrink-0 border-t border-loam-200 px-4 py-2.5">{foot}</div>}
        </section>
      )}
      {bars && (
        <nav aria-label={t('relief_panel.title')} className="absolute inset-x-0 bottom-0 z-20 flex h-[calc(4.75rem+env(safe-area-inset-bottom))] items-center gap-1 border-t border-loam-200 bg-paper px-2 pb-[env(safe-area-inset-bottom)] sm:hidden">
          {PANEL_TABS.map((key) => {
            const Icon = ICONS[key]
            const on = open && key === tab
            return (
              <RowButton key={key} aria-pressed={on} onClick={() => (on ? onOpen(false) : onTab(key))}
                className={clsx('relative min-h-14 flex-1 flex-col items-center! justify-center gap-0.5! text-sm', on ? 'bg-prune-100 font-semibold text-prune-800' : 'text-loam-700')}>
                <Icon className="h-[22px] w-[22px] text-prune-700" aria-hidden />{t(`relief.page.tabs.${key}`)}
                {live[key] && <Dot className="absolute right-[calc(50%-1.1rem)] top-1.5" />}
              </RowButton>
            )
          })}
          {onAdd && <IconButton tone="solid" label={t('relief_panel.add.title')} className="ml-1 h-14! w-14! shadow-md [&_svg]:h-7! [&_svg]:w-7!" onClick={onAdd}><Plus /></IconButton>}
        </nav>
      )}
    </>
  )
}

