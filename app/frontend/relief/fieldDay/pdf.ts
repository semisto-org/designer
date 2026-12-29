// The page as a PDF, written here from the pictures the screen already
// shows: nothing to fetch, so that it can be made at the end of a garden
// without a connection. Tested in test/frontend/relief.

/** One side of a sheet: its picture, already compressed as the PDF keeps it. */
export type Picture = { width: number; height: number; bytes: Uint8Array; filter: 'FlateDecode' | 'DCTDecode' }

const POINTS_PER_MM = 72 / 25.4
/** Text of a PDF's own notes: UTF-16, so that « é » stays « é ». */
const hex = (text: string) => `<FEFF${[...text].flatMap((c) => c.split('')).map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('').toUpperCase()}>`

export function pdfOf(pictures: readonly Picture[], { width, height, title }: { width: number; height: number; title: string }): Blob {
  const parts: Array<string | Uint8Array> = []
  const starts: number[] = []
  let length = 0
  const add = (part: string | Uint8Array) => { parts.push(part); length += part.length }
  const object = (body: string, stream?: Uint8Array) => {
    starts.push(length)
    add(`${starts.length} 0 obj\n${body}\n`)
    if (stream) { add('stream\n'); add(stream); add('\nendstream\n') }
    add('endobj\n')
  }
  const [w, h] = [width, height].map((mm) => (mm * POINTS_PER_MM).toFixed(2))
  add('%PDF-1.4\n%\u007f\u007f\u007f\u007f\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  // Three objects a side, after the catalogue, the list of pages and the title.
  object(`<< /Type /Pages /Count ${pictures.length} /Kids [${pictures.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`)
  object(`<< /Title ${hex(title)} /Producer (Semisto Terranova) >>`)
  pictures.forEach((picture, i) => {
    const page = 4 + i * 3
    const drawn = `q ${w} 0 0 ${h} 0 0 cm /Side Do Q`
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Side ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`)
    object(`<< /Length ${drawn.length} >>`, ascii(drawn))
    const parms = picture.filter === 'FlateDecode' ? ` /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${picture.width} >>` : ''
    object(`<< /Type /XObject /Subtype /Image /Width ${picture.width} /Height ${picture.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${picture.filter}${parms} /Length ${picture.bytes.length} >>`, picture.bytes)
  })
  const table = length
  add(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`)
  add(`trailer\n<< /Size ${starts.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`)
  return new Blob(parts.map((part) => (typeof part === 'string' ? ascii(part) : part) as Uint8Array<ArrayBuffer>), { type: 'application/pdf' })
}

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))

/** The rows of a picture, its transparency left out, each written as what changed since the one above: paper is mostly white. */
export function rowsOf(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Uint8Array {
  const line = width * 3 + 1
  const rows = new Uint8Array(line * height)
  for (let y = 0; y < height; y++) {
    const start = y * line
    rows[start] = 2
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      for (let c = 0; c < 3; c++) rows[start + 1 + x * 3 + c] = rgba[at + c] - (y ? rgba[at - width * 4 + c] : 0)
    }
  }
  return rows
}

/** As the format wants it (zlib), by the browser itself. */
export async function deflated(bytes: Uint8Array): Promise<Uint8Array> {
  const packed = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(packed).arrayBuffer())
}
