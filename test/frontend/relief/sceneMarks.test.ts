import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Every method of the scene asks for a new image and new shadows, unless it is
// in one of two lists (scene.ts). A reading that calls a method left out of
// them asks for both all the same: a helper of the pointer once had every
// shadow drawn again at each move of the mouse.
const source = readFileSync(new URL('../../../app/frontend/relief/scene.ts', import.meta.url), 'utf8')
const list = (name: string) => {
  const from = source.indexOf(`const ${name} = new Set([`)
  return new Set([...source.slice(from, source.indexOf('])', from)).matchAll(/'(\w+)'/g)].map((m) => m[1]))
}
const reads = list('SCENE_READS')
const keeps = list('KEEPS_SHADOWS')

/** The class's methods and what each calls on itself. */
const calls = new Map<string, string[]>()
const body = source.slice(source.indexOf('export class ReliefScene'))
const heads = [...body.matchAll(/^ {2}(?:private |async |static )*(\w+)\((?:[^\n]*\{|)$/gm)]
heads.forEach((head, i) => {
  const text = body.slice(head.index, heads[i + 1]?.index)
  calls.set(head[1], [...text.slice(0, text.indexOf('\n  }\n')).matchAll(/this\.(\w+)\(/g)].map((m) => m[1]))
})

test('the lists name methods that exist', () => {
  assert.ok(calls.size > 80)
  for (const name of [...reads, ...keeps]) assert.ok(calls.has(name), name)
})

test('what only reads the scene, or leaves its shadows alone, calls nothing that does more', () => {
  const wrong: string[] = []
  for (const [name, called] of calls) {
    // The first and last moments of a scene do as they please.
    if (['constructor', 'dispose'].includes(name)) continue
    const free = reads.has(name) ? reads : keeps.has(name) ? new Set([...reads, ...keeps]) : null
    if (free) for (const other of called) if (calls.has(other) && !free.has(other)) wrong.push(`${name} calls ${other}`)
  }
  assert.deepEqual(wrong, [])
})
