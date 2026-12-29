// Measures the 3D view on one of the bench's three maps, always the same
// (bin/rails relief:bench): what it weighs, what it asks of the graphics card,
// and what it costs the page while someone turns it, moves a plant or goes
// from one year to another.
//
//   bin/rails relief:bench
//   RAILS_ENV=development bin/vite build
//   node script/relief_bench.mjs garden --device ipad --out tmp/relief_bench/garden-ipad.json
//
//   bare | valley | garden | <map id>
//   --device mac (1440 × 900, default) | ipad (1376 × 1032, touch)
//   --dpr 1        one pixel per point instead of the two of a Retina screen: three times
//                  quicker, and truer for the main thread, that the software renderer
//                  slows down (compare its figures at the same --dpr only)
//   --steps 20     moves of each gesture, one image each
//   --shots <dir>  photographs of the view, on arrival and close, at year 15
//   --profile <dir>  a .cpuprofile of the opening and of each gesture, for the
//                  browser's developer tools; slows the page, so not for comparing
//   --out <file>   the report, also written to the standard output
//
// Requires `bin/rails s` on PORT (default 3000) in development: the page hands
// over what the bench needs there (`window.__relief`, app/frontend/relief/bench.ts).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { DEVICES, openBench, words } from './relief_bench/open.mjs'
import { mainThread } from './relief_bench/main_thread.mjs'

const NOTE = 'Drawn without a graphics card (SwiftShader): images per second and drawing times mean NOTHING here. Only counts, weights and the main thread\'s own work can be compared.'

const [first, ...rest] = process.argv.slice(2)
const args = Object.fromEntries(rest.reduce((pairs, arg, i) => (arg.startsWith('--') ? [...pairs, [arg.slice(2), rest[i + 1]]] : pairs), []))
const map = first && !first.startsWith('--') ? first : 'garden'
const device = args.device ?? 'mac'
if (!DEVICES[device]) throw new Error(`Unknown device: ${device} (${Object.keys(DEVICES).join(', ')})`)
const steps = Number(args.steps ?? 20)
const REST_MS = 5000
/** Where one stands to work: metres, degrees from north, degrees from straight down. */
const WORKING = { distance: 80, bearing: 20, pitch: 58 }

