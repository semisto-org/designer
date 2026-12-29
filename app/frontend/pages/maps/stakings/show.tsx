import { Head, Link } from '@inertiajs/react'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { t } from '@/lib/i18n'
import { drawSheets, handOver, sheetsPdf } from '@/relief/fieldDay/sheets'
import type { StakingPage } from '@/relief/fieldDay/types'
import { levelText, metres } from '@/relief/fieldDay/words'

type Props = { map: { id: number; name: string }; page: StakingPage; mapUrl: string }

/**
 * The notebook page on its own: to print, to keep in the phone, and what the
 * square printed on it opens again when one is back inside.
 */
export default function StakingShow({ map, page, mapUrl }: Props) {
  const { staking } = page
  const title = t('field_day.page.title', { work: staking.label })
  const [images, setImages] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)
  const file = useRef<File | null>(null)

  useEffect(() => {
    let gone = false
    void drawSheets(map, page).then(async (sheets) => {
      if (gone) return
      setImages(sheets.map((sheet) => sheet.toDataURL('image/png')))
      file.current = await sheetsPdf(sheets, title)
    }).catch(() => setFailed(true))
    return () => { gone = true }
  }, [map, page, title])

  // « Imprimer » in the 3D view opens the page and the printer at once.
  const printed = useRef(false)
  useEffect(() => {
    if (!images || printed.current || !new URLSearchParams(window.location.search).has('print')) return
    printed.current = true
    window.setTimeout(() => window.print(), 300)
  }, [images])

  const { a, b } = staking.fixed
  return (
    <div className="min-h-dvh bg-loam-100 text-loam-900 print:min-h-0 print:bg-white">
      <Head title={`${title} · ${map.name}`} />
      <style>{'@page { size: A4; margin: 0 }'}</style>
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-loam-200 bg-paper px-4 py-2 print:hidden">
        <Link href={mapUrl} className="inline-flex min-h-11 items-center gap-1.5 text-base text-loam-800 hover:text-loam-950"><ArrowLeft className="size-4" aria-hidden />{t('field_day.page.sheet.to_relief')}</Link>
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" disabled={!images} onClick={() => { if (file.current) void handOver(file.current, window.matchMedia('(pointer: coarse)').matches) }}><Download className="size-5" aria-hidden />{t('field_day.page.sheet.keep')}</Button>
          <Button size="lg" disabled={!images} onClick={() => window.print()}><Printer className="size-5" aria-hidden />{t('field_day.page.sheet.print')}</Button>
        </div>
      </header>
      <main className="mx-auto grid max-w-3xl gap-6 px-3 py-6 print:block print:max-w-none print:p-0">
        <h1 className="sr-only">{title}</h1>
        {failed && <p role="alert">{t('field_day.page.sheet.failed')}</p>}
        {!images && !failed && <><p className="sr-only" role="status">{t('field_day.page.sheet.drawing')}</p><Skeleton className="aspect-[210/297] w-full" /></>}
        <div className="grid gap-6 print:block">
          {images?.map((image, i) => (
            <img key={i} src={image} alt={t(i ? 'field_day.page.sheet.behind' : 'field_day.page.sheet.front')} className="w-full shadow-lg ring-1 ring-loam-200 print:block print:h-[296mm] print:w-[210mm] print:break-after-page print:break-inside-avoid print:object-contain print:shadow-none print:ring-0 print:last:break-after-auto" />
          ))}
        </div>
        <table className="sr-only print:hidden">
          <caption>{t('field_day.page.sheet.table')}</caption>
          <thead><tr><th>{t('field_day.page.head.stake')}</th>{a && <th>{t('field_day.stakes.from', { mark: `A, ${a.label}` })}</th>}{b && <th>{t('field_day.stakes.from', { mark: `B, ${b.label}` })}</th>}<th>{t('field_day.page.head.along')}</th><th>{t('field_day.page.head.level')}</th></tr></thead>
          <tbody>
            {staking.stakes.map((stake) => (
              <tr key={stake.n}><th>{stake.label ? `${stake.n}, ${stake.label}` : stake.n}</th>{a && <td>{stake.a ? metres(stake.a.m) : ''}</td>}{b && <td>{stake.b ? metres(stake.b.m) : ''}</td>}<td>{metres(stake.along)}</td><td>{stake.level != null ? levelText(stake.level) : ''}</td></tr>
            ))}
          </tbody>
        </table>
      </main>
    </div>
  )
}

StakingShow.layout = () => null
