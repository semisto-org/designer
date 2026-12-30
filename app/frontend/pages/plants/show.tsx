import { Head } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import { photoCredit, photoLink } from '@/components/plants/SpeciesPhoto'
import type { CorrectionOptions } from '@/components/plants/SuggestCorrection'
import { AddToMap } from '@/components/plants/sheet/AddToMap'
import { Facts } from '@/components/plants/sheet/Facts'
import { FitBand } from '@/components/plants/sheet/FitBand'
import { Growth } from '@/components/plants/sheet/Growth'
import { Hero } from '@/components/plants/sheet/Hero'
import { SeeIt } from '@/components/plants/sheet/SeeIt'
import { StickyBar } from '@/components/plants/sheet/StickyBar'
import { Thanks } from '@/components/plants/sheet/Thanks'
import { Varieties } from '@/components/plants/sheet/Varieties'
import { YearBand } from '@/components/plants/sheet/YearBand'
import { Dialog } from '@/components/ui/Dialog'
import { t } from '@/lib/i18n'
import type {
  CatalogueRegion, MapForSpecies, ObservationStats, PlantContributors, SharedPlace, SpeciesGrowth, SpeciesOnMyMap, SpeciesPlantings, SpeciesSheet,
} from '@/types/plants'

type Props = {
  species: SpeciesSheet
  contributors: PlantContributors
  growth: SpeciesGrowth
  /** The person's maps it can be added to, and how it suits one of them. */
  maps: MapForSpecies[]
  fit: SpeciesOnMyMap | null
  observations: ObservationStats | null; plantings: SpeciesPlantings; region: CatalogueRegion | null
  sharedPlantings: SharedPlace[]; materials: string[]
  /** « Suggérer une correction », for a signed-in person on a reviewed species. */
  correction: CorrectionOptions | null
}

/**
 * The page of a plant (Michael, 2026-12-30): met in its photo, then its year,
 * the years it takes to grow, whether it suits the person's own land, all the
 * catalogue knows, where to go and see it, and the people it owes its place to.
 */
export default function PlantShow({ species: s, contributors, growth, maps, fit, observations, plantings, region, sharedPlantings, materials, correction }: Props) {
  const name = s.commonName ?? s.latinName
  const hero = useRef<HTMLElement>(null)
  const [past, setPast] = useState(false)
  const [adding, setAdding] = useState(false)
  const [photo, setPhoto] = useState(false)
  const [sources, setSources] = useState(false)

  useEffect(() => {
    const el = hero.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const links = [
    { href: '#annee', label: t('plant_page.nav.year') },
    { href: '#taille', label: t('plant_page.nav.size') },
    { href: '#jardin', label: t('plant_page.nav.fit') },
    { href: '#fiche', label: t('plant_page.nav.facts') },
    { href: '#varietes', label: t('plant_page.nav.varieties') },
    { href: '#voir', label: t('plant_page.nav.see') },
    { href: '#merci', label: t('plant_page.nav.thanks') },
  ]

  return (
    <>
      <Head title={name} />
      <StickyBar shown={past} name={name} photo={s.photo} links={links} onAdd={() => setAdding(true)} />
      <Hero ref={hero} species={s} name={name} country={region?.country} contributors={contributors} correction={correction} onAdd={() => setAdding(true)} onPhoto={() => setPhoto(true)} />
      <YearBand
        month={new Date().getMonth() + 1}
        months={{ flowering: s.floweringMonths, fruiting: s.fruitingMonths, harvest: s.harvestMonths, pruning: s.pruningMonths }}
        provenance={{ flowering: s.provenance.floweringMonths, fruiting: s.provenance.fruitingMonths, harvest: s.provenance.harvestMonths, pruning: s.provenance.pruningMonths }}
        sources={sources}
      />
      <Growth species={s} growth={growth} />
      <FitBand species={s} fit={fit} />
      <Facts species={s} sources={sources} onSources={setSources} />
      <Varieties varieties={s.varieties} sources={sources} />
      <SeeIt species={s} name={name} plantings={plantings} sharedPlantings={sharedPlantings} materials={materials} observations={observations} />
      <Thanks species={s} contributors={contributors} correction={correction} />

      <AddToMap open={adding} onClose={() => setAdding(false)} speciesId={s.id} name={name} maps={maps} />
      {s.photo && (
        <Dialog
          open={photo} onClose={() => setPhoto(false)} size="wide" title={name}
          footer={
            <p className="mr-auto text-sm text-loam-700">
              {s.photo.licenseUrl
                ? <a href={s.photo.licenseUrl} target="_blank" rel="noopener license" className="hover:underline">{photoCredit(s.photo)}</a>
                : photoCredit(s.photo)}
              {' · '}
              <a href={s.photo.pageUrl} target="_blank" rel="noopener" className="underline underline-offset-2">{photoLink(s.photo)}</a>
            </p>
          }
        >
          <img src={s.photo.url} alt={t('plants.photo.alt', { name })} className="min-h-0 flex-1 bg-loam-950 object-contain" />
        </Dialog>
      )}
    </>
  )
}
