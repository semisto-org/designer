import clsx from 'clsx'
import { FileText, Film, Music, Paperclip, X } from 'lucide-react'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { formatBytes } from '@/lib/money'

/** A file joined to a feedback, as the server describes it (Feedback#files_json). */
export type FeedbackFile = { name: string; contentType: string; byteSize: number; url: string; preview: boolean }

// Same limits as the server (Feedback::FILE_LIMIT, FILE_MAX_BYTES, FILES_MAX_BYTES).
export const FILE_LIMIT = 6
export const FILE_MAX_MB = 50
export const FILES_MAX_MB = 100

function FileIcon({ type }: { type: string }) {
  if (type.startsWith('video/')) return <Film className="h-4 w-4 shrink-0" aria-hidden />
  if (type.startsWith('audio/')) return <Music className="h-4 w-4 shrink-0" aria-hidden />
  if (type === 'application/pdf' || type.startsWith('text/')) return <FileText className="h-4 w-4 shrink-0" aria-hidden />
  return <Paperclip className="h-4 w-4 shrink-0" aria-hidden />
}

/**
 * The files joined to a feedback: pictures as thumbnails, everything else
 * as a named chip with its size. Each opens in a new tab.
 */
export function FeedbackFileList({ files, size = 'md', className }: { files: FeedbackFile[]; size?: 'sm' | 'md'; className?: string }) {
  if (files.length === 0) return null
  return (
    <ul aria-label={t('feedback.files.list')} className={clsx('flex flex-wrap items-start gap-2', className)}>
      {files.map((file) => (
        <li key={file.url}>
          <a href={file.url} target="_blank" rel="noopener noreferrer" title={file.name} className="block">
            {file.preview ? (
              <img src={file.url} alt={file.name} loading="lazy" className={clsx('rounded-lg object-cover ring-1 ring-loam-200 hover:ring-prune-400', size === 'sm' ? 'h-16 w-20' : 'h-24 w-32')} />
            ) : (
              <span className="inline-flex max-w-64 items-center gap-2 rounded-full bg-loam-50 px-3 py-1.5 text-sm text-loam-700 ring-1 ring-loam-200 hover:ring-prune-400">
                <FileIcon type={file.contentType} />
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-loam-500">{formatBytes(file.byteSize)}</span>
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  )
}

/** The files chosen in the dialog, before sending, each with a way to take it back. */
export function ChosenFiles({ files, onRemove }: { files: { file: File; url: string | null }[]; onRemove: (index: number) => void }) {
  if (files.length === 0) return null
  return (
    <ul aria-label={t('feedback.files.list')} className="flex flex-wrap gap-2">
      {files.map(({ file, url }, index) => (
        <li key={`${file.name}-${file.size}-${index}`} className="inline-flex max-w-full items-center gap-2 rounded-full bg-loam-50 py-1 pl-1 pr-1 text-sm text-loam-700 ring-1 ring-loam-200">
          {url ? (
            <img src={url} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="ml-2"><FileIcon type={file.type} /></span>
          )}
          <span className="max-w-48 truncate">{file.name}</span>
          <span className="shrink-0 text-loam-500">{formatBytes(file.size)}</span>
          <IconButton size="sm" tone="danger" label={t('feedback.files.remove', { name: file.name })} onClick={() => onRemove(index)}>
            <X aria-hidden />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}
