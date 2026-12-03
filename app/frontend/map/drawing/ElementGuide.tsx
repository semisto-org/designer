import { BookOpen } from 'lucide-react'
import { t, translations } from '@/lib/i18n'
import type { MapFeature } from '@/types'

type Guide = { what: string; when: string; example: string }

/**
 * What a water element is for, when to use it and a concrete example
 * (config/locales/element_guides.*.yml), or null for an element without one.
 * Never a price: prices change by region and year.
 */
export function elementGuide(layer: string, kind: string): Guide | null {
  if (layer !== 'water') return null
  const guide = translations('element_guides.water')[kind] as Partial<Guide> | undefined
  return guide && typeof guide.what === 'string' ? (guide as Guide) : null
}

/** Inspector section « À quoi ça sert ? » of a water element: its sentence, then when and an example, folded. */
export default function ElementGuideSection({ feature }: { feature: MapFeature }) {
  const guide = elementGuide(feature.properties.layer, feature.properties.kind)
  if (!guide) return null
  return (
    <section className="border-t border-loam-100 pt-3">
      <details className="group rounded-2xl bg-loam-50 p-3 text-sm text-loam-700">
        <summary className="flex cursor-pointer list-none items-start gap-1.5">
          <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-prune-600" aria-hidden />
          <span>
            <span className="block font-medium text-loam-900">{t('element_guides.labels.title')}</span>
            {guide.what}
          </span>
        </summary>
        <dl className="mt-2 space-y-1.5 pl-5.5">
          <div>
            <dt className="font-medium text-loam-800">{t('element_guides.labels.when')}</dt>
            <dd>{guide.when}</dd>
          </div>
          <div>
            <dt className="font-medium text-loam-800">{t('element_guides.labels.example')}</dt>
            <dd>{guide.example}</dd>
          </div>
        </dl>
      </details>
    </section>
  )
}
