import type { ReactNode } from 'react'
import { vocab } from '@/components/plants/format'
import { ProvenanceBadge } from '@/components/plants/ProvenanceBadge'
import { Band } from '@/components/plants/sheet/Band'
import { Rating } from '@/components/plants/sheet/Facts'
import { Card } from '@/components/ui/Card'
import { formatNumber, t } from '@/lib/i18n'
import type { Provenance, VarietySheet } from '@/types/plants'

type Line = { key: string; label?: string; value: ReactNode; provenance?: Provenance }

function lines(v: VarietySheet): Line[] {
  const rows: (Line | false)[] = [
    v.tasteRating != null && { key: 'taste', label: t('plants.fields.taste_rating'), value: <Rating value={v.tasteRating} />, provenance: v.provenance.tasteRating },
    !!v.productivity && { key: 'productivity', label: t('plants.fields.productivity'), value: v.productivity },
    !!v.ripening && { key: 'ripening', label: t('plants.fields.ripening'), value: v.ripening, provenance: v.provenance.ripening },
    !!v.diseaseResistance && { key: 'disease', label: t('plants.fields.disease_resistance'), value: v.diseaseResistance },
    !!v.fertility && { key: 'fertility', label: t('plants.fields.fertility'), value: vocab('fertility', v.fertility), provenance: v.provenance.fertility },
    v.chillHours != null && { key: 'chill', label: t('plants.fields.chill_hours'), value: t('plants.units.chill_hours', { value: formatNumber(v.chillHours) }), provenance: v.provenance.chillHours },
    v.growingDegreeDays != null && { key: 'gdd', label: t('plants.fields.growing_degree_days'), value: t('plants.units.degree_days', { value: formatNumber(v.growingDegreeDays) }), provenance: v.provenance.growingDegreeDays },
    v.uses.length > 0 && { key: 'uses', value: t('plant_harvests.advice.good_for', { uses: v.uses.map((u) => t(`plant_harvests.advice.variety_uses.${u}`)).join(', ') }), provenance: v.provenance.uses },
    !!v.eatingUntilMonth && {
      key: 'keeping',
      value: `${v.pickingMonth ? `${t('plant_harvests.advice.picking', { month: t(`plant_harvests.months.${v.pickingMonth}`) })} · ` : ''}${t('plant_harvests.advice.eating_until', { until: t(`plant_harvests.months.${v.eatingUntilMonth}`) })}`,
    },
  ]
  return rows.filter((row): row is Line => !!row)
}

/** « Ses variétés »: a card for each one the catalogue describes, the names of the others. */
export function Varieties({ varieties, sources }: { varieties: VarietySheet[]; sources: boolean }) {
  const all = varieties.map((v) => ({ v, rows: lines(v) }))
  const described = all.filter(({ rows }) => rows.length > 0)
  const bare = all.filter(({ rows }) => rows.length === 0).map(({ v }) => (v.commonName ? `${v.name} (${v.commonName})` : v.name))
  return (
    <Band id="varietes" title={t('plant_page.varieties.title')}>
      {varieties.length === 0 && <p className="mt-4 max-w-[40em] text-lg text-loam-700">{t('plant_page.varieties.none')}</p>}
      {described.length > 0 && (
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {described.map(({ v, rows }) => (
            <Card key={v.id}>
              <h3 className="font-serif text-2xl">{v.name}</h3>
              {v.commonName && <p className="text-base text-loam-600">{v.commonName}</p>}
              <dl className="mt-3 space-y-2 text-base">
                {rows.map((row) => (
                  <div key={row.key} className="flex flex-wrap items-baseline gap-x-2">
                    {row.label && <dt className="text-loam-600">{row.label}</dt>}
                    <dd className="text-loam-900">{row.value}</dd>
                    {sources && row.provenance && <ProvenanceBadge provenance={row.provenance} large />}
                  </div>
                ))}
              </dl>
            </Card>
          ))}
        </div>
      )}
      {bare.length > 0 && <p className="mt-5 text-base text-loam-700">{t('plant_page.varieties.bare', { list: bare.join(', ') })}</p>}
    </Band>
  )
}
