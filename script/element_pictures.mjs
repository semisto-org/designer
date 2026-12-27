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
const FLAT = { spot: [0, -20], level: 100 }
const HILL = { spot: [-45, -22], level: 103.9 }

// How each is best seen. `size`: a surface's sides or a line's length (metres);
// `reach`: metres seen around the middle; `up`: the height looked at; `props`:
// over the element's defaults; `color`: the soil or stone of its mark on the
// ground, all over with `filled`; `relief`: heights drawn deeper; `as`: the geometry when it takes several.
const LINE = { size: [9], reach: 4.5, up: 0.3 }
const AREA = { size: [8, 6], reach: 5.2, up: 0.2 }
const POINT = { reach: 1.6, up: 0.5 }
const ROUND = { round: true }
const PIPE = { size: [7], reach: 3.2, up: 0 }
const SMALL = { reach: 0.6, up: 0.2 }
const PLATE = { reach: 0.95, up: 0.65 }
// Earthworks: the bare soil of a fresh dig, and the relief drawn deeper than it is, or nothing shows this small.
const SOIL = { color: '#6f4e33', relief: 2 }
const SLOPE = { ...SOIL, hill: true, size: [9], reach: 4.2, up: 0.1, tilt: 46 }
const SHOTS = {
  building: { size: [9, 7], reach: 7.6, up: 2.6 }, shed: { size: [4, 3], reach: 3.4, up: 1.1 }, shelter: { size: [5, 3.5], reach: 3.8, up: 1.1 },
  greenhouse: { size: [7, 4], reach: 4.6, up: 1 }, compost_toilet: { reach: 1.9, up: 1.2 }, fruit_store: { reach: 3.6, up: 1 },
  boundary_stone: SMALL, valve: SMALL, meter: { reach: 0.6, up: 0.1 }, tap: { reach: 0.8, up: 0.4 }, socket: { reach: 0.8, up: 0.4 }, pump: { reach: 0.8, up: 0.25 },
  beehive: { reach: 0.9, up: 0.5 }, infiltration_test: { reach: 0.9, up: 0.1 }, note_point: PLATE, season_sign: PLATE, scale_figure: { reach: 1.3, up: 0.9 },
  gate: { reach: 1.15, up: 0.6 }, well: { reach: 1.8, up: 1 }, spillway: { reach: 2 }, downspout: { reach: 1.7, up: 1.2 }, rock: { reach: 1.5, up: 0.3 }, stump: { reach: 0.9, up: 0.2 },
  water_tank: { props: { tank_type: 'above_ground', above_ground_m: 2 }, reach: 1.8, up: 1 }, gas_tank: { reach: 1.45, up: 0.65 }, storage_pit: { reach: 2.6 },
  den: { reach: 2, up: 1 }, treehouse: { reach: 3.6, up: 2.3, tilt: 16 }, nest_box: { reach: 0.8, up: 3.05, tilt: 8 }, perch: { reach: 2.6, up: 2.2, tilt: 10 },
  insect_hotel: { reach: 1.35, up: 0.8, turn: -60 }, oven: { reach: 1.9, up: 0.9 }, hay_rack: { reach: 1.6, up: 0.8 }, animal_shelter: { reach: 3.2, up: 1 }, wood_store: { reach: 2.1, up: 0.8 }, poultry_house: { reach: 1.7, up: 0.7 },
  electric_line: { props: { buried: false, height_m: 6 }, size: [16], reach: 5.6, up: 3, tilt: 14 },
  water_pipe: PIPE, gas_line: PIPE, ethernet_line: PIPE, overflow_pipe: PIPE, irrigation_line: { size: [6], reach: 2.6, up: 0 }, gutter: { reach: 3.2, up: 1 },
  pond: ROUND, dry_pond: { ...ROUND, relief: 2 }, wetland: ROUND, rain_garden: ROUND, wet_area: ROUND, mound: { ...SOIL, ...ROUND, color: 'transparent', size: [6, 4.5], reach: 3.9 }, land_cover: ROUND,
  raised_bed: { ...SOIL, filled: true, relief: 1.5, size: [4, 1.6], reach: 2.3 }, nursery_bed: { size: [4, 2], reach: 2.4 }, sandpit: { size: [3, 3], reach: 2.3 }, hammock: { size: [4], reach: 2.2, up: 0.8, line: [[-1.9, -0.4], [1.9, 0.4]] },
  steps: { hill: true, line: [[0, -3], [0, 3]], reach: 3, up: 0 }, footbridge: { size: [6], reach: 3.3, up: 0.6 }, pontoon: { size: [6], reach: 3.3 },
  swale: SLOPE, keyline: SLOPE, diversion: SLOPE, ditch: SLOPE, graded_profile: SLOPE, slope_break: SLOPE, fascine: SLOPE, check_dam: { ...SOIL, color: '#8d8a80', size: [5], reach: 2.8 }, beaver_dam_analogue: { ...SOIL, size: [5], reach: 2.8 },
  half_moon: { ...SOIL, hill: true, reach: 2.6, up: 0 }, graded_terrace: { ...SOIL, filled: true, hill: true, size: [8, 4], reach: 4.8 },
  terrace: { ...SOIL, filled: true, color: '#a39a8c', size: [5, 4], reach: 3.6 }, paddock: { props: { fence_type: 'wood' }, size: [10, 8], reach: 6, up: 0.3 },
  windbreak: { reach: 7.5, up: 3 }, existing_tree: { reach: 4, up: 2.6 }, hedge: { reach: 4.6 }, existing_hedge: { reach: 4.6 },
}

