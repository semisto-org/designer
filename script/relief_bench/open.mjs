// Opens the 3D view of one of the bench's maps (bin/rails relief:bench) as
// their designer would on a MacBook or an iPad Pro, and the gestures of a
// hand on it. Used by script/relief_bench.mjs, and by any script that wants
// the same place and the same machine:
//
//   const bench = await openBench({ map: 'garden', device: 'ipad' })
//   await bench.settle()
//   await bench.page.screenshot({ path: 'tmp/garden.png' })
//   await bench.close()
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { parse } from 'yaml'

const ROOT = join(import.meta.dirname, '../..')
const PORT = process.env.PORT ?? 3000
export const BASE = `http://localhost:${PORT}`

/**
 * The machines of the first users. The screens are Retina ones: two pixels per
 * point. `cores` and `memory` are what their browsers answer (Safari says 4 or
 * 8 cores, 8 from an eight-core iPad Pro on, and never its memory): the view
 * starts lighter on a machine that seems small, as a small server would.
 */
export const DEVICES = {
  mac: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, cores: 8, memory: 8 },
  ipad: { viewport: { width: 1376, height: 1032 }, screen: { width: 1376, height: 1032 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, cores: 8, memory: undefined },
}

const french = (file) => parse(readFileSync(join(ROOT, 'config/locales', file), 'utf8')).fr.relief
const { growth } = french('relief.fr.yml').page
/** The French words on the screen, read where the page reads them. */
export const words = { move: french('relief_elements.fr.yml').elements.move, years: growth.slider, summer: growth.season.summer }

export async function openBench({ map, device = 'mac', dpr, keepUp = true, base = BASE, onPage }) {
  const folder = join(ROOT, 'tmp/relief_bench')
  const read = (name) => JSON.parse(readFileSync(join(folder, name), 'utf8'))
  const ids = read('ids.json')
  const id = ids[map] ?? Number(map)
  if (!id) throw new Error(`Unknown map: ${map} (bare, valley, garden or an id)`)
  const { cores, memory, ...options } = DEVICES[device]
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      // Nothing leaves for anywhere else than the local server.
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'],
  })
  const context = await browser.newContext({ ...options, ...(dpr && { deviceScaleFactor: dpr }), locale: 'fr-BE', timezoneId: 'Europe/Brussels' })
  await context.addInitScript(({ cores, memory }) => {
    Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => cores })
    Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => memory })
  }, { cores, memory })
  // The neighbourhood OpenStreetMap would have given: this machine may be offline.
  // Answered in the page, since a Playwright route would switch the browser's cache off.
  await context.addInitScript((answers) => {
    const { fetch } = window
    window.fetch = (input, options) => {
      const path = new URL(input.url ?? input, location.href).pathname
      const known = Object.keys(answers).find((end) => path.endsWith(end))
      return known ? Promise.resolve(Response.json(answers[known])) : fetch(input, options)
    }
  }, { '/relief/buildings': read('buildings.json'), '/relief/roads': read('roads.json') })
  await context.addInitScript({ path: join(import.meta.dirname, 'gl_meter.js') })
  // Signed in without opening a page: the browser's cache stays empty, as on a first visit.
  await context.request.get(`${base}/dev/login?email=${encodeURIComponent(ids.accounts.owner)}&return_to=/up`)
  const page = await context.newPage()
  await onPage?.(page)

  const ask = (name, ...args) => page.evaluate(([name, args]) => window.__relief?.bench?.[name](...args), [name, args])
  const bench = {
    browser, context, page, id, device, touch: !!options.hasTouch, ask,

    /**
     * Opens the view; full quality is held from the first image unless `keepUp`
     * is false. False when the map has no relief to show yet (`bare`).
     */
    async open() {
      // In French, whatever language the bench's account was last left in: `words` are.
      await page.goto(`${base}/maps/${id}/relief?lang=fr`, { waitUntil: 'commit' })
      const scene = await page.waitForFunction((keepUp) => {
        const view = window.__relief?.bench
        if (keepUp ? view?.keepUp() : view?.counts()) return 'scene'
        const loaded = performance.getEntriesByType('navigation')[0]?.loadEventEnd
        return !window.__relief && loaded && performance.now() - loaded > 4000 ? 'none' : false
      }, keepUp, { polling: 20, timeout: 60_000 })
      return (await scene.jsonValue()) === 'scene'
    },

    /** Waits until the scene has nothing left to draw but its cars: every plant grown, no new whole image for a while. */
    async settle({ quiet = 1500, timeout = 110_000 } = {}) {
      const until = Date.now() + timeout
      let known = -1
      let since = Date.now()
      while (Date.now() < until) {
        const [counts, state] = [await ask('counts'), await ask('state')]
        if (!counts || counts.whole !== known || !state.plantsSettled) {
          known = counts?.whole ?? -1
          since = Date.now()
        } else if (Date.now() - since > quiet) return counts
        await page.waitForTimeout(150)
      }
      throw new Error('The view never came to rest')
    },

    /** One step of a gesture, then the image it asks for: as many images as steps, whatever the machine. */
    async step(act, patience = 1500) {
      const image = ask('nextImage', patience).catch(() => false)
      await act()
      return image
    },

    /** A drag in `steps` moves, with the mouse or one finger. */
    async drag(from, to, steps) {
      const at = (i) => ({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
      if (bench.touch) {
        const cdp = await context.newCDPSession(page)
        const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
        await send('touchStart', [from])
        for (let i = 1; i <= steps; i++) await bench.step(() => send('touchMove', [at(i)]))
        await send('touchEnd', [])
        await cdp.detach()
      } else {
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        for (let i = 1; i <= steps; i++) await bench.step(() => page.mouse.move(at(i).x, at(i).y))
        await page.mouse.up()
      }
    },

    async press({ x, y }) {
      if (bench.touch) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
    },

    close: () => browser.close(),
  }
  return bench
}
