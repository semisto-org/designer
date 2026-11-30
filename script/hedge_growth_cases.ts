// Writes test/fixtures/files/hedge_growth_cases.json from the browser's hedge growth
// (app/frontend/relief/hedges.ts), the cases the Ruby port (HedgeGrowth) must match.
// After a change to either side: node --experimental-strip-types script/hedge_growth_cases.ts
import { writeFileSync } from 'node:fs'
import { hedgeGrowth, hedgeSizeAt } from '../app/frontend/relief/hedges.ts'

const inputs: { kind: string; properties: Record<string, unknown> }[] = [
  { kind: 'hedge', properties: {} },
  { kind: 'hedge', properties: { rows: 1, spacing_m: 0.5, height_m: 1.5 } },
  { kind: 'hedge', properties: { rows: 3, spacing_m: 1.2, height_m: 5, width_m: 3 } },
  { kind: 'windbreak', properties: {} },
  { kind: 'windbreak', properties: { rows: 2, spacing_m: 4, height_m: 18 } },
  { kind: 'hedge_bank', properties: { height_m: 0.6, width_m: 1.5, rows: 2, spacing_m: 1 } },
  { kind: 'existing_hedge', properties: { height_m: 2 } },
  { kind: 'existing_hedge', properties: { height_m: '4.5', width_m: '2.5' } },
  { kind: 'swale', properties: {} },
]
const ages: (number | 'adult')[] = [-1, 0, 1, 3, 5, 10, 15, 30, 'adult']
const round = (v: number) => Math.round(v * 1e6) / 1e6
const cases = inputs.map((input) => {
  const growth = hedgeGrowth(input.kind, input.properties)
  return {
    input,
    growth,
    sizes: growth ? ages.map((age) => {
      const size = hedgeSizeAt(growth, age)
      return { age, expected: size && { height: round(size.height), width: round(size.width) } }
    }) : [],
  }
})
writeFileSync(process.argv[2] ?? 'test/fixtures/files/hedge_growth_cases.json', '{\n  "note": "Generated from app/frontend/relief/hedges.ts (hedgeGrowth, hedgeSizeAt). Regenerate with script/hedge_growth_cases.ts; checked by test/frontend/relief/hedges.test.ts and test/models/hedge_growth_test.rb.",\n  "cases": [\n' + cases.map((c) => '    ' + JSON.stringify(c)).join(',\n') + '\n  ]\n}\n')
console.log(`${cases.length} cases`)
