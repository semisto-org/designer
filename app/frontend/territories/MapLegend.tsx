import clsx from 'clsx'
import { ChevronDown, Info } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'

const l = (key: string, options?: Record<string, string | number>) => t(`territories.legend.${key}`, options)

/**
 * What the colours of a territory's map mean, in the same words on the
 * screen and in the printed notebook: the commune and what lies outside it,
 * the sub-basins by priority, the dated markers by how far they were
 * checked, and the leads (fuzzy or sharp) when there are some.
 */
export function TerritoryLegendBody({ leads, priorities, explain = true, model = false, detailed = false, className }: {
  leads: boolean
  /** The priorities present on the map; all of them when not given. */
  priorities?: string[]
  /** The sentence on how a priority is set (the printed notebook keeps it). */
  explain?: boolean
  /** Over the maquette: a pale limit and a paper map around, no veil. */
  model?: boolean
  /** With the commune's detailed model: what is measured in it, and what is not. */
  detailed?: boolean
  className?: string
}) {
  const has = (level: string) => !priorities || priorities.includes(level)
  return (
    <div className={clsx('grid gap-3 text-base text-loam-800', className)}>
      <div className="grid gap-1.5">
        <Row swatch={<span className={clsx('block h-1 w-7 rounded-full', model ? 'bg-humus-200 ring-1 ring-humus-400' : 'bg-prune-900 ring-2 ring-white')} />}>{l('commune')}</Row>
        {model
          ? <Row swatch={<span className="block h-4 w-7 rounded-sm bg-loam-100 ring-1 ring-loam-300" />}>{l('outside_model')}</Row>
          : <Row swatch={<span className="block h-4 w-7 rounded-sm bg-loam-900/50" />}>{l('outside')}</Row>}
      </div>
      <div className="grid gap-1.5">
        <p className="font-medium text-loam-900">{l('basins_title')}</p>
        {has('high') && <Row swatch={<span className="block h-4 w-7 rounded-sm border-2 border-clay-500 bg-clay-500/35" />}>{l('priority_high')}</Row>}
        {has('medium') && <Row swatch={<span className="block h-4 w-7 rounded-sm border border-prune-600 bg-humus-300/60" />}>{l('priority_medium')}</Row>}
        {has('low') && <Row swatch={<span className="block h-4 w-7 rounded-sm border border-prune-600 bg-lichen-400/30" />}>{l('priority_low')}</Row>}
        {has('none') && <Row swatch={<span className="block h-4 w-7 rounded-sm border border-prune-600" />}>{l('priority_none')}</Row>}
        {explain && <p className="text-loam-600">{l('priority_why')}</p>}
      </div>
      <div className="grid gap-1.5">
        <p className="font-medium text-loam-900">{l('markers_title')}</p>
        <Row swatch={<Dot className="bg-humus-500" />}>{l('marker_desk')}</Row>
        <Row swatch={<Dot className="bg-prune-600" />}>{l('marker_actor')}</Row>
        <Row swatch={<Dot className="bg-leaf-600" />}>{l('marker_site')}</Row>
      </div>
      {leads && (
        <div className="grid gap-1.5">
          <p className="font-medium text-loam-900">{l('leads_title')}</p>
          <Row swatch={<span className="block h-4 w-7 rounded-full bg-leaf-300/60 blur-[2px]" />}>{t('territories.show.map.legend_fuzzy')}</Row>
          <Row swatch={<span className="block h-4 w-7 rounded-sm border-2 border-leaf-600 bg-leaf-500/25" />}>{t('territories.show.map.legend_sharp')}</Row>
        </div>
      )}
      {model && detailed && (
        <div className="hidden gap-1.5 md:grid">
          <p className="font-medium text-loam-900">{l('truth_title')}</p>
          <p>{l('truth_measured')}</p>
          <p>{l('truth_seen')}</p>
          <p>{l('truth_invented')}</p>
        </div>
      )}
    </div>
  )
}

function Row({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-center gap-2.5">
      <span className="flex w-7 shrink-0 items-center justify-center" aria-hidden>{swatch}</span>
      <span className="min-w-0">{children}</span>
    </p>
  )
}

const Dot = ({ className }: { className: string }) => <span className={clsx('block h-3.5 w-3.5 rounded-full ring-2 ring-white', className)} />

/** The legend over the map: open on a computer, folded on a phone and over the maquette. */
export function TerritoryMapLegend({ leads, priorities, model = false, detailed = false }: { leads: boolean; priorities: string[]; model?: boolean; detailed?: boolean }) {
  const [open, setOpen] = useState(() => !model && (typeof window === 'undefined' || window.matchMedia('(min-width: 768px)').matches))
  return (
    <div className={`${model ? 'bottom-8 md:bottom-16' : 'bottom-8'} absolute left-2 z-10 max-h-[calc(100%-6rem)] w-72 max-w-[calc(100%-1rem)] overflow-y-auto rounded-2xl bg-white/95 shadow-lg ring-1 ring-loam-200`}>
      <Button variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full justify-start">
        <Info className="h-4 w-4 text-prune-700" aria-hidden />
        <span className="flex-1 text-left">{l('title')}</span>
        <ChevronDown className={clsx('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden />
      </Button>
      {open && <TerritoryLegendBody leads={leads} priorities={priorities} explain={false} model={model} detailed={detailed} className="px-3 pb-3" />}
    </div>
  )
}
