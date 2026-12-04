import * as turf from '@turf/turf'
import { ArrowDownRight, ArrowLeftRight, CloudRain, Footprints, Gauge } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Field, Input, Select } from '@/components/ui/Field'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { formatArea, formatNumber, t } from '@/lib/i18n'
import { storedProperties } from '@/map/drawing/catalog'
import { bar } from '@/map/drawing/computed'
import { saveFeature } from '@/map/drawing/save'
import { useEditor } from '@/map/editor/EditorContext'
import { isEndpoint, isLink, receives } from '@/map/panels/applies'
import { collectors, downspoutZones, isRoof, runoffShare, TANK_KINDS, tankCapacity, type WaterFeature } from '@/map/water/collection'
import RoofSizing from '@/map/water/RoofSizing'
import type { MapFeature } from '@/types'

const POLYGONS = ['Polygon', 'MultiPolygon']

const CHOICES = 12
type EndKey = 'from_id' | 'to_id'

/** Metres from a point to an element: to its nearest point for a line, to its middle otherwise. */
function distanceTo(point: number[], f: MapFeature): number {
  const p = turf.point(point)
  if (f.geometry.type === 'LineString') return turf.pointToLineDistance(p, turf.lineString(f.geometry.coordinates), { units: 'meters' })
  if (f.geometry.type === 'MultiLineString') {
    return Math.min(...f.geometry.coordinates.map((line) => turf.pointToLineDistance(p, turf.lineString(line), { units: 'meters' })))
  }
  return turf.distance(p, turf.pointOnFeature(f), { units: 'meters' })
}

/** GET /maps/:id/water_links/:feature_id (WaterLinks::Report). */
type Endpoint = { id: number; kind: string; label: string; aboveGroundM: number }
type LinkReport = {
  from: Endpoint | null
  to: Endpoint | null
  relief: boolean
  slopeDropM: number | null
  dropM: number | null
  pressureBar: number | null
}

const meters = (m: number) => `${formatNumber(Math.round(m * 10) / 10)} m`
const endId = (f: MapFeature, key: EndKey) => (typeof f.properties[key] === 'number' ? (f.properties[key] as number) : null)
const label = (f: MapFeature) => f.properties.name || t(`editor.kinds.${f.properties.kind}`)

/**
 * « Raccordements » of a water link: the element it leaves and the one it
 * reaches (snapped by the server when an end is drawn on them, changeable
 * here), and the drop between them with the pressure it gives at the
 * outlet. On a tank or a pond: the links that leave it or reach it.
 */
export default function LinksSection({ feature }: { feature: MapFeature }) {
  if (!isLink(feature)) {
    return (
      <>
        <Collection feature={feature} />
        {isRoof(feature.properties.kind) && POLYGONS.includes(feature.geometry.type) && <RoofSizing feature={feature} />}
        <LinkedTo feature={feature} />
      </>
    )
  }
  // A swale has its own ends, and the pipes that pour into it.
  return (
    <>
      <LinkEnds feature={feature} />
      {receives(feature) && <LinkedTo feature={feature} />}
    </>
  )
}

