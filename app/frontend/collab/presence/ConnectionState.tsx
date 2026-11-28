import clsx from 'clsx'
import { Wifi, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '@/lib/i18n'
import { usePresence } from './presence'

const SHOW_AFTER_MS = 3_000
const BACK_FOR_MS = 4_000

/**
 * The live link to the others, said only when it matters: cut for more
 * than a few seconds (Wi-Fi, a laptop waking up), then « back, up to date »
 * for a moment once it returns and the page has caught up.
 */
export function ConnectionState() {
  const { online } = usePresence()
  const [shown, setShown] = useState<'off' | 'back' | null>(null)

  useEffect(() => {
    if (online === false) {
      const timer = window.setTimeout(() => setShown('off'), SHOW_AFTER_MS)
      return () => window.clearTimeout(timer)
    }
    if (online) {
      setShown((was) => (was === 'off' ? 'back' : was))
      const timer = window.setTimeout(() => setShown(null), BACK_FOR_MS)
      return () => window.clearTimeout(timer)
    }
    setShown(null)
    return undefined
  }, [online])

  if (!shown) return null
  const off = shown === 'off'
  return (
    <span
      role="status"
      title={off ? t('live.connection.off_hint') : undefined}
      className={clsx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium print:hidden',
        off ? 'bg-humus-50 text-humus-700 ring-1 ring-inset ring-humus-200' : 'bg-leaf-50 text-leaf-700 ring-1 ring-inset ring-leaf-200',
      )}
    >
      {off ? <WifiOff className="h-4 w-4" aria-hidden /> : <Wifi className="h-4 w-4" aria-hidden />}
      <span className="hidden sm:inline">{t(off ? 'live.connection.off' : 'live.connection.back')}</span>
    </span>
  )
}
