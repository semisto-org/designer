// The shared cases run on the website's copy, checked identical (test/frontend/collab/chat_format.test.ts).
import { formatBlocks } from '../format'

describe('the formatting of a message', () => {
  it('works on the phone\'s JavaScript too', () => {
    expect(formatBlocks('**Samedi** :\n- bêches')).toEqual([
      { kind: 'text', spans: [{ text: 'Samedi', marks: ['bold'] }, { text: ' :', marks: [] }] },
      { kind: 'bullets', items: [[{ text: 'bêches', marks: [] }]] },
    ])
  })
})
