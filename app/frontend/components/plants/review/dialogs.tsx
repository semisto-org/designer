import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Textarea } from '@/components/ui/Field'
import { Kbd } from '@/components/ui/Kbd'
import { t } from '@/lib/i18n'

/** A question to another reviewer: the sheet leaves the lot and comes back with the answer. */
export function AskDialog({ onClose, onSend }: { onClose: () => void; onSend: (question: string) => void }) {
  const [text, setText] = useState('')
  const send = () => { if (text.trim()) { onClose(); onSend(text.trim()) } }
  return (
    <Dialog open onClose={onClose} title={t('plant_review.ask.title')} dismissOnBackdrop={text.trim() === ''}
      footer={<><Button variant="ghost" className="min-h-11" onClick={onClose}>{t('common.cancel')}</Button><Button className="min-h-11" disabled={!text.trim()} onClick={send}>{t('plant_review.ask.send')}</Button></>}>
      <Field label={t('plant_review.ask.label')} hint={t('plant_review.ask.hint')}>
        <Textarea autoFocus rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send() } }} />
      </Field>
    </Dialog>
  )
}

const KEYS: [string[], string][] = [
  [['↵'], 'plant_review.keys.keep'], [['1', '2', '3'], 'plant_review.keys.take'], [['E'], 'plant_review.keys.write'], [['↑', '↓'], 'plant_review.keys.move'],
  [['S'], 'plant_review.keys.source'], [['P'], 'plant_review.keys.photos'], [['N', 'B'], 'plant_review.keys.sheets'], [['Z'], 'plant_review.keys.undo'],
  [['V'], 'plant_review.keys.view'], [['X'], 'plant_review.keys.reject'], [['A'], 'plant_review.keys.ask'], [['/'], 'plant_review.keys.search'],
]

export function KeysDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title={t('plant_review.keys.title')} footer={<Button onClick={onClose}>{t('plant_review.keys.done')}</Button>}>
      <dl className="grid gap-2.5">
        {KEYS.map(([keys, what]) => (
          <div key={what} className="flex items-center gap-3.5">
            <dt className="flex w-28 shrink-0 gap-1.5">{keys.map((k) => <Kbd key={k} always>{k}</Kbd>)}</dt><dd>{t(what)}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
}
