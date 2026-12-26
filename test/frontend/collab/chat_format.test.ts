import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { continueList, formatBlocks, toggleLines, toggleMark, type Span } from '../../../app/frontend/collab/chat/format.ts'

const cases = JSON.parse(readFileSync(new URL('../../fixtures/files/message_format_cases.json', import.meta.url), 'utf8')) as { body: string; html: string }[]
const TAGS = { bold: 'strong', italic: 'em', strike: 's', code: 'code' }
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')
const inline = (spans: Span[]) => spans.map((span) => span.marks.reduceRight((inner, mark) => `<${TAGS[mark]}>${inner}</${TAGS[mark]}>`, escape(span.text))).join('')
const html = (body: string) => formatBlocks(body).map((block) => {
  if (block.kind === 'text') return `<p>${inline(block.spans)}</p>`
  if (block.kind === 'quote') return `<blockquote>${inline(block.spans)}</blockquote>`
  const items = block.items.map((item) => `<li>${inline(item)}</li>`).join('')
  return block.kind === 'bullets' ? `<ul>${items}</ul>` : `<ol${block.start > 1 ? ` start="${block.start}"` : ''}>${items}</ol>`
}).join('')

// Two marks on neighbouring stretches are two tags here, one on the server.
const merged = (s: string) => s.replace(/<\/(strong|em|s)>(<(?!\/)[^>]+>)?<\1>/g, '$2')

test('reads the shared cases as the server does', () => {
  for (const { body, html: expected } of cases) assert.equal(merged(html(body)), merged(expected), body)
})

test('the phone app carries the same file', () => {
  const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
  assert.equal(read('mobile/src/lib/format.ts'), read('app/frontend/collab/chat/format.ts'))
})

test('a mark goes around the selection and comes off again', () => {
  const on = toggleMark({ text: 'On plante samedi !', start: 10, end: 17 }, '**')
  assert.deepEqual(on, { text: 'On plante **samedi** !', start: 12, end: 18 })
  assert.deepEqual(toggleMark(on, '**'), { text: 'On plante samedi !', start: 10, end: 16 })
  assert.deepEqual(toggleMark({ text: '', start: 0, end: 0 }, '*'), { text: '**', start: 1, end: 1 })
  // Italic inside bold adds itself, it does not eat the bold.
  assert.equal(toggleMark({ text: '**a**', start: 2, end: 3 }, '*').text, '***a***')
})

test('lines become a list, change kind and come back', () => {
  const all = { text: 'bêches\ngants', start: 0, end: 12 }
  const list = toggleLines(all, 'bullets')
  assert.equal(list.text, '- bêches\n- gants')
  const numbers = toggleLines(list, 'numbers')
  assert.equal(numbers.text, '1. bêches\n2. gants')
  assert.equal(toggleLines(numbers, 'numbers').text, 'bêches\ngants')
  assert.deepEqual(toggleLines({ text: 'a\nb', start: 3, end: 3 }, 'quote'), { text: 'a\n> b', start: 5, end: 5 })
})

test('a line break carries the list on, and leaves it on an empty item', () => {
  assert.deepEqual(continueList('- a\n', 4), { text: '- a\n- ', cursor: 6 })
  assert.deepEqual(continueList('9. a\nsuite', 5), { text: '9. a\n10. suite', cursor: 9 })
  assert.deepEqual(continueList('- a\n- \n', 7), { text: '- a\n', cursor: 4 })
  assert.equal(continueList('a\n', 2), null)
  assert.equal(continueList('- a', 3), null)
})
