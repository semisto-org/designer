import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { test } from 'node:test'
import { deflated, pdfOf, rowsOf } from '../../../app/frontend/relief/fieldDay/pdf.ts'

/** Undoes the rows, as a reader of PDF does. */
function picture(rows: Uint8Array, width: number, height: number): number[] {
  const out: number[] = []
  for (let y = 0; y < height; y++) {
    assert.equal(rows[y * (width * 3 + 1)], 2)
    for (let i = 0; i < width * 3; i++) out.push((rows[y * (width * 3 + 1) + 1 + i] + (y ? out[(y - 1) * width * 3 + i] : 0)) & 255)
  }
  return out
}

test('the picture comes back as it was, without its transparency', async () => {
  const rgba = Uint8Array.from([255, 250, 10, 255, 0, 1, 2, 255, 3, 200, 90, 255, 255, 255, 255, 255])
  const packed = await deflated(rowsOf(rgba, 2, 2))
  assert.deepEqual(picture(inflateSync(packed), 2, 2), [255, 250, 10, 0, 1, 2, 3, 200, 90, 255, 255, 255])
})

test('every object of the PDF is where its table says, on two A4 sides', async () => {
  const bytes = await deflated(rowsOf(new Uint8Array(4 * 4), 2, 2))
  const side = { width: 2, height: 2, bytes, filter: 'FlateDecode' as const }
  const pdf = pdfOf([side, side], { width: 210, height: 297, title: 'Piqueter : Baissière' })
  const text = Buffer.from(await pdf.arrayBuffer()).toString('latin1')
  assert.ok(text.startsWith('%PDF-1.4'))
  const table = Number(/startxref\n(\d+)/.exec(text)![1])
  assert.equal(text.slice(table, table + 4), 'xref')
  const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
  assert.equal(starts.length, 9)
  starts.forEach((at, i) => assert.ok(text.slice(at).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`))
  assert.equal(text.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g)?.length, 2)
  assert.ok(text.includes('/Title <FEFF0050'))
})
