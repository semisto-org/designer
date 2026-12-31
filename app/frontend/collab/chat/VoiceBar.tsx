import clsx from 'clsx'
import { Send, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { VoiceBars } from './VoiceBars'
import { VoiceLights } from './VoiceLights'
import { LIVE_BARS, MAX_SECONDS, clock, type VoiceRecorder } from './voice'

/** A spoken message being recorded, in place of the message box: give it up, or send it. */
export function VoiceBar({ recorder, busy, onSend }: { recorder: VoiceRecorder; busy: boolean; onSend: () => void }) {
  const { state, seconds, levels } = recorder
  const recording = state === 'recording'
  const full = state === 'stopped' && seconds >= MAX_SECONDS
  const status = full ? t('collab.chat.voice.full', { minutes: MAX_SECONDS / 60 }) : t(state === 'stopped' ? 'collab.chat.voice.stopped' : 'collab.chat.voice.recording')
  return (
    <div>
      <div className="relative isolate flex items-center gap-2 overflow-hidden rounded-full bg-loam-100 p-1.5">
        <VoiceLights on={recording} />
        <IconButton tone="danger" className="bg-white shadow-sm" label={t('collab.chat.voice.discard')} onClick={recorder.discard}><Trash2 /></IconButton>
        <span className={clsx('h-2.5 w-2.5 shrink-0 rounded-full', recording ? 'bg-clay-600 motion-safe:animate-pulse' : 'bg-loam-300')} aria-hidden />
        <span className="w-10 shrink-0 text-sm font-medium tabular-nums text-loam-900">{clock(seconds)}</span>
        <VoiceBars peaks={[...Array<number>(LIVE_BARS - levels.length).fill(0), ...levels]} played={1} className="min-w-0 max-w-64 flex-1" />
        <Button size="sm" className="ml-auto h-10" autoFocus onClick={onSend} disabled={busy || state === 'asking' || seconds < 0.6}>
          <Send className="h-4 w-4" />
          {t('collab.chat.send')}
        </Button>
      </div>
      <p role="status" className={clsx('text-sm', full ? 'mt-1.5 text-humus-800' : 'sr-only')}>{status}</p>
    </div>
  )
}
