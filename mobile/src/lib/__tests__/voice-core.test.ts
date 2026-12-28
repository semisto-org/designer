import { loudness, outline } from '../voice-core'

describe('loudness', () => {
  it('goes from silence to a loud voice', () => {
    expect(loudness(-160)).toBe(0)
    expect(loudness(-50)).toBe(0)
    expect(loudness(-20)).toBe(66)
    expect(loudness(0)).toBe(100)
    expect(loudness(undefined)).toBe(0)
  })
})

describe('outline', () => {
  it('keeps the loudest of each stretch', () => {
    expect(outline([1, 9, 2, 3, 0, 5], 3)).toEqual([9, 3, 5])
  })

  it('never invents bars, nor loses the end', () => {
    expect(outline([4, 7], 48)).toEqual([4, 7])
    expect(outline([], 48)).toEqual([])
    expect(outline(Array.from({ length: 100 }, (_, i) => i), 48).at(-1)).toBe(99)
  })
})
