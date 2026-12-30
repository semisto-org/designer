import { useEffect, useRef } from 'react'
import { toast } from '@/components/ui/toast'
import { t } from '@/lib/i18n'
import { NAME, isMerging } from './model'
import { tabsOf } from './Reader'
import type { Review } from './useReview'

/** The whole review at the keyboard: ↵ keeps, 1 to 3 take, the rest is in « Raccourcis ». */
export function useKeys(review: Review, open: { ask: () => void; photos: () => void; keys: () => void }) {
  const now = useRef({ review, open })
  now.current = { review, open }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const { review: r, open: show } = now.current
      const on = e.target instanceof HTMLElement ? e.target : document.body
      if (document.querySelector('dialog[open]')) return
      const typing = on.matches('input,textarea,select,[contenteditable]')
      if (e.key === 'Escape') {
        r.setDraft(null); r.setQueueOpen(false); r.setReaderOpen(false)
        if (typing) on.blur()
        return
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || r.draft) return
      if ((e.key === 'Enter' || e.key === ' ') && on.closest('button,a,[role="button"]')) return
      const does = (run: () => void) => { e.preventDefault(); run() }

      // The digit row of a French keyboard gives « & é " »: the key counts, not the character.
      const digit = Number(/^(Digit|Numpad)([1-9])$/.exec(e.code)?.[2] ?? 0)
      if (digit && !e.shiftKey) {
        const fromOne = r.line === NAME || (r.sheet && isMerging(r.sheet))
        return does(() => r.choose(fromOne ? digit - 1 : digit))
      }
      const bySheet = r.view === 'sheet' && !r.locked
      switch (e.key.length === 1 ? e.key.toLowerCase() : e.key) {
        case 'ArrowDown': case 'j': return does(() => r.move(1))
        case 'ArrowUp': case 'k': return does(() => r.move(-1))
        case 'n': return r.view === 'sheet' ? does(() => r.turn(1)) : undefined
        case 'b': return r.view === 'sheet' ? does(() => r.turn(-1)) : undefined
        case 'z': return does(r.undo)
        case 'e': return does(() => r.edit())
        case 'p': return r.sheet && r.view !== 'end' ? does(show.photos) : undefined
        case 'v': return r.sheets.length ? does(() => r.setView(r.view === 'field' ? 'sheet' : 'field')) : undefined
        case 'x': return bySheet ? does(r.reject) : undefined
        case 'a': return bySheet ? does(show.ask) : undefined
        case '?': return does(show.keys)
        case 's': return r.sheet ? does(() => { const tabs = tabsOf(r.sheet!); r.setTab(tabs[(tabs.indexOf(r.tab) + 1) % tabs.length]) }) : undefined
        case '/': return does(() => { if (r.view === 'field') r.setView('sheet'); r.setQueueOpen(true); window.setTimeout(() => document.getElementById('review-search')?.focus()) })
        case 'Enter': {
          if (r.view === 'field' && (!r.line || !r.steps.some((x) => x.id === r.sheet?.id))) return does(() => document.querySelector<HTMLElement>('[data-main]')?.click())
          if (r.view === 'end' || r.locked) return
          if (r.line === NAME && r.sheet?.doubtfulName && !r.sheet.decisions.naming) return does(() => toast(t('plant_review.done.choose_number')))
          if (!r.line || r.line === NAME || (r.sheet && isMerging(r.sheet))) return does(() => void r.publish())
          return does(() => r.choose(0))
        }
      }
    }
    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [])
}
