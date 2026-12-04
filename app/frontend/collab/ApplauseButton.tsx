import clsx from 'clsx'
import { ChipButton } from '@/components/ui/ChipButton'
import { t } from '@/lib/i18n'
import type { CommentData } from '@/types/collab'

/**
 * The applause under a message. Nobody yet: a quiet grey « Applaudir », no
 * coloured emoji, so the thread does not look applauded all over. Once
 * someone has, 👏 and the count.
 */
export function ApplauseButton({ applause, onApplaud }: { applause: CommentData['applause']; onApplaud: () => void }) {
  const { count, mine, names } = applause

  if (count === 0) {
    return (
      <ChipButton
        onClick={onApplaud}
        className="!bg-transparent !px-1.5 !py-0.5 !text-loam-400 !ring-0 hover:!text-loam-700"
      >
        {t('collab.comments.applaud')}
      </ChipButton>
    )
  }

  return (
    <ChipButton
      onClick={onApplaud}
      pressed={mine}
      aria-label={t(mine ? 'collab.comments.unapplaud' : 'collab.comments.applaud')}
      title={names.join(', ')}
      className={clsx('!py-0.5', !mine && '!bg-transparent !ring-0 hover:!bg-humus-50')}
    >
      <span aria-hidden="true">👏</span>
      <span>{count}</span>
    </ChipButton>
  )
}
