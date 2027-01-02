import { useEffect, useRef } from 'react'
import { toast } from '@/components/ui/toast'
import { tf as t } from '@/lib/content'
import type { MapVariant } from '@/map/variants/variants'
import type { LandPage } from '@/relief/keep/land'
import type { MapFeature } from '@/types'
import { apart } from './apart.ts'

/** While two ideas are side by side, what both share parts the day one of them changes it: said the first time. */
export function useApart(land: LandPage, worked: MapVariant | null, variants: readonly MapVariant[], elements: readonly MapFeature[]) {
  const told = useRef(false)
  const now = useRef(elements)
  now.current = elements
  useEffect(() => {
    if (!worked) return
    const others = variants.filter((idea) => idea.id !== worked.id).map((idea) => idea.id)
    land.apart.current = (changes, fresh) => {
      const done = apart(changes, { idea: worked.id, others, elements: now.current, fresh })
      if (done.parted && !told.current) {
        told.current = true
        toast(t('relief_ideas.apart', { name: worked.name }))
      }
      return done.changes
    }
    return () => { land.apart.current = null }
  }, [land, worked, variants])
}
