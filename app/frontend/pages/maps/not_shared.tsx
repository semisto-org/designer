import { Head } from '@inertiajs/react'
import { LockKeyhole } from 'lucide-react'
import { ButtonLink } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { t } from '@/lib/i18n'

/**
 * A map's address opened by someone who is not invited to it (MapScoped#deny_map_access).
 * Says nothing about the map, only how to be invited: the link alone is not enough.
 */
export default function MapNotShared({ email }: { email: string }) {
  const steps = [t('collab.not_shared.steps.ask'), t('collab.not_shared.steps.invite'), t('collab.not_shared.steps.email')]
  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <Head title={t('collab.not_shared.page_title')} />
      <LockKeyhole className="h-10 w-10 text-loam-400" aria-hidden="true" />
      <h1 className="mt-4 text-2xl">{t('collab.not_shared.title')}</h1>
      <p className="mt-3 text-loam-600">{t('collab.not_shared.body', { email })}</p>

      <h2 className="mt-10 text-lg">{t('collab.not_shared.how_title')}</h2>
      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-3 text-loam-700">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-prune-100 text-sm font-medium text-prune-700">{index + 1}</span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      <HandNote className="mt-6">{t('collab.not_shared.note')}</HandNote>

      <div className="mt-10 flex flex-wrap items-center gap-3">
        <ButtonLink href="/maps" variant="secondary">{t('collab.joining.my_maps')}</ButtonLink>
        <ButtonLink href="/session/new?add=1" variant="ghost">{t('collab.not_shared.other_address')}</ButtonLink>
      </div>
    </div>
  )
}
