import { Head, Link } from '@inertiajs/react'
import type { Situation } from '@/public_maps/situation'
import { Box, Drone, Eye, MapPin } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Logo } from '@/components/Logo'
import { track } from '@/lib/analytics'
import { formatArea, t } from '@/lib/i18n'
import { formatDate } from '@/collab/time'
import { aerialViewLabel } from '@/drone/format'
import { PublicMapView } from '@/public_maps/PublicMapView'
import { PAPER_STYLE } from '@/public_maps/paperStyle'
import type { PublicMapProps } from '@/types/collab'

/**
 * A published map: read-only, no account, no editing, no comments. What it
 * shows is the snapshot the owner published (boundary, chosen layers,
 * region base layers), with a legend and its attribution.
 */
export default function PublicMapShow(props: PublicMapProps) {
  // The variant the plan is showing, so that the 3D view opens on it.
  const [variantId, setVariantId] = useState<number | null>(() => props.variants?.[0]?.id ?? null)
  const [situation, setSituation] = useState<Situation>('project')
  const { map } = props

  // Where the visitor came from: ?via=… on links Terranova makes, else direct.
  useEffect(() => {
    const via = new URLSearchParams(window.location.search).get('via')
    track('public_map_view', { source: via && /^[a-z_]{1,20}$/.test(via) ? via : 'direct' })
  }, [])

  return (
    <div className="fixed inset-0 flex flex-col overflow-clip overscroll-none bg-loam-100">
      <Head title={props.title}>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-loam-200 bg-white px-3">
        <Logo className="h-7 w-7 shrink-0" />
        <h1 className="truncate text-base">{props.title}</h1>
        {map.areaM2 != null && <span className="hidden text-sm text-loam-400 sm:inline">{formatArea(map.areaM2)}</span>}
        <span className="ml-auto" />
        {props.reliefPath && (
          <Link
            href={reliefHref(props.reliefPath, situation === 'today' ? 'existant' : variantId)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-prune-200 bg-white px-3 py-1 text-sm font-medium text-prune-700 hover:bg-prune-50"
            title={t('public_maps.relief.open_hint')}
            aria-label={t('public_maps.relief.open')}
          >
            <Box className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t('public_maps.relief.open')}</span>
          </Link>
        )}
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-loam-100 px-2.5 py-0.5 text-sm text-loam-600 lg:inline-flex">
          <Eye className="h-3.5 w-3.5" />
          {t('public_maps.read_only')}
        </span>
        <a
          href={`/essai?from=${encodeURIComponent(props.token)}`}
          onClick={() => track('try_address_open')}
          title={t('public_maps.try.hint')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-prune-700 px-3.5 py-1 text-sm font-medium text-white shadow-sm hover:bg-prune-800"
        >
          <MapPin className="h-4 w-4" aria-hidden="true" />
          {t('public_maps.try.button')}
        </a>
      </header>
      <PublicMapView {...props} mapStyle={props.placeHidden ? PAPER_STYLE : undefined} onVariant={setVariantId} onSituation={setSituation} className="relative min-h-0 flex-1" />
      <footer className="flex h-9 shrink-0 items-center justify-between gap-3 border-t border-loam-200 bg-white px-3 text-xs text-loam-500">
        <span>{t('public_maps.published_on', { date: formatDate(props.publishedAt) })}</span>
        {props.aerialView && (
          <span className="hidden min-w-0 items-center gap-1 truncate sm:inline-flex"><Drone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{aerialViewLabel(props.aerialView)}</span>
        )}
        <a href="/" className="font-medium text-prune-700 hover:underline">{t('public_maps.made_with')}</a>
      </footer>
    </div>
  )
}

/** The 3D view's address, opening on what the plan is showing: the land today or a variant. */
function reliefHref(path: string, view: number | 'existant' | null) {
  return view == null ? path : `${path}?variante=${view}`
}
