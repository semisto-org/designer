import { Head } from '@inertiajs/react'
import { Logo } from '@/components/Logo'
import { t } from '@/lib/i18n'

/** 410: the client was taken out of the conversation, or their link changed. */
export default function ClientConversationGone() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 py-16 text-center">
      <Head title={t('messages.client.page.gone.title')}>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Logo className="h-12 w-12" />
      <h1 className="mt-5 font-serif text-2xl font-semibold text-loam-950">{t('messages.client.page.gone.title')}</h1>
      <p className="mt-3 text-loam-700">{t('messages.client.page.gone.body')}</p>
    </main>
  )
}