const say = (line) => console.error(line)
const round = (value, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits
const megabytes = (bytes) => round(bytes / 1024 / 1024, 1)
const kilobytes = (bytes) => Math.round(bytes / 1024)
const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0

say(NOTE)
const traffic = []
const bench = await openBench({ map, device, dpr: args.dpr && Number(args.dpr), onPage: weigh })
const { page } = bench
const failures = []
page.on('pageerror', (error) => failures.push(String(error)))
// Every run must find the same garden: a gesture that saves something is a mistake of the bench.
page.on('request', (request) => {
  if (request.method() === 'GET' || !/\/maps\/\d+\/(features|variants)/.test(request.url())) return
  failures.push(`The map was changed (${request.method()} ${new URL(request.url()).pathname}): run bin/rails relief:bench again`)
})

const report = {
  note: NOTE, map, mapId: bench.id, device, dpr: args.dpr ? Number(args.dpr) : DEVICES[device].deviceScaleFactor, steps,
  measuredAt: new Date().toISOString(),
}
try {
  report.yardstickMs = await yardstick()
  let scene = false
  const load = await profiled('opening', () => mainThread(bench.browser, page, async () => {
    scene = await bench.open()
    if (scene) await bench.settle()
  }))
  if (scene) await measure(load)
  else {
    report.weight = await weights()
    report.load = { ...work(load), scene: 'none: this map has no relief yet' }
    await shoot('arrival')
  }
} catch (error) {
  failures.push(String(error.stack ?? error))
} finally {
  report.failures = failures
  await bench.close()
}

console.log(JSON.stringify(report, null, 2))
if (args.out) {
  mkdirSync(dirname(args.out), { recursive: true })
  writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`)
}
summary()
if (failures.length) process.exitCode = 1

async function measure(load) {
  const arrived = await page.evaluate(() => ({ firstImageMs: window.__gl.firstDraw(), ...window.__relief.bench.counts() }))
  report.weight = await weights()
  report.load = { firstImageMs: round(arrived.firstImageMs), completeMs: round(arrived.wholeAt), ...work(load), uploadedMB: megabytes(sum((await read()).images, 'uploaded')) }
  await shoot('arrival')

  // The cars first: they pass at rest, and would add images to every gesture.
  await bench.ask('sendCar')
  await page.waitForFunction(() => window.__relief.bench.state().cars > 0, null, { timeout: 5000 }).catch(() => {})
  const withCar = (await bench.ask('state')).cars > 0
  report.rest = { withCar: withCar ? await atRest() : null }
  await page.evaluate(() => window.__relief.setCars(false))
  await bench.settle()
  report.rest.alone = await atRest()

  // The whole land, as one arrives on it.
  report.overview = { image: await oneImage(), scene: await sceneOf() }
  report.orbit = await gesture('orbit', orbit)

  // Then eighty metres away, in summer, as one works in the garden: the plants
  // show their leaves, and a hand moves one, or goes through the years.
  await page.getByRole('radio', { name: words.summer }).click()
  await bench.ask('stand', WORKING)
  await bench.settle()
  report.plantDrag = await gesture('plant', plantDrag, pickUpPlant, putBack)
  report.yearChange = await gesture('year', yearChange)
  report.close = { image: await oneImage(), scene: await sceneOf() }
  await shoot('close')
}

// ---- What comes over the network ------------------------------------------------

/** Every answer, as production sends it: the development server does not compress, so text counts at its gzip size. */
async function weigh(page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  const answers = {}
  // Read again from the browser's cache: nothing comes over the network.
  const known = new Set()
  cdp.on('Network.requestServedFromCache', ({ requestId }) => known.add(requestId))
  cdp.on('Network.responseReceived', ({ requestId, response }) => { answers[requestId] = response })
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    const { url, mimeType, fromDiskCache } = answers[requestId] ?? {}
    if (!url?.startsWith('http') || fromDiskCache || known.has(requestId)) return
    const path = new URL(url).pathname
    const kind = /javascript/.test(mimeType) ? 'javascript'
      : /\/relief\/files\/|\/relief\/(grid|surface|landcover|texture)/.test(path) || /octet-stream/.test(mimeType) || (path.includes('/relief') && /image/.test(mimeType)) ? 'terrain'
      : /css/.test(mimeType) ? 'css' : /font|woff/.test(mimeType) ? 'fonts' : /image/.test(mimeType) ? 'images' : 'data'
    traffic.push(cdp.send('Network.getResponseBody', { requestId }).then(({ body, base64Encoded }) => {
      const bytes = Buffer.from(body, base64Encoded ? 'base64' : 'utf8')
      const text = /javascript|css|json|html|svg|text/.test(mimeType)
      return { path, kind, raw: bytes.length, sent: text ? gzipSync(bytes).length : bytes.length }
    }, () => ({ path, kind, raw: encodedDataLength, sent: encodedDataLength })))
  })
}

async function weights() {
  // The bench's own file is not part of the view.
  const files = (await Promise.all(traffic)).filter(({ path }) => !/\/bench-[^/]*\.js$/.test(path))
  const kinds = {}
  for (const { kind, raw, sent } of files) {
    const total = (kinds[kind] ??= { files: 0, rawKB: 0, sentKB: 0 })
    total.files++
    total.rawKB += raw / 1024
    total.sentKB += sent / 1024
  }
  for (const total of Object.values(kinds)) Object.assign(total, { rawKB: Math.round(total.rawKB), sentKB: Math.round(total.sentKB) })
  return {
    ...kinds, totalSentKB: Object.values(kinds).reduce((all, { sentKB }) => all + sentKB, 0),
    heaviest: files.sort((a, b) => b.sent - a.sent).slice(0, 10).map(({ path, sent, raw }) => ({ path, sentKB: kilobytes(sent), rawKB: kilobytes(raw) })),
  }
}

// ---- What the graphics card is asked ---------------------------------------------

function read() {
  return page.evaluate(() => window.__gl.read())
}

function sum(images, key) {
  return images.reduce((all, image) => all + image[key], 0)
}

/** The middle one of several images, with its passes: « 4096x4096 » is the shadows', the rest what the screen shows. */
function imageOf(images) {
  if (!images.length) return null
  return {
    triangles: median(images.map((image) => image.triangles)), calls: median(images.map((image) => image.calls)),
    uploadedKB: kilobytes(median(images.map((image) => image.uploaded))),
    passes: images.at(-1).passes,
  }
}

/** One image asked for on purpose: what the scene costs to draw, its shadows left as they are. */
async function oneImage() {
  await page.evaluate(() => window.__gl.mark())
  await page.evaluate(() => {
    const image = window.__relief.bench.nextImage(20_000)
    window.__relief.scene.loop.invalidate()
    return image
  })
  return imageOf((await read()).images)
}

async function sceneOf() {
  const { memory, largest } = await read()
  const all = Object.values(memory).reduce((a, b) => a + b, 0)
  return {
    ...(await bench.ask('counts')),
    gpuMemoryMB: { total: megabytes(all), ...Object.fromEntries(Object.entries(memory).map(([key, bytes]) => [key, megabytes(bytes)])) },
    largest: largest.map(({ what, bytes }) => ({ what, MB: megabytes(bytes) })),
  }
}

async function atRest() {
  const before = await bench.ask('counts')
  await page.evaluate(() => window.__gl.mark())
  const task = await mainThread(bench.browser, page, () => page.waitForTimeout(REST_MS))
  const after = await bench.ask('counts')
  return { seconds: REST_MS / 1000, images: after.images - before.images, wholeImages: after.whole - before.whole, ...work(task), image: imageOf((await read()).images) }
}

// ---- What the page's own thread does ---------------------------------------------

function work({ cpuMs, longestMs, longestClockMs, longTasks }) {
  return { mainThreadMs: cpuMs, longestTaskMs: longestMs, longestTaskWithWaitingMs: longestClockMs, tasksOver50ms: longTasks }
}

/** How fast this machine is today: the same sum, to compare two reports with. */
async function yardstick() {
  return page.evaluate(() => {
    const times = Array.from({ length: 7 }, () => {
      const start = performance.now()
      const list = new Float32Array(200_000)
      for (let k = 0; k < 10; k++) for (let i = 0; i < list.length; i++) list[i] = Math.sqrt(list[i] + i * 0.5) + k
      return performance.now() - start
    })
    return Math.round(times.sort((a, b) => a - b)[3] * 10) / 10
  })
}

/** With --profile, which functions the time went to (and it takes longer: do not compare those times). */
async function profiled(name, act) {
  if (!args.profile) return act()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.start')
  const answer = await act()
  const { profile } = await cdp.send('Profiler.stop')
  await cdp.detach()
  mkdirSync(args.profile, { recursive: true })
  writeFileSync(join(args.profile, `${map}-${device}-${name}.cpuprofile`), JSON.stringify(profile))
  return answer
}

/** A gesture and what it costs, per image too: a machine that keeps up draws sixty of them a second. */
async function gesture(name, act, prepare, tidy) {
  const ready = prepare ? await prepare() : true
  if (!ready) return { skipped: 'nothing to do it with on this map' }
  const before = await bench.ask('counts')
  await page.evaluate(() => window.__gl.mark())
  const task = await profiled(name, () => mainThread(bench.browser, page, () => act(ready)))
  const { images } = await read()
  const after = await bench.ask('counts')
  await tidy?.()
  await bench.settle()
  const drawn = after.whole - before.whole
  return { images: drawn, ...work(task), mainThreadMsPerImage: drawn ? round(task.cpuMs / drawn, 1) : null, image: imageOf(images) }
}

// ---- The gestures ------------------------------------------------------------------

/** A third of the screen across, slightly up: the view turns around the land. */
function orbit() {
  const { width, height } = page.viewportSize()
  return bench.drag({ x: width * 0.72, y: height * 0.55 }, { x: width * 0.42, y: height * 0.5 }, steps)
}

/** Opens a plant's sheet and asks to move it: « Déplacer ». Null when the map has none to press on. */
async function pickUpPlant() {
  for (const { id, x, y } of (await bench.ask('dragIds')).slice(0, 5)) {
    await bench.press({ x, y })
    const move = page.getByRole('button', { name: words.move, exact: true }).first()
    if (!(await move.waitFor({ timeout: 8000 }).then(() => true, () => false))) continue
    await move.click()
    // The plants grow to the year shown while one is carried: let them.
    await bench.settle()
    return { id, x, y }
  }
  return null
}

/**
 * The plant follows the pointer. On a touch screen it goes where one taps, and
 * a second tap within thirty pixels plants it: the taps go from one side of the
 * way to the other, always further apart than that.
 */
async function plantDrag({ x, y }) {
  const { width, height } = page.viewportSize()
  const way = { x: width * 0.72 - x, y: height * 0.62 - y }
  const length = Math.hypot(way.x, way.y) || 1
  for (let i = 1; i <= steps; i++) {
    const aside = bench.touch && i % 2 ? 50 / length : 0
    const at = { x: x + (way.x * i) / steps - way.y * aside, y: y + (way.y * i) / steps + way.x * aside }
    await bench.step(() => (bench.touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.move(at.x, at.y)))
  }
}

/** The bench's maps stay as they are: Escape puts the plant back. */
async function putBack() {
  await page.keyboard.press('Escape')
}

/** The slider to year 5, then to year 15: the plants shrink back, then grow. */
async function yearChange() {
  const slider = page.getByRole('slider', { name: words.years })
  for (const year of [5, 15]) {
    await slider.fill(String(year))
    await bench.settle({ quiet: 700 })
  }
}

async function shoot(name) {
  if (!args.shots) return
  mkdirSync(args.shots, { recursive: true })
  await page.screenshot({ path: join(args.shots, `${map}-${device}-${name}.png`) })
}

// ---- In short ------------------------------------------------------------------------

function summary() {
  const { weight, load, rest: still, overview, close, orbit, plantDrag, yearChange } = report
  say(`\n${map} (map ${bench.id}) on ${device}, ${report.dpr} pixel(s) per point`)
  if (weight) say(`  weight          JavaScript ${weight.javascript?.sentKB} KB, terrain ${weight.terrain?.sentKB ?? 0} KB, ${weight.totalSentKB} KB in all (compressed)`)
  if (load?.scene) say(`  opening         no scene, ${load.scene.replace('none: ', '')}`)
  else if (load) say(`  opening         first image ${load.firstImageMs} ms, complete ${load.completeMs} ms, main thread ${load.mainThreadMs} ms (longest task ${load.longestTaskMs} ms)`)
  for (const [name, view] of Object.entries({ 'from afar': overview, 'close, year 15': close })) {
    if (!view?.image) continue
    const { image, scene } = view
    say(`  ${name.padEnd(15)} ${image.triangles.toLocaleString('en')} triangles, ${image.calls} draw calls, ${scene.geometries} geometries, ${scene.textures} textures, about ${scene.gpuMemoryMB.total} MB on the graphics card`)
  }
  if (still?.alone) say(`  5 s at rest     ${still.alone.images} images (${still.withCar ? `${still.withCar.images} with a car passing, ${still.withCar.wholeImages} of them whole` : 'no road to drive on'})`)
  for (const [name, cost] of Object.entries({ orbit, 'plant drag': plantDrag, 'year change': yearChange })) {
    if (cost?.images) say(`  ${name.padEnd(15)} ${cost.images} images, main thread ${cost.mainThreadMs} ms (${cost.mainThreadMsPerImage} ms per image, longest task ${cost.longestTaskMs} ms)`)
    else if (cost) say(`  ${name.padEnd(15)} ${cost.skipped ?? 'no image'}`)
  }
  for (const failure of failures) say(`  FAILED: ${failure}`)
  say(`\n${NOTE}`)
}
