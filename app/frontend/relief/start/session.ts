// Where one stands in the first hour on a land: the page of the notebook, the
// tool in hand, what is under way. It outlives the 3D view, which is replaced
// when the finer relief comes, and a reload. Pure, tested in
// test/frontend/relief.

import type { Spot } from '../stroke/drain.ts'
import type { Doing, Hint } from './StartHand.ts'

/** The pages of the notebook, in their order. */
export const PAGES = ['outline', 'marks', 'december', 'storm', 'visit'] as const
export type Page = (typeof PAGES)[number]
export type Tool = 'parcels' | 'around' | 'house' | 'walls' | 'tree' | 'hedge' | null
/** `start`: the first hour. `correct`: the outline alone, on a land that has its relief. */
export type Mode = 'start' | 'correct'

export type SessionState = {
  mode: Mode | null
  page: Page
  tool: Tool
  /** The notebook is put aside, to see the whole land. */
  folded: boolean
  doing: Doing
  hint: Hint | null
  /** A spot that waits for an answer (the cadastre, the buildings). */
  asking: Spot | null
  /** What the land answered to the last thing pointed at. */
  answer: string | null
  /** Where the relief saw no tree: one may still plant one's own there. */
  noTree: Spot | null
}

const NOTHING: Doing = { shape: null, open: 0, corner: null }
type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export class StartSession {
  private readonly listeners = new Set<() => void>()
  private readonly box: Box | null
  private readonly key: string
  private state: SessionState

  constructor({ mapId, box, begins, tool }: { mapId: number; box: Box | null; /** The land has no fine relief yet. */ begins: boolean; /** With what one draws the outline here. */ tool: Tool }) {
    this.box = box
    this.key = `relief.start.${mapId}`
    const page = this.read()
    // A land that has its relief since long is not a first hour, unless one left in the middle of it.
    const mode = begins || page ? 'start' : null
    this.state = {
      mode, page: page ?? 'outline', tool: null, folded: false, doing: NOTHING, hint: null, asking: null, answer: null, noTree: null,
    }
    if (mode) this.state.tool = this.toolOf(this.state.page, tool)
    this.outlineTool = tool
  }
  private outlineTool: Tool

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  get = () => this.state

  set(patch: Partial<SessionState>) {
    const keys = Object.keys(patch) as Array<keyof SessionState>
    if (keys.every((key) => this.state[key] === patch[key])) return
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  /** The outline is the hand's to change. */
  get outlining(): boolean { return this.state.mode != null && (this.state.mode === 'correct' || this.state.page === 'outline') }

  take(tool: Tool) {
    if (tool === 'parcels' || tool === 'around') this.outlineTool = tool
    this.set({ tool, hint: null, answer: null, noTree: null })
  }

  open(page: Page) {
    this.write(page)
    this.set({ page, tool: this.toolOf(page, this.outlineTool), folded: false, hint: null, answer: null, noTree: null, asking: null })
  }

  correct() { this.set({ mode: 'correct', tool: this.outlineTool, folded: false, hint: null, answer: null, noTree: null }) }

  /** The notebook goes; a first hour that is over does not come back. */
  close() {
    this.write(null)
    this.set({ mode: null, tool: null, hint: null, answer: null, noTree: null, asking: null, folded: false })
  }

  doing = (doing: Doing) => {
    const was = this.state.doing
    if (was.shape === doing.shape && was.open === doing.open && was.corner === doing.corner) return
    this.set({ doing })
  }

  private toolOf(page: Page, outline: Tool): Tool { return page === 'outline' ? outline : page === 'marks' ? 'house' : null }

  private read(): Page | null {
    try {
      const page = this.box?.getItem(this.key) as Page | null
      return page && PAGES.includes(page) ? page : null
    } catch { return null }
  }

  private write(page: Page | null) {
    try {
      if (page) this.box?.setItem(this.key, page)
      else this.box?.removeItem(this.key)
    } catch { /* private mode: a reload begins again */ }
  }
}