function LinkEnds({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const from = endId(feature, 'from_id')
  const to = endId(feature, 'to_id')
  const [report, setReport] = useState<LinkReport | null>(null)
  const coords = feature.geometry.type === 'LineString' ? feature.geometry.coordinates : []

  // Nearest elements first, from each end of the line.
  const choices = useMemo(() => {
    const endpoints = editor.features.filter((f) => f.properties.id !== feature.properties.id && f.properties.status !== 'rejected' && isEndpoint(f))
    const near = (point: number[] | undefined) => {
      if (!point) return endpoints.slice(0, CHOICES)
      return endpoints
        .map((f) => ({ f, d: distanceTo(point, f) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, CHOICES)
        .map(({ f }) => f)
    }
    return { from_id: near(coords[0]), to_id: near(coords[coords.length - 1]) }
  }, [editor.features, feature.properties.id, coords])

  useEffect(() => {
    if (from == null && to == null) {
      setReport(null)
      return
    }
    let live = true
    api<LinkReport>(`/maps/${editor.map.id}/water_links/${feature.properties.id}`)
      .then((r) => live && setReport(r))
      .catch(() => live && setReport(null))
    return () => { live = false }
  }, [editor.map.id, feature.properties.id, from, to, feature.properties.updatedAt])

  function link(key: EndKey, value: string) {
    const properties = storedProperties(feature)
    properties[key] = value ? Number(value) : null
    void saveFeature(editor, feature.properties.id, { properties })
  }

  // The water runs the other way: the line's points reversed, its ends swapped, in one save.
  function reverse() {
    if (feature.geometry.type !== 'LineString') return
    const properties = storedProperties(feature)
    properties.from_id = to
    properties.to_id = from
    void saveFeature(editor, feature.properties.id, {
      geometry: { type: 'LineString', coordinates: [...feature.geometry.coordinates].reverse() },
      properties,
    })
  }

  const byId = (id: number | null) => (id == null ? null : editor.features.find((f) => f.properties.id === id) ?? null)

  function endField(key: EndKey) {
    const current = byId(endId(feature, key))
    const options = current && !choices[key].includes(current) ? [current, ...choices[key]] : choices[key]
    const title = t(key === 'from_id' ? 'water_links.from' : 'water_links.to')
    if (!editor.canEdit) {
      return (
        <div className="flex justify-between gap-2 text-sm">
          <span className="text-loam-500">{title}</span>
          <span className="text-right">{current ? label(current) : t('water_links.none')}</span>
        </div>
      )
    }
    return (
      <Field label={title}>
        <Select value={current?.properties.id ?? ''} onChange={(e) => link(key, e.target.value)}>
          <option value="">{t('water_links.none')}</option>
          {options.map((f) => <option key={f.properties.id} value={f.properties.id}>{label(f)}</option>)}
        </Select>
      </Field>
    )
  }

  return (
    <section className="space-y-2 border-t border-loam-100 pt-3">
      <h3 className="text-sm font-medium text-loam-700">{t('water_links.title')}</h3>
      {endField('from_id')}
      {endField('to_id')}
      {editor.canEdit && coords.length >= 2 && (
        <Button variant="ghost" size="sm" className="-ml-3" onClick={reverse}>
          <ArrowLeftRight className="h-4 w-4" aria-hidden />
          {t('water_links.reverse')}
        </Button>
      )}
      {editor.canEdit && <p className="text-sm text-loam-500">{t('water_links.snapped')}</p>}
      {report?.dropM != null && <Drop report={report} />}
    </section>
  )
}

function Drop({ report }: { report: LinkReport }) {
  const drop = report.dropM!
  const height = report.from?.aboveGroundM ?? 0
  return (
    <div className="space-y-1 rounded-2xl bg-loam-50 p-3 text-sm text-loam-700">
      <p className="flex items-start gap-1.5 font-medium text-loam-900">
        <ArrowDownRight className="mt-0.5 h-4 w-4 shrink-0 text-prune-600" aria-hidden />
        {t('water_links.drop', { value: meters(drop) })}
      </p>
      {report.relief && report.slopeDropM != null && height > 0 && (
        <p>{t('water_links.drop_detail', { height: meters(height), slope: meters(report.slopeDropM) })}</p>
      )}
      {!report.relief && <p className="text-loam-500">{t('water_links.drop_height_only')}</p>}
      {report.pressureBar != null ? (
        <p className="flex items-start gap-1.5">
          <Gauge className="mt-0.5 h-4 w-4 shrink-0 text-leaf-700" aria-hidden />
          {t('water_links.pressure', { value: bar(report.pressureBar) })}
        </p>
      ) : drop < 0 && <p className="text-humus-700">{t('water_links.uphill')}</p>}
      <p className="text-loam-500">{t('water_links.pressure_hint')}</p>
      <p className="flex items-start gap-1.5 text-leaf-800">
        <Footprints className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {t('water_links.look')}
      </p>
    </div>
  )
}

function LinkedTo({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const id = feature.properties.id
  const links = editor.features.filter((f) => isLink(f) && f.properties.status !== 'rejected' && (endId(f, 'from_id') === id || endId(f, 'to_id') === id))
  if (links.length === 0) return null
  const byId = (other: number | null) => (other == null ? null : editor.features.find((f) => f.properties.id === other) ?? null)

  return (
    <section className="space-y-1 border-t border-loam-100 pt-3">
      <h3 className="text-sm font-medium text-loam-700">{t('water_links.links_title')}</h3>
      <ul className="space-y-0.5">
        {links.map((link) => {
          const out = endId(link, 'from_id') === id
          const other = byId(endId(link, out ? 'to_id' : 'from_id'))
          return (
            <li key={link.properties.id}>
              <Button variant="ghost" size="sm" className="-ml-3 text-left font-normal" onClick={() => editor.select(link.properties.id)}>
                {t(out ? 'water_links.out' : 'water_links.in', { link: label(link), other: other ? label(other) : t('water_links.nowhere') })}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const liters = (area: number, share: number) => Math.round(area * share * 10)

/**
 * What an element collects when it rains (map/water/collection): a
 * downspout its part of the roof, a terrace or a path linked to a tank its
 * runoff (editable), a tank or a pond the surfaces that fill it.
 */
function Collection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const features = editor.features as unknown as WaterFeature[]
  const id = feature.properties.id
  const kind = feature.properties.kind
  const zones = useMemo(() => downspoutZones(features), [features])
  const all = useMemo(() => collectors(features, zones), [features, zones])
  const own = all.get(id)
  const roofZones = isRoof(kind) ? [...zones.values()].filter((z) => z.roofId === id) : []
  const fed = useMemo(() => {
    const ins = editor.features.filter((f) => isLink(f) && f.properties.status !== 'rejected' && endId(f, 'to_id') === id)
    const sources = new Set(ins.map((f) => endId(f, 'from_id')))
    return [...all.values()].filter((c) => sources.has(c.id as number))
  }, [editor.features, all, id])

  if (kind === 'downspout' && !own) {
    return <Box><p className="text-loam-500">{t('water_links.collection.no_roof')}</p></Box>
  }
  if (roofZones.length) {
    const area = roofZones.reduce((sum, z) => sum + z.area, 0)
    return <Box><p>{t('water_links.collection.roof_split', { count: roofZones.length, area: formatArea(area) })}</p></Box>
  }
  if (own) {
    const roof = kind === 'downspout' ? editor.features.find((f) => f.properties.id === zones.get(id)?.roofId) : null
    return (
      <Box>
        {roof && <p>{t('water_links.collection.roof_part', { roof: label(roof), area: formatArea(own.area) })}</p>}
        <p className="flex items-start gap-1.5 font-medium text-loam-900">
          <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-prune-600" aria-hidden />
          {t('water_links.collection.collects', { area: formatArea(own.area), pct: Math.round(own.share * 100), liters: formatNumber(liters(own.area, own.share)) })}
        </p>
        {kind !== 'downspout' && <RunoffField feature={feature} />}
      </Box>
    )
  }
  if (!fed.length) return null
  const area = fed.reduce((sum, c) => sum + c.area, 0)
  const per10 = fed.reduce((sum, c) => sum + liters(c.area, c.share), 0)
  const capacity = TANK_KINDS.has(kind) ? tankCapacity(feature as unknown as WaterFeature) * 1000 : 0
  return (
    <Box>
      <p className="flex items-start gap-1.5 font-medium text-loam-900">
        <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-prune-600" aria-hidden />
        {t('water_links.collection.fed', { area: formatArea(area), liters: formatNumber(per10) })}
      </p>
      {capacity > 0 && per10 > 0 && <p>{t('water_links.collection.full_after', { mm: formatNumber(Math.round(capacity / per10 * 10)) })}</p>}
      <p className="flex items-start gap-1.5 text-leaf-800">
        <Footprints className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {t('water_links.collection.look')}
      </p>
    </Box>
  )
}

function Box({ children }: { children: ReactNode }) {
  return (
    <section className="space-y-1 border-t border-loam-100 pt-3">
      <h3 className="text-sm font-medium text-loam-700">{t('water_links.collection.title')}</h3>
      <div className="space-y-1 rounded-2xl bg-loam-50 p-3 text-sm text-loam-700">{children}</div>
    </section>
  )
}

/** The share of the rain that runs off: the library's figure for the surface, or the person's own. */
function RunoffField({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const own = feature.properties.runoff_pct
  const fallback = Math.round(runoffShare(feature.properties.kind, { ...feature.properties, runoff_pct: undefined } as Record<string, unknown>) * 100)
  const [value, setValue] = useState(typeof own === 'number' ? String(own) : '')
  useEffect(() => setValue(typeof own === 'number' ? String(own) : ''), [own])
  if (!editor.canEdit) return null

  function save() {
    const n = value.trim() === '' ? null : Math.min(100, Math.max(0, Number(value)))
    if (n != null && !Number.isFinite(n)) return
    if (n === (typeof own === 'number' ? own : null)) return
    const properties = storedProperties(feature)
    properties.runoff_pct = n
    void saveFeature(editor, feature.properties.id, { properties })
  }

  return (
    <Field label={t('water_links.collection.runoff')} hint={t('water_links.collection.runoff_hint', { pct: fallback })}>
      <Input type="number" min={0} max={100} step={5} inputMode="numeric" placeholder={String(fallback)} value={value}
        onChange={(e) => setValue(e.target.value)} onBlur={save} />
    </Field>
  )
}
