// Takes the pictures of the element library (map/drawing/pictures/<kind>.webp):
// each element's own 3D model, on grass, as the 3D view draws it. Run it for a
// new kind, or once a model has changed:
//
//   bin/rails elements:gallery
//   RAILS_ENV=development bin/vite build
//   node script/element_pictures.mjs [kind…]
//
// Requires `bin/rails s` on PORT (default 3000) in development: the page hands
// over its 3D controller there (`window.__relief`, pages/maps/reliefs/show.tsx).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { parse } from 'yaml'

const [WIDTH, HEIGHT] = [288, 192]
const OUT = 'app/frontend/map/drawing/pictures'
const only = process.argv.slice(2)
const { map, lng, lat } = JSON.parse(readFileSync('tmp/element_pictures.json', 'utf8'))
const elements = Object.values(parse(readFileSync('config/map_elements.yml', 'utf8')).layers)
  .flatMap(({ elements }) => Object.entries(elements))
  .filter(([kind, spec]) => spec.pickable !== false && (!only.length || only.includes(kind)))

/** What grows is already on the map (lib/tasks/element_pictures.rake), one every 25 m. */
const GROWN = ['existing_tree', 'existing_hedge', 'hedge', 'windbreak', 'hedge_bank']
const SPOT = [0, -20]

// How each is best seen. `size`: a surface's sides or a line's length (metres);
// `reach`: metres seen around the middle; `up`: the height looked at; `props`:
// over the element's defaults; `as`: the geometry when it takes several.
const LINE = { size: [9], reach: 4.5, up: 0.3 }
const AREA = { size: [8, 6], reach: 5.2, up: 0.2 }
const POINT = { reach: 1.6, up: 0.5 }
const SHOTS = {
}

const metre = [1 / (111320 * Math.cos((lat * Math.PI) / 180)), 1 / 111320]
const at = (x, y) => [lng + (SPOT[0] + x) * metre[0], lat + (SPOT[1] + y) * metre[1]]

function shotOf(kind, spec) {
  const own = SHOTS[kind] ?? {}
  const type = own.as ?? [spec.geometry].flat()[0]
  const props = { ...spec.defaults, ...own.props }
  const size = Math.max(props.length_m ?? 0, props.width_m ?? 0, props.diameter_m ?? 0)
  const usual = type === 'LineString' ? LINE : type === 'Polygon' ? AREA : size ? { reach: Math.max(0.6, size * 0.62, (props.height_m ?? 0) * 0.62), up: (props.height_m ?? size * 0.35) * 0.45 } : POINT
  const shot = { ...usual, ...own }
  const [a, b] = shot.size ?? []
  const geometry = type === 'Point' ? { type, coordinates: at(0, 0) }
    : type === 'LineString' ? { type, coordinates: shot.line?.map(([x, y]) => at(x, y)) ?? [at(-a / 2, -a * 0.12), at(0, a * 0.03), at(a / 2, a * 0.12)] }
      : { type, coordinates: [outline(a, b, shot.round).map(([x, y]) => at(x, y))] }
  return { ...shot, feature: { type: 'Feature', geometry, properties: { ...props, id: 1, kind, layer: spec.layer, status: 'active', lockVersion: 0 } } }
}

/** A rectangle, or a soft round shape for what nature or a spade makes. */
function outline(a, b, round) {
  if (!round) return [[-a / 2, -b / 2], [a / 2, -b / 2], [a / 2, b / 2], [-a / 2, b / 2], [-a / 2, -b / 2]]
  const ring = Array.from({ length: 28 }, (_, i) => {
    const turn = (i / 28) * Math.PI * 2
    const wave = 1 + 0.07 * Math.sin(turn * 3 + 1)
    return [Math.cos(turn) * (a / 2) * wave, Math.sin(turn) * (b / 2) * wave]
  })
  return [...ring, ring[0]]
}

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: WIDTH * 2, height: HEIGHT * 2 } })
page.on('pageerror', (error) => console.error(error.message))
const email = process.env.DEV_EMAIL ?? 'dev@semisto.org'
await page.goto(`http://localhost:${process.env.PORT ?? 3000}/dev/login?email=${encodeURIComponent(email)}&return_to=/maps/${map}/relief`)
await page.waitForFunction(() => window.__relief?.scene && window.__relief.full && !document.querySelector('[aria-busy="true"]'), null, { timeout: 60000 })
await page.waitForTimeout(2500)
await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })

await page.evaluate(() => {
  const relief = window.__relief
  // Plain grass, a little uneven, instead of the colours of the altitudes.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const paint = canvas.getContext('2d')
  paint.fillStyle = '#8fa35c'
  paint.fillRect(0, 0, 1024, 1024)
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 9000; i++) {
    paint.fillStyle = `hsla(${74 + random() * 18}, ${30 + random() * 14}%, ${42 + random() * 16}%, 0.16)`
    paint.beginPath()
    paint.arc(random() * 1024, random() * 1024, 2 + random() * 9, 0, 7)
    paint.fill()
  }
  relief.textures.altitude = relief.scene.canvasTexture(canvas)
  relief.setExaggeration(1)
  relief.setContour(0)
  relief.setOverlay({ axes: false, hollows: false })
  relief.setPlantDots(false)
  relief.scene.controls.minDistance = 0.2
  relief.scene.controls.enableDamping = false
  relief.scene.camera.near = 0.05
  window.__grown = relief.options.features
})

for (const [kind, spec] of elements) {
  const grown = GROWN.indexOf(kind)
  const shot = grown < 0 ? shotOf(kind, spec) : { reach: 5.5, up: 1.3, ...SHOTS[kind] }
  const spot = grown < 0 ? SPOT : [-50 + grown * 25, 25.5]
  const png = await page.evaluate(async ({ shot, spot, grown }) => {
    const relief = window.__relief
    const { scene } = relief
    relief.setFeatures(grown < 0 ? [shot.feature] : window.__grown)
    relief.setPlantsOn(grown >= 0)
    await relief.setBase('altitude')
    // From the south-west and above, as the library is lit.
    const [turn, tilt] = [(shot.turn ?? -28) * (Math.PI / 180), (shot.tilt ?? 30) * (Math.PI / 180)]
    const away = shot.reach / Math.tan((scene.camera.fov * Math.PI) / 360) * 0.86
    const ground = (100 - scene.grid.zBase) * scene.exaggeration + shot.up
    const target = [spot[0], ground, -spot[1]]
    scene.setCameraView([target[0] + Math.sin(turn) * Math.cos(tilt) * away, ground + Math.sin(tilt) * away, target[2] + Math.cos(turn) * Math.cos(tilt) * away], target)
    scene.camera.near = 0.05
    scene.camera.updateProjectionMatrix()
    await new Promise((done) => setTimeout(done, grown < 0 ? 250 : 1500))
  }, { shot, spot, grown }).then(() => page.screenshot({ type: 'png' }))
  // Chromium itself turns it into WebP, halved for smooth edges.
  const webp = await page.evaluate(async ({ data, width, height }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = new OffscreenCanvas(width, height)
    const paint = canvas.getContext('2d')
    paint.imageSmoothingQuality = 'high'
    paint.drawImage(image, 0, 0, width, height)
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })).arrayBuffer())
    return btoa(String.fromCharCode(...bytes))
  }, { data: png.toString('base64'), width: WIDTH, height: HEIGHT })
  writeFileSync(`${OUT}/${kind}.webp`, Buffer.from(webp, 'base64'))
}
await browser.close()
console.log(`${elements.length} pictures in ${OUT}`)
