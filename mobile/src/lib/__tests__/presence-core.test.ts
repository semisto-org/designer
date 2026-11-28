import { FORGET_MS, forgetSilent, initials, peopleOf, receive, viewOf, type PresenceState } from '../presence-core'

const chris = { id: 2, name: 'Chris Dupont', avatarUrl: null }
const lucie = { id: 3, name: 'Lucie', avatarUrl: null }
const empty: PresenceState = { peers: [], watchers: [] }

describe('presence on the phone', () => {
  it('keeps who said they are here, and forgets who left or went silent', () => {
    let { state, isNew } = receive(empty, { type: 'here', client: 'tab-1', user: chris, page: 'tasks', selectedId: 4 }, 'me', 1000)
    expect(isNew).toBe(true)
    expect(state.peers).toMatchObject([{ client: 'tab-1', page: 'tasks', selectedId: 4, device: null }])
    ;({ state, isNew } = receive(state, { type: 'here', client: 'tab-1', user: chris, page: 'map' }, 'me', 2000))
    expect(isNew).toBe(false)
    expect(state.peers).toHaveLength(1)
    state = receive(state, { type: 'here', client: 'phone-2', user: lucie, device: 'phone' }, 'me', 2000).state
    expect(state.peers.find((p) => p.client === 'phone-2')?.device).toBe('phone')
    state = receive(state, { type: 'leave', client: 'phone-2', user: lucie }, 'me', 3000).state
    expect(state.peers.map((p) => p.client)).toEqual(['tab-1'])
    expect(forgetSilent(state, 2000 + FORGET_MS + 1).peers).toEqual([])
  })

  it('ignores its own messages', () => {
    expect(receive(empty, { type: 'here', client: 'me', user: chris }, 'me', 1).state).toBe(empty)
  })

  it('knows who follows its view, and only for itself', () => {
    let { state } = receive(empty, { type: 'watch', client: 'tab-1', user: chris, target: 'me', view: true, cursor: false }, 'me', 1)
    expect(state.watchers).toEqual(['tab-1'])
    expect(receive(state, { type: 'watch', client: 'tab-3', user: lucie, target: 'other', view: true }, 'me', 1).state.watchers).toEqual(['tab-1'])
    ;({ state } = receive(state, { type: 'watch', client: 'tab-1', user: chris, target: 'me', view: false }, 'me', 1))
    expect(state.watchers).toEqual([])
  })

  it('hands over « Regarde ici » with its spot', () => {
    const { look } = receive(empty, { type: 'look', client: 'tab-1', user: chris, page: 'map', point: [4.9, 50.3] }, 'me', 1)
    expect(look).toEqual({ user: chris, page: 'map', point: [4.9, 50.3] })
  })

  it('shows one face per person, not oneself, the ones on the map first', () => {
    const peers = [
      { client: 'a', user: chris, page: 'tasks', selectedId: null, device: null, seenAt: 1 },
      { client: 'b', user: chris, page: 'map', selectedId: null, device: null, seenAt: 2 },
      { client: 'c', user: lucie, page: 'palette', selectedId: null, device: null, seenAt: 3 },
      { client: 'd', user: { id: 9, name: 'Moi' }, page: 'map', selectedId: null, device: null, seenAt: 3 },
    ] as const
    expect(peopleOf([...peers], 9).map((p) => p.client)).toEqual(['b', 'c'])
  })

  it('writes initials and rounds the view', () => {
    expect(initials('Chris Dupont')).toBe('CD')
    expect(initials('lucie')).toBe('L')
    expect(viewOf([4.123456789, 50.987654321], 17.456, 12.34, 0)).toEqual({ center: [4.123457, 50.987654], zoom: 17.46, bearing: 12.3, pitch: 0 })
  })
})