const metre = [1 / (111320 * Math.cos((lat * Math.PI) / 180)), 1 / 111320]
let place = FLAT.spot
const at = (x, y) => [lng + (place[0] + x) * metre[0], lat + (place[1] + y) * metre[1]]

function shotOf(kind, spec) {
  const own = SHOTS[kind] ?? {}
  place = own.hill ? HILL.spot : FLAT.spot
  const type = own.as ?? [spec.geometry].flat()[0]
  const props = { ...spec.defaults, ...own.props }
  const size = Math.max(props.length_m ?? 0, props.width_m ?? 0, props.diameter_m ?? 0)
  const usual = type === 'LineString' ? LINE : type === 'Polygon' ? AREA : size ? { reach: Math.max(0.6, size * 0.62, (props.height_m ?? 0) * 0.62), up: (props.height_m ?? size * 0.35) * 0.45 } : POINT
  const shot = { ...usual, ...own }
  const [a, b] = shot.size ?? []
  const geometry = type === 'Point' ? { type, coordinates: at(0, 0) }
    : type === 'LineString' ? { type, coordinates: shot.line?.map(([x, y]) => at(x, y)) ?? [...(own.hill ? [at(-a / 2, 0), at(a / 2, 0)] : [at(-a / 2, -a * 0.12), at(0, a * 0.03), at(a / 2, a * 0.12)])] }
      : { type, coordinates: [outline(a, b, shot.round).map(([x, y]) => at(x, y))] }
  // The 3D view marks a surface by its edge alone: bands of the same colour fill it.
  const bands = shot.filled ? Array.from({ length: Math.round(b / 0.5) - 1 }, (_, i) => -b / 2 + (i + 1) * 0.5) : []
  const filling = bands.map((y, i) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [at(-a / 2 + 0.4, y), at(a / 2 - 0.4, y)] }, properties: { id: 2 + i, kind: 'mark', status: 'active', lockVersion: 0, style: { color: shot.color } } }))
  return { ...shot, filling, feature: { type: 'Feature', geometry, properties: { ...props, id: 1, kind, status: 'active', lockVersion: 0, style: { color: shot.color ?? 'transparent' } } } }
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
  relief.setPlantMonth(6.5)
  relief.scene.controls.minDistance = 0.2
  relief.scene.controls.enableDamping = false
  relief.scene.camera.near = 0.05
  window.__grown = relief.options.features.map((feature) => ({ ...feature, properties: { ...feature.properties, style: { color: 'transparent' } } }))
})

for (const [kind, spec] of elements) {
  const grown = GROWN.indexOf(kind)
  const shot = grown < 0 ? shotOf(kind, spec) : { reach: 5.5, up: 1.3, ...SHOTS[kind] }
  const spot = grown >= 0 ? [-50 + grown * 25, 25.5] : shot.hill ? HILL.spot : FLAT.spot
  const level = shot.hill ? HILL.level : FLAT.level
  const png = await page.evaluate(async ({ shot, spot, level, grown }) => {
    const relief = window.__relief
    const { scene } = relief
    relief.setFeatures(grown < 0 ? [shot.feature, ...shot.filling] : window.__grown)
    relief.setPlantsOn(grown >= 0)
    relief.setExaggeration(shot.relief ?? 1)
    await relief.setBase('altitude')
    // Roofs take the colour of the ground's drape: here, a roof's.
    const roof = scene.buildings?.material[0]
    if (roof) Object.assign(roof, { map: null, needsUpdate: true }).color.set('#8a5240')
    // From the south-west and above, as the library is lit.
    const [turn, tilt] = [(shot.turn ?? -28) * (Math.PI / 180), (shot.tilt ?? 30) * (Math.PI / 180)]
    const away = shot.reach / Math.tan((scene.camera.fov * Math.PI) / 360) * 0.86
    const ground = (level - scene.grid.zBase) * scene.exaggeration + shot.up
    const target = [spot[0], ground, -spot[1]]
    scene.setCameraView([target[0] + Math.sin(turn) * Math.cos(tilt) * away, ground + Math.sin(tilt) * away, target[2] + Math.cos(turn) * Math.cos(tilt) * away], target)
    scene.camera.near = 0.05
    scene.camera.updateProjectionMatrix()
    await new Promise((done) => setTimeout(done, grown < 0 ? 250 : 1500))
  }, { shot, spot, level, grown }).then(() => page.screenshot({ type: 'png' }))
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
