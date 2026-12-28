import { t } from '@/lib/i18n'

/** Where a long piece of work of the server stands, and that one may leave meanwhile. */
export function BuildProgress({ text, progress }: { text: string; progress?: number }) {
  return (
    <div role="status" className="grid gap-2">
      <p>{text}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-loam-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? 0} aria-label={t('territories.detailed.progress')}>
        <div className="h-full rounded-full bg-leaf-600 transition-[width] duration-700" style={{ width: `${Math.max(2, progress ?? 0)}%` }} />
      </div>
      <p className="text-loam-600">{t('territories.detailed.leave')}</p>
    </div>
  )
}
