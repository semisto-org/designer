import { Head } from '@inertiajs/react'
import { lazy, Suspense } from 'react'
import { t } from '@/lib/i18n'
import type { Said, WalkDesk, WalkEdition, WalkFiles } from '@/relief/walk/types'
import WalkPage from '@/relief/walk/page/WalkPage'

type Props = {
  walk: WalkEdition
  me: string | null
  host: string
  open: boolean
  said: Said[]
  files: WalkFiles
  buildingsUrl: string | null
  roadsUrl: string | null
  /** For the person who composes only: the page as their client will see it, before giving it. */
  preview?: { mapId: number; editionId: number; shared: boolean; desk: Omit<WalkDesk, 'stops' | 'answers'> }
}

/** Fetched by the person who composes, never by a client. */
const Give = lazy(() => import('@/relief/walk/Give'))

/** « La balade » (/walk/:token): a client's page, without an account. Its title says nothing of the place. */
export default function ClientWalk({ preview, ...page }: Props) {
  return (
    <>
      <Head title={t('relief_walk.page.title')}>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <WalkPage {...page} answersUrl={preview ? null : `${window.location.pathname.replace(/\/$/, '')}/answers`}>
        {preview && <Suspense fallback={null}><Give {...preview} heights={page.walk.exaggeration} /></Suspense>}
      </WalkPage>
    </>
  )
}
