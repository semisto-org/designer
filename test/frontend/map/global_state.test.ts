import { test } from 'node:test'
import assert from 'node:assert/strict'
import { syncGlobalState } from '../../../app/frontend/map/layers/globalState.ts'

// A map stand-in like MapLibre's: `getGlobalState()` reads `style`, which
// goes null when Safari takes the WebGL context back.
function fakeMap() {
  const listeners: Record<string, Array<() => void>> = {}
  const map = {
    style: { state: {} as Record<string, unknown> } as { state: Record<string, unknown> } | null,
    sets: 0,
    getGlobalState() { return map.style!.state },
    setGlobalStateProperty(key: string, value: unknown) { map.sets++; map.style!.state[key] = value },
    once(type: string, fn: () => void) { (listeners[type] ??= []).push(fn) },
    off(type: string, fn: () => void) { listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn) },
    fire(type: string) { const fns = listeners[type] ?? []; listeners[type] = []; fns.forEach((fn) => fn()) },
  }
  return map
}

test('sets the property at once, and only when it changes', () => {
  const map = fakeMap()
  syncGlobalState(map as never, 'designMode', 'project')
  syncGlobalState(map as never, 'designMode', 'project')
  assert.equal(map.style!.state.designMode, 'project')
  assert.equal(map.sets, 1)
})

test('without a style (lost WebGL context) waits for it instead of throwing', () => {
  const map = fakeMap()
  map.style = null
  assert.doesNotThrow(() => syncGlobalState(map as never, 'designMode', 'existing'))
  map.style = { state: {} }
  map.fire('idle')
  assert.equal(map.style.state.designMode, 'existing')
})

test('a cancelled change is not applied once the style comes back', () => {
  const map = fakeMap()
  map.style = null
  const cancel = syncGlobalState(map as never, 'designMode', 'existing')
  cancel()
  map.style = { state: {} }
  map.fire('idle')
  assert.equal(map.style.state.designMode, undefined)
})
