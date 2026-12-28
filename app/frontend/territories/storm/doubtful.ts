import type { StormWater } from '@/types/territories'

type Check = StormWater['check']
/** A peak this near the one that was measured is as good as such a calculation gets. */
const NEAR = [0.7, 1.4] as const
/** Beyond this, the picture is of no use. */
const FAR = [0.4, 2.5] as const
const outside = (peak: number, [least, most]: readonly [number, number]) => peak < least || peak > most

/** The river that was worked out farthest from what its gauge measured, where one is far; `useless`: they all are, by a lot. */
export function doubtOf(check: Check) {
  const gauges = check?.gauges ?? []
  const [worst] = gauges.filter(({ peak }) => outside(peak, NEAR)).sort((a, b) => Math.abs(Math.log(b.peak)) - Math.abs(Math.log(a.peak)))
  return worst ? { worst, useless: gauges.every(({ peak }) => outside(peak, FAR)) } : null
}
