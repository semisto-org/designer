import { Head } from '@inertiajs/react'
import { Check, Lock, RotateCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { formatDate } from '@/collab/time'
import { PlanGate } from '@/components/billing/PlanGate'
import { MapViewHeader } from '@/components/map_views/MapViews'
import { HelpButton } from '@/components/help/HelpButton'
import { Button, ButtonLink } from '@/components/ui/Button'
import { CompanionEmpty } from '@/components/ui/Companion'
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton'
import { toast } from '@/components/ui/toast'
import { openingMoment, sorted, type Diagnosis, type LngLat, type Moment, type NumberedRemark, type Remark, type RemarkAction } from '@/diagnosis/model'
import { OutsideSheet } from '@/diagnosis/OutsideSheet'
import { PaintedPlan } from '@/diagnosis/PaintedPlan'
import { RemarkRow } from '@/diagnosis/RemarkRow'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { MapRole } from '@/types'
import type { SketchGeometry } from '@/types/myMaps'

type Props = {
  map: { id: number; name: string; role: MapRole | null; teamId: number | null; areaM2: number | null; boundary: SketchGeometry | null; offerBuilder: boolean; timeEntries: boolean }
  canEdit: boolean
  canUpgrade: boolean
}

type Move = Extract<RemarkAction, { kind: 'move' }>

/**
 * « Diagnostic du jardin »: the plan read again before planting, as a
 * Semisto guide would, on a painted plan where the years turn. What to
 * correct comes first, each remark with its reason, its source and what to go
 * and look at outdoors; what is already well thought out closes the page.
 */
export default function MapDiagnosisPage({ map, canEdit, canUpgrade }: Props) {
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null)
  const [failed, setFailed] = useState(false)
  const [reading, setReading] = useState(true)
  const [moment, setMoment] = useState<Moment | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [outside, setOutside] = useState<string | null>(null)

  const read = useCallback(async () => {
    setReading(true)
    setFailed(false)
    try {
      const fresh = await api<Diagnosis>(`/maps/${map.id}/diagnosis.json`)
      setDiagnosis(fresh)
      setMoment((kept) => kept ?? openingMoment(fresh.plan.moments))
      return fresh
    } catch {
      setFailed(true)
      return null
    } finally {
      setReading(false)
    }
  }, [map.id])

  useEffect(() => {
    void read().then((fresh) => fresh && setOpen(sorted(fresh.remarks).now[0]?.key ?? null))
  }, [read])

  const lists = useMemo(() => sorted(diagnosis?.remarks ?? []), [diagnosis])
  const numbered = useMemo(() => [...lists.now, ...lists.later, ...lists.seen], [lists])

  const patchRemark = (key: string, seen: Remark['seen']) =>
    setDiagnosis((d) => d && { ...d, remarks: d.remarks.map((r) => (r.key === key ? { ...r, seen } : r)) })

  const keep = async (remark: NumberedRemark) => {
    try {
      const { seen } = await api<{ seen: Remark['seen'] }>(`/maps/${map.id}/risk_check`, { method: 'POST', body: { key: remark.key, severity: remark.severity, feature_ids: remark.featureIds } })
      patchRemark(remark.key, seen)
      setOutside(null)
      toast(t('diagnosis.outside.kept'), { tone: 'success' })
    } catch {
      toast(t('diagnosis.outside.error'), { tone: 'error' })
    }
  }

  const unsee = async (remark: NumberedRemark) => {
    try {
      await api(`/maps/${map.id}/risk_check`, { method: 'DELETE', body: { key: remark.key } })
      patchRemark(remark.key, null)
    } catch {
      toast(t('diagnosis.outside.error'), { tone: 'error' })
    }
  }

  const place = (featureId: number, at: LngLat, lockVersion: number) =>
    api<{ properties: { lockVersion: number } }>(`/maps/${map.id}/features/${featureId}`, { method: 'PATCH', body: { feature: { geometry: { type: 'Point', coordinates: at }, lock_version: lockVersion } } })

  const move = async (action: Move) => {
    setReading(true)
    try {
      const moved = await place(action.featureId, [action.lng, action.lat], action.lockVersion)
      toast(t('diagnosis.remark.moved', { name: action.name }), {
        tone: 'success',
        action: { label: t('diagnosis.remark.undo'), roomy: true, run: () => void back(action, moved.properties.lockVersion) },
      })
      await read()
    } catch {
      setReading(false)
      toast(t('diagnosis.remark.move_error'), { tone: 'error' })
    }
  }

  const back = async (action: Move, lockVersion: number) => {
    setReading(true)
    try {
      await place(action.featureId, action.from, lockVersion)
      toast(t('diagnosis.remark.undone', { name: action.name }), { tone: 'success' })
      await read()
    } catch {
      setReading(false)
      toast(t('diagnosis.remark.move_error'), { tone: 'error' })
    }
  }

  const choose = (remark: NumberedRemark) => {
    setOpen(remark.key)
    requestAnimationFrame(() => document.getElementById(`remark-${remark.number}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  const drawn = diagnosis !== null && (diagnosis.plan.plants.length > 0 || diagnosis.plan.shapes.length > 0)
  const row = (remark: NumberedRemark) => (
    <RemarkRow key={remark.key} mapId={map.id} remark={remark} open={open === remark.key} canEdit={canEdit} busy={reading}
      onToggle={() => setOpen((key) => (key === remark.key ? null : remark.key))} onOutside={() => setOutside(remark.key)}
      onMove={(action) => void move(action)} onUnsee={() => void unsee(remark)} />
  )

  return (
    <div>
      <Head title={`${t('diagnosis.page.title')} · ${map.name}`} />
      <MapViewHeader map={map} current="diagnosis" />
      {failed && !diagnosis ? (
        <div className="py-12 text-center">
          <p className="text-loam-700">{t('diagnosis.page.load_error')}</p>
          <Button className="mt-4" onClick={() => void read()}>{t('diagnosis.page.retry')}</Button>
        </div>
      ) : !diagnosis ? <Waiting /> : !drawn ? (
        <CompanionEmpty title={t('diagnosis.page.empty_title')} why={t('diagnosis.page.empty_why')}
          action={<ButtonLink href={`/maps/${map.id}`}>{t('diagnosis.page.empty_cta')}</ButtonLink>} />
      ) : (
        <>
          <header className="max-w-3xl">
            <p className="text-loam-600">{t('diagnosis.page.title')} · {t('diagnosis.page.read_at', { date: formatDate(diagnosis.readAt) })}</p>
            <h1 className="mt-1 text-3xl sm:text-4xl">{heading(diagnosis, lists.now.length)} <HelpButton slug="diagnostic-du-jardin" compact /></h1>
            {diagnosis.goodPoints.length > 0 && <p className="mt-2 font-hand text-2xl leading-tight text-leaf-700">{t('diagnosis.page.good_below', { count: diagnosis.goodPoints.length })}</p>}
            <p className="mt-3 leading-relaxed text-loam-700">{t('diagnosis.page.intro')}</p>
          </header>

          <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-8">
            <div className="space-y-4 lg:sticky lg:top-6">
              <PaintedPlan plan={diagnosis.plan} name={map.name} remarks={numbered} moment={moment ?? 'today'} onMoment={setMoment}
                selected={open} onSelect={(key) => { const remark = numbered.find((r) => r.key === key); if (remark) choose(remark) }} />
              <Button variant="ghost" disabled={reading} onClick={() => void read()}>
                <RotateCw className={`h-4 w-4 ${reading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />{t('diagnosis.page.read_again')}
              </Button>
              {failed && <p role="alert" className="text-sm text-clay-700">{t('diagnosis.page.load_error')}</p>}
            </div>

            <div className="space-y-7">
              {!diagnosis.entitled && <p className="text-loam-700">{diagnosis.remarks.length > 0 ? t('diagnosis.locked.safety_note') : t('diagnosis.locked.no_safety')}</p>}
              {lists.now.length > 0 && <Chapter title={t('diagnosis.page.now')}>{lists.now.map(row)}</Chapter>}
              {lists.later.length > 0 && <Chapter title={t('diagnosis.page.later')}>{lists.later.map(row)}</Chapter>}
              {diagnosis.locked.length > 0 && (
                <div className="space-y-4">
                  <Chapter title={t('diagnosis.locked.others')}>
                    {diagnosis.locked.map(({ theme, count }) => (
                      <li key={theme} className="flex items-center gap-3 px-4 py-3.5">
                        <Lock className="h-5 w-5 shrink-0 text-prune-600" aria-hidden />
                        <span className="flex-1 font-semibold text-loam-900">{t(`diagnosis.themes.${theme}`)}</span>
                        <span className="text-sm text-loam-600">{t('diagnosis.locked.count', { count })}</span>
                      </li>
                    ))}
                  </Chapter>
                  <PlanGate feature="diagnosis" canUpgrade={canUpgrade} />
                </div>
              )}
              {lists.seen.length > 0 && <Chapter title={t('diagnosis.page.seen')}>{lists.seen.map(row)}</Chapter>}
              {diagnosis.goodPoints.length > 0 && (
                <section className="rounded-2xl bg-leaf-50 p-5 ring-1 ring-leaf-600/20">
                  <h2 className="text-xl text-leaf-800">{t('diagnosis.page.good')}</h2>
                  <ul className="mt-3 space-y-3">
                    {diagnosis.goodPoints.map((good) => (
                      <li key={good.key} className="flex gap-3">
                        <Check className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />
                        <p className="leading-relaxed text-loam-800"><strong>{good.title}</strong> {good.why}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <p className="text-sm leading-relaxed text-loam-600">{t('diagnosis.page.closing')}</p>
            </div>
          </div>
          <OutsideSheet mapId={map.id} remark={numbered.find((r) => r.key === outside) ?? null} canEdit={canEdit} onKeep={keep} onClose={() => setOutside(null)} />
        </>
      )}
    </div>
  )
}

/** On the free plan, every remark found is counted, read or not: nothing is hidden. */
function heading(diagnosis: Diagnosis, toCorrect: number): string {
  const locked = diagnosis.locked.reduce((sum, l) => sum + l.count, 0)
  return locked > 0 ? t('diagnosis.locked.heading', { count: locked + diagnosis.remarks.length }) : t('diagnosis.page.heading', { count: toCorrect })
}

function Chapter({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-xl">{title}</h2>
      <ul className="mt-2 divide-y divide-loam-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-loam-900/10">{children}</ul>
    </section>
  )
}

function Waiting() {
  return (
    <div>
      <p className="font-hand text-2xl text-prune-700" role="status">{t('diagnosis.page.reading')}</p>
      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <Skeleton shape="block" className="h-80" />
        <div className="space-y-6"><SkeletonText /><SkeletonText /></div>
      </div>
    </div>
  )
}
