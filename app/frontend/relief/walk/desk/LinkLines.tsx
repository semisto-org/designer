import { Check, Copy, Send, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { confirmAction } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { tf as t } from '@/lib/content'
import type { WalkDesk, WalkLink } from '../types.ts'

const addressOf = (link: WalkLink) => `${window.location.origin}${link.path}`

/** Each person's own address, to copy or hand on, and to take back at once. */
export function LinkLines({ mapId, links, onDesk }: { mapId: number; links: readonly WalkLink[]; onDesk: (desk: WalkDesk) => void }) {
  const [copied, setCopied] = useState<number | null>(null)
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator && window.matchMedia('(pointer: coarse)').matches

  async function copy(link: WalkLink) {
    try {
      await navigator.clipboard.writeText(addressOf(link))
      setCopied(link.guestId)
      toast(t('relief_walk.give.copied'), { tone: 'success' })
    } catch { /* The address is in sight, to be selected by hand. */ }
  }
  async function takeBack(link: WalkLink) {
    const name = link.name.split(' ')[0]
    if (!(await confirmAction({ title: t('relief_walk.give.take_back_title', { name }), body: <><p>{t('relief_walk.give.take_back_body')}</p><p className="mt-2">{t('relief_walk.give.take_back_conversation')}</p></>, tone: 'danger', roomy: true, confirmLabel: t('relief_walk.give.take_back') }))) return
    try {
      const { walk } = await api<{ walk: WalkDesk }>(`/maps/${mapId}/client_walk/links/${link.guestId}`, { method: 'DELETE' })
      onDesk(walk)
      toast(t('relief_walk.give.taken', { name }), { tone: 'success' })
    } catch {
      toast(t('relief_walk.give.failed'), { tone: 'error' })
    }
  }

  return (
    <ul className="space-y-3">
      {links.map((link) => (
        <li key={link.guestId}>
          <label className="block">
            <span className="font-hand text-xl leading-tight text-prune-800">{t('relief_walk.give.link', { name: link.name.split(' ')[0] })}</span>
            <input readOnly value={addressOf(link)} onFocus={(event) => event.currentTarget.select()} className="walk-field min-h-[44px] border-x-0! border-t-0! px-0! focus:ring-0! w-full truncate bg-transparent py-1.5 text-sm text-loam-800 outline-none" />
          </label>
          <div className="flex flex-wrap items-center gap-1 pt-1">
            <Button onClick={() => void copy(link)} className="min-h-[44px]">{copied === link.guestId ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}{t('relief_walk.give.copy')}</Button>
            {canShare && <Button variant="ghost" onClick={() => void navigator.share({ url: addressOf(link) }).catch(() => {})} className="min-h-[44px]"><Send className="h-4 w-4" aria-hidden />{t('relief_walk.give.share')}</Button>}
            <Button variant="danger-ghost" onClick={() => void takeBack(link)} className="min-h-[44px]"><Undo2 className="h-4 w-4" aria-hidden />{t('relief_walk.give.take_back')}</Button>
          </div>
        </li>
      ))}
      <li className="text-sm leading-snug text-loam-700">{t('relief_walk.give.only')}</li>
    </ul>
  )
}
