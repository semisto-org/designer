import type { SoilFractions } from '@/types/map_data'

/** One soil depth as a strip, from the finest grain to the coarsest. The
 *  figures are written under it, so the strip itself says nothing more. */
export default function SoilFractionsBar({ fractions }: { fractions: SoilFractions }) {
  return (
    <div aria-hidden="true" className="my-1 flex h-2.5 w-full overflow-hidden rounded-full ring-1 ring-loam-200">
      <span className="bg-humus-800" style={{ flexGrow: fractions.clay }} />
      <span className="bg-humus-500" style={{ flexGrow: fractions.silt }} />
      <span className="bg-humus-200" style={{ flexGrow: fractions.sand }} />
    </div>
  )
}
