import clsx from 'clsx'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import type { SpeciesPhoto } from '@/types/plants'

/** Always which plant this is, once its name has scrolled away. */
export function StickyBar({ shown, name, photo, links, onAdd }: {
  shown: boolean
  name: string
  photo?: SpeciesPhoto | null
  links: { href: string; label: string }[]
  onAdd: () => void
}) {
  return (
    <div
      inert={!shown}
      className={clsx(
        'fixed inset-x-0 top-0 z-40 border-b border-loam-200 bg-white/95 shadow-md backdrop-blur transition-transform duration-200 motion-reduce:transition-none print:hidden',
        shown ? 'translate-y-0' : '-translate-y-[110%]',
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
        {photo && <img src={photo.cardUrl} alt="" className="h-12 w-14 shrink-0 rounded-xl object-cover" />}
        <p className="min-w-0 flex-1 truncate font-serif text-2xl text-loam-900 lg:flex-none lg:max-w-56">{name}</p>
        <nav aria-label={t('plant_page.nav.label')} className="hidden min-w-0 flex-1 justify-center lg:flex">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="whitespace-nowrap rounded-full px-3 py-2.5 text-base text-loam-700 hover:bg-prune-50 hover:text-prune-700">{link.label}</a>
          ))}
        </nav>
        <Button onClick={onAdd} className="min-h-11 shrink-0" aria-label={t('plant_page.add.button')}>
          <Plus className="h-4 w-4" aria-hidden /><span className="sm:hidden">{t('plant_page.add.add')}</span><span className="hidden sm:inline">{t('plant_page.add.button')}</span>
        </Button>
      </div>
    </div>
  )
}
