import { Link } from '@inertiajs/react'
import type { ReactNode } from 'react'
import { formatDate } from '@/components/plants/format'
import { SuggestCorrection, type CorrectionOptions } from '@/components/plants/SuggestCorrection'
import { Band } from '@/components/plants/sheet/Band'
import { Avatar } from '@/collab/Avatar'
import { t } from '@/lib/i18n'
import type { PlantContributor, PlantContributors, SpeciesSheet } from '@/types/plants'

/** What the catalogue owes someone in all; nothing when this plant is all there is. */
function totals({ added, reviewed }: PlantContributor): string | null {
  if (added + reviewed < 2) return null
  const list = [
    added > 0 && t('plant_page.thanks.totals_added', { count: added }),
    reviewed > 0 && t('plant_page.thanks.totals_reviewed', { count: reviewed }),
  ].filter(Boolean).join(', ')
  return t('plant_page.thanks.totals', { list })
}

/** « Elle est au catalogue grâce à eux »: the people behind the sheet, and the way to join them. */
export function Thanks({ species: s, contributors: c, correction }: { species: SpeciesSheet; contributors: PlantContributors; correction: CorrectionOptions | null }) {
  const fieldName = (field: string) => t(`plants.corrections.fields.${field}`).toLowerCase()
  // One card per person, with all they did for this plant.
  const people = new Map<number, { person: PlantContributor; did: string[] }>()
  const credit = (person: PlantContributor | null, did: (p: PlantContributor) => string) => {
    if (!person) return
    const card = people.get(person.person) ?? { person, did: [] }
    card.did.push(did(person))
    people.set(person.person, card)
  }
  credit(c.addedBy, (p) => t('plant_page.thanks.added', { date: formatDate(p.on) }))
  credit(c.reviewedBy, (p) => t('plant_page.thanks.reviewed', { date: formatDate(p.on) }))
  c.correctedBy.forEach((one) => credit(one, () => t('plant_page.thanks.corrected', { fields: one.fields.map(fieldName).join(', ') })))
  const photographer = s.photo?.author
  const count = people.size + (photographer ? 1 : 0)
  const toVerify = Object.values(s.provenance).filter((r) => r.status === 'to_verify').length

  return (
    <Band
      id="merci"
      className="mt-16 bg-prune-900 py-16 text-white sm:mt-20"
      title={<span className="text-white">{t(`plant_page.thanks.${count > 1 && people.size > 0 ? 'title' : people.size === 1 ? 'title_one' : 'title_none'}`)}</span>}
    >
      <p className="mt-3 max-w-[38em] text-lg text-prune-200">{t(people.size > 0 ? 'plant_page.thanks.subtitle' : 'plant_page.thanks.subtitle_none')}</p>
      {count > 0 && (
        <ul className="mt-9 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-7 gap-y-9 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
          {[...people.values()].map(({ person, did }) => (
            <Someone key={person.person} picture={<Avatar name={person.firstName} url={person.avatarUrl} className="h-20 w-20 text-3xl! sm:h-24 sm:w-24" />} name={person.firstName} did={did} more={totals(person)} />
          ))}
          {s.photo && photographer && (
            <Someone
              picture={<img src={s.photo.cardUrl} alt="" className="h-20 w-20 rounded-full object-cover sm:h-24 sm:w-24" />}
              name={photographer} did={[t(s.photo.source === 'inaturalist' ? 'plant_page.thanks.photographed_inaturalist' : 'plant_page.thanks.photographed')]}
            />
          )}
        </ul>
      )}
      {correction && (
        <div className="mt-11 flex flex-wrap items-center justify-between gap-6 border-t border-white/20 pt-7">
          <p className="max-w-[36em] text-lg">{toVerify > 0 ? t('plant_page.thanks.to_verify', { count: toVerify }) : t('plant_page.thanks.know_better')}</p>
          <SuggestCorrection species={s} options={{ ...correction, pending: 0 }} prominent />
        </div>
      )}
      <p className="mt-7 text-base text-prune-200">
        <Link href="/account#catalogue" className="underline decoration-prune-300 underline-offset-4 hover:text-white">{t('plant_page.thanks.discreet')}</Link>
      </p>
    </Band>
  )
}

function Someone({ picture, name, did, more }: { picture: ReactNode; name: string; did: string[]; more?: string | null }) {
  return (
    <li>
      {picture}
      <p className="mt-3 font-serif text-2xl leading-tight [overflow-wrap:anywhere] sm:text-3xl">{name}</p>
      {did.map((line) => <p key={line} className="mt-1.5 text-base text-prune-200">{line}</p>)}
      {more && <p className="mt-1 text-base text-prune-200">{more}</p>}
    </li>
  )
}
