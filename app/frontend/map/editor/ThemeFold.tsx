import { ChevronRight, Droplets, ListChecks, Shapes, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { t } from '@/lib/i18n'
import type { SheetTheme } from '@/map/panels/registry'

export const SHEET_THEMES: SheetTheme[] = ['water', 'project', 'follow']
const ICONS: Record<SheetTheme, LucideIcon> = { water: Droplets, project: Shapes, follow: ListChecks }
const KEY = 'terranova.sheet-fold.'

/**
 * One theme of an element's sheet (« L'eau et la terre », « Dans le
 * projet », « À suivre »), folded until asked: a pond's sheet used to show
 * everything at once (Cathy, December 2026). The person's choice is
 * remembered per theme on this browser. The sections stay mounted while
 * folded, since only they know whether they have something to show: a fold
 * whose sections are all empty hides itself.
 */
export function ThemeFold({ theme, children }: { theme: SheetTheme; children: ReactNode }) {
  const [open, setOpen] = useState(() => read(theme))
  const Icon = ICONS[theme]
  return (
    <details
      open={open}
      data-sheet-theme={theme}
      onToggle={(e) => {
        const next = e.currentTarget.open
        setOpen(next)
        write(theme, next)
      }}
      className="group/theme border-t border-loam-200 pt-3 has-[>[data-fold-body]:empty]:hidden"
    >
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-prune-700 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 transition-transform group-open/theme:rotate-90" aria-hidden />
        <Icon className="h-4 w-4" aria-hidden />
        {t(`editor.inspector.themes.${theme}`)}
      </summary>
      <div data-fold-body className="mt-3 space-y-3 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">{children}</div>
    </details>
  )
}

function read(theme: SheetTheme): boolean {
  try { return window.localStorage.getItem(KEY + theme) === '1' } catch { return false }
}

function write(theme: SheetTheme, open: boolean) {
  try { window.localStorage.setItem(KEY + theme, open ? '1' : '0') } catch { /* private window: the choice lasts the visit */ }
}
