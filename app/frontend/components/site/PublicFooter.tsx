import { Wordmark } from '@/components/Logo'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { content, tf } from '@/lib/content'
import { sitePath, type SitePage } from '@/lib/sitePaths'

type Entry = [href: string, label: string]

const page = (name: SitePage, label: string): Entry => [sitePath(name), label]

/** The public site's footer: the twin of app/views/site/_footer.html.erb, same strings and links. */
export function PublicFooter() {
  const groups: [string, Entry[]][] = [
    [tf('site_frame.footer.design'), [
      page('features', tf('site_frame.nav.features')), page('farms', tf('site_frame.footer.farms')), page('professionals', tf('site_frame.footer.professionals')),
      page('municipalities', tf('site_frame.footer.municipalities')), page('pricing', tf('site_frame.nav.pricing')), page('drone', tf('site_frame.footer.drone')),
    ]],
    [tf('site_frame.footer.know'), [
      ['/help', tf('site_frame.nav.help')], page('plants', tf('site_frame.footer.plants')), page('gallery', tf('site_frame.footer.gallery')),
      page('open_source', tf('site_frame.footer.open_source')), page('ecoconception', tf('site_frame.footer.ecoconception')),
    ]],
    ['Semisto', [
      page('about', tf('site_frame.footer.about_link')), ['https://www.semisto.org', 'semisto.org'],
      page('privacy', tf('site_frame.footer.privacy')), page('terms', tf('site_frame.footer.terms')),
    ]],
    [tf('site_frame.footer.guides_title'), [
      ...Object.entries(content<Record<string, string>>('site_frame.footer.guides_links')).map(([slug, label]): Entry => [`${sitePath('guides')}/${slug}`, label]),
      page('guides', tf('site_frame.footer.guides')),
    ]],
  ]
  return (
    <footer className="bg-prune-900 text-prune-100 print:hidden">
      <div className="mx-auto grid max-w-[82rem] grid-cols-2 gap-x-6 gap-y-9 px-5 pb-10 pt-14 sm:grid-cols-4 sm:px-8 lg:grid-cols-[1.7fr_1fr_1.15fr_1fr_1fr]">
        <div className="col-span-full lg:col-span-1">
          <a href={sitePath('home')} aria-label="Semisto Terranova" className="inline-flex"><Wordmark beta={false} onDark /></a>
          <p className="mt-4 max-w-md text-base leading-relaxed">{tf('site_frame.footer.about')}</p>
          <LanguageSwitch className="mt-4" onDark />
        </div>
        {groups.map(([title, links]) => (
          <nav key={title} aria-label={title}>
            <p className="text-base font-semibold text-white">{title}</p>
            <ul className="mt-2">
              {links.map(([href, label]) => <li key={href}><a href={href} className="inline-block py-1 text-base text-white hover:underline">{label}</a></li>)}
            </ul>
          </nav>
        ))}
        <p className="col-span-full text-sm leading-relaxed text-prune-200">{tf('site_frame.footer.address')}.<br />{tf('site_frame.footer.photos')}</p>
      </div>
    </footer>
  )
}
