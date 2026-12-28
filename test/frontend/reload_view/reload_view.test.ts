import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keepViewForReload, parseCamera, readReloadView } from '../../../app/frontend/lib/reloadView.ts'

function setup() {
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) },
  }
  const page = new EventTarget()
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState })
  return { storage, page, document }
}

test('a page that goes away under the map keeps the last view, per map', () => {
  const env = setup()
  let zoom = 17
  keepViewForReload('map:1', () => ({ zoom }), env)
  assert.equal(readReloadView('map:1', env.storage), null)
  zoom = 20.5
  env.page.dispatchEvent(new Event('pagehide'))
  assert.deepEqual(readReloadView('map:1', env.storage), { zoom: 20.5 })
  assert.equal(readReloadView('map:2', env.storage), null)
})

test('a tab sent to the background is kept too: a tablet may drop it without a word', () => {
  const env = setup()
  keepViewForReload('map:1', () => ({ zoom: 18 }), env)
  env.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(readReloadView('map:1', env.storage), null)
  env.document.visibilityState = 'hidden'
  env.document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(readReloadView('map:1', env.storage), { zoom: 18 })
})

test('leaving the screen forgets the view: the map opens on the whole terrain next time', () => {
  const env = setup()
  const forget = keepViewForReload('map:1', () => ({ zoom: 18 }), env)
  env.page.dispatchEvent(new Event('pagehide'))
  forget()
  assert.equal(readReloadView('map:1', env.storage), null)
  env.page.dispatchEvent(new Event('pagehide'))
  assert.equal(readReloadView('map:1', env.storage), null)
})

test('a blocked storage or a broken value starts from the whole terrain', () => {
  const refused = () => { throw new Error('denied') }
  assert.equal(readReloadView('map:1', { getItem: refused }), null)
  assert.equal(readReloadView('map:1', { getItem: () => '{' }), null)
  const env = { ...setup(), storage: { setItem: refused, removeItem: refused } }
  const forget = keepViewForReload('map:1', () => ({ zoom: 18 }), env)
  env.page.dispatchEvent(new Event('pagehide'))
  forget()
})

test('only a whole camera is brought back', () => {
  const camera = { center: [4.87, 50.31], zoom: 19.2, bearing: -30, pitch: 45 }
  assert.deepEqual(parseCamera(camera), camera)
  assert.equal(parseCamera(undefined), null)
  assert.equal(parseCamera({ ...camera, zoom: null }), null)
  assert.equal(parseCamera({ ...camera, center: [4.87] }), null)
  assert.equal(parseCamera({ ...camera, center: [500, 50] }), null)
})
