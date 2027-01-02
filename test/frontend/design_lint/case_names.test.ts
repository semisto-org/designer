import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { test } from 'node:test'

// macOS does not tell `Clash.tsx` from `clash.ts` in an import without its
// extension: the build fails there, and only there.
test('no two modules of a folder differ by case only', () => {
  const names = new Set(
    execSync('git ls-files "app/frontend/*.ts" "app/frontend/*.tsx" "mobile/src/*.ts" "mobile/src/*.tsx"', { encoding: 'utf8' })
      .split('\n')
      .map((file) => file.replace(/\.\w+$/, '')),
  )
  const seen = new Map<string, string>()
  const clashes = [...names].flatMap((name) => {
    const other = seen.get(name.toLowerCase())
    seen.set(name.toLowerCase(), name)
    return other ? [`${other} / ${name}`] : []
  })
  assert.deepEqual(clashes, [])
})
