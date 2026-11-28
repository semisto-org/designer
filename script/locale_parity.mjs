#!/usr/bin/env node
// Translation guard: every interface string exists in French and in Dutch
// (Michael, 2026-11-28: « chaque ajout/modification de texte, directement en
// français et néerlandais »). It reads config/locales/*.yml, merged per
// language, and refuses:
//   missing      a French key with no Dutch value
//   orphan       a Dutch key French does not have (renamed or removed)
//   variables    a Dutch value without the %{variables} of its French one
//
// The French keys still waiting for Dutch when the guard arrived are frozen
// in config/locale_parity_baseline.txt: the check fails only on a key that is
// not listed there, so a new or changed string comes with its Dutch, and the
// list only shrinks. A changed French value is not detected: change its
// Dutch in the same commit.
//
//   node script/locale_parity.mjs            check (CI)
//   node script/locale_parity.mjs --update   rewrite the baseline after translating
//   node script/locale_parity.mjs --report   translated share per top-level key

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const LOCALES_DIR = join(ROOT, 'config/locales')
export const BASELINE = 'config/locale_parity_baseline.txt'
const SOURCE = 'fr'
const TARGET = 'nl'

const isTree = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function merge(target, source) {
  for (const [key, value] of Object.entries(source ?? {})) {
    if (isTree(value) && isTree(target[key])) merge(target[key], value)
    else target[key] = value
  }
  return target
}

/** Leaves of a tree, by dotted key. An array is one leaf (a list of words, the FAQ). */
export function flatten(tree, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(tree ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isTree(value)) flatten(value, path, out)
    else out.set(path, value)
  }
  return out
}

export function loadLocales(dir = LOCALES_DIR) {
  const merged = {}
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.yml')).sort()) {
    const tree = parse(readFileSync(join(dir, name), 'utf8')) ?? {}
    for (const [locale, keys] of Object.entries(tree)) merged[locale] = merge(merged[locale] ?? {}, keys)
  }
  return merged
}

const variables = (value) => new Set([...JSON.stringify(value ?? '').matchAll(/%\{(\w+)\}/g)].map((m) => m[1]))

export function compare(locales) {
  const source = flatten(locales[SOURCE])
  const target = flatten(locales[TARGET])
  const missing = []
  const variableMismatches = []
  for (const [key, value] of source) {
    if (!target.has(key) || target.get(key) === null || target.get(key) === '') {
      // An empty French value needs no Dutch.
      if (value !== null && value !== '') missing.push(key)
      continue
    }
    const expected = variables(value)
    const found = variables(target.get(key))
    const lost = [...expected].filter((name) => !found.has(name))
    if (lost.length > 0) variableMismatches.push(`${key} (${lost.map((n) => `%{${n}}`).join(', ')})`)
  }
  const orphans = [...target.keys()].filter((key) => !source.has(key))
  return { total: source.size, missing, orphans, variableMismatches }
}

function readBaseline() {
  const path = join(ROOT, BASELINE)
  if (!existsSync(path)) return new Set()
  return new Set(readFileSync(path, 'utf8').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#')))
}

function writeBaseline(missing) {
  const header = [
    '# French interface keys not yet translated into Dutch (script/locale_parity.mjs).',
    '# This list only shrinks: translate a key into config/locales/<area>.nl.yml,',
    '# then run `npm run locales:parity -- --update`. Never add a key by hand.',
  ]
  writeFileSync(join(ROOT, BASELINE), `${[...header, ...[...missing].sort()].join('\n')}\n`)
}

function report({ total, missing }) {
  const byTop = new Map()
  const waiting = new Set(missing)
  for (const key of flatten(loadLocales()[SOURCE]).keys()) {
    const top = key.split('.')[0]
    const entry = byTop.get(top) ?? { total: 0, done: 0 }
    entry.total += 1
    if (!waiting.has(key)) entry.done += 1
    byTop.set(top, entry)
  }
  const rows = [...byTop].sort((a, b) => b[1].total - a[1].total)
  for (const [top, { total: count, done }] of rows) console.log(`${String(Math.round((done / count) * 100)).padStart(3)} %  ${String(done).padStart(5)} / ${String(count).padEnd(5)} ${top}`)
  console.log(`\n${total - missing.length} of ${total} keys in Dutch.`)
}

function main(args) {
  const result = compare(loadLocales())
  if (args.includes('--report')) return report(result)
  if (args.includes('--update')) {
    writeBaseline(result.missing)
    console.log(`Baseline: ${result.missing.length} keys still in French only.`)
    return
  }
  const baseline = readBaseline()
  const fresh = result.missing.filter((key) => !baseline.has(key))
  const problems = [
    ...fresh.map((key) => `missing    ${key}: add its Dutch to config/locales/<area>.nl.yml`),
    ...result.orphans.map((key) => `orphan     ${key}: Dutch key without French (renamed or removed?)`),
    ...result.variableMismatches.map((key) => `variables  ${key}: missing from the Dutch value`),
  ]
  const translated = result.total - result.missing.length
  console.log(`Translation guard: ${translated} of ${result.total} keys in Dutch.`)
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    console.error(`\n${problems.length} problem(s). Every new or changed French string comes with its Dutch (CLAUDE.md, « Language »).`)
    process.exitCode = 1
  }
  const stillMissing = new Set(result.missing)
  const stale = [...baseline].filter((key) => !stillMissing.has(key)).length
  if (stale > 0) console.log(`${stale} baseline entries are translated or gone: \`npm run locales:parity -- --update\` lowers the list.`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2))
