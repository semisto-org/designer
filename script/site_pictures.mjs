#!/usr/bin/env node
// Writes config/site_pictures.yml: the widths and heights of the public
// site's pictures (app/frontend/images/site/<name>-<width>.webp), read from
// the files. Run it after adding or replacing one.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIR = join(ROOT, 'app/frontend/images/site')

/** Width and height of a WebP file (lossy, lossless or extended). */
export function webpSize(buffer) {
  const chunk = buffer.toString('ascii', 12, 16)
  if (chunk === 'VP8 ') return [buffer.readUInt16LE(26) & 0x3fff, buffer.readUInt16LE(28) & 0x3fff]
  if (chunk === 'VP8L') {
    const bits = buffer.readUInt32LE(21)
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
  }
  return [buffer.readUIntLE(24, 3) + 1, buffer.readUIntLE(27, 3) + 1]
}

const pictures = {}
for (const file of readdirSync(DIR).sort()) {
  const match = file.match(/^(.+)-(\d+)\.webp$/)
  if (!match) continue
  const [width, height] = webpSize(readFileSync(join(DIR, file)))
  if (width !== Number(match[2])) throw new Error(`${file} is ${width} px wide`)
  ;(pictures[match[1]] ??= []).push([width, height])
}
const lines = Object.entries(pictures).map(([name, sizes]) => `${name}: { ${sizes.sort((a, b) => a[0] - b[0]).map(([w, h]) => `${w}: ${h}`).join(', ')} }`)
writeFileSync(join(ROOT, 'config/site_pictures.yml'), `# Sizes of app/frontend/images/site, written by script/site_pictures.mjs.\n${lines.join('\n')}\n`)
console.log(`${lines.length} pictures`)
