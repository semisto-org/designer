// What the page says and does when someone else changes the element whose
// sheet is open: who, which field, and what it now says. A field one is
// writing in is never replaced: their change waits until the person chooses.

import { getPresence } from '@/collab/presence/presence'
import { formatDate } from '@/components/plants/format'
import { formatNumber, t } from '@/lib/i18n'
import { elementFor } from '@/map/drawing/catalog'
import type { FeaturePatch } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'
import type { FeatureBroadcast } from '@/types/drawing'
import { OpenElement, putBack, valueAt } from './clashModel.ts'

/** `writing`: they changed the field one is in. `over`: one's save replaced what they had just put. */
export type Question = { is: 'writing' | 'over'; id: number; key: string; who: string; theirs: MapFeature; mine: string; at: number }

type Page = {
  /** First names of the people on the map, by id: someone may write from another page. */
  people: Readonly<Record<number, string>>
  now: (id: number) => MapFeature | undefined
  save: (id: number, patch: FeaturePatch) => Promise<unknown>
  /** Lays on the land what was waiting. */
  show: () => void
  tell: (message: string) => void
}

/** A field in hand: where it is, what it is called on the sheet, what it said when one came to it. */
type Field = { el: HTMLInputElement | HTMLTextAreaElement; label: string; first: string }

const WORDS_MAX = 40
/** One's own value is on its way: theirs is not shown in its place meanwhile (ms). */
const KEPT_MS = 4_000
const written = (type: string) => !['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit'].includes(type)

/** What the sheet calls a field; null when it has no name of its own there. */
function labelOf(key: string, feature: MapFeature): string | null {
  if (key === 'name') return t('editor.inspector.name')
  if (key === 'notes') return t('editor.inspector.notes')
  return elementFor(feature.properties.kind)?.fields.some((field) => field.key === key) ? t(`drawing.fields.${key}`) : null
}

/** A value as the sheet writes it; null when there is none. */
function wordsOf(key: string, value: unknown, feature: MapFeature): string | null {
  if (value == null || value === '') return null
  const field = elementFor(feature.properties.kind)?.fields.find((one) => one.key === key)
  if (field?.type === 'boolean') return t(value === true ? 'drawing.element.yes' : 'drawing.element.none')
  if (field?.type === 'select') return t(`drawing.options.${key}.${value}`)
  if (field?.type === 'date') return formatDate(String(value))
  if (field?.type === 'number' || field?.type === 'integer') {
    const number = Number(String(value).replace(',', '.'))
    return Number.isFinite(number) ? `${formatNumber(number)}${field.unit ? ` ${field.unit}` : ''}` : String(value)
  }
  const words = String(value).trim()
  return t('relief_clash.quoted', { words: words.length > WORDS_MAX ? `${words.slice(0, WORDS_MAX).trimEnd()}…` : words })
}

const firstName = (name: string) => name.split(' ')[0]

export class ClashDesk {
  private listeners = new Set<() => void>()
  private element = new OpenElement<MapFeature>()
  private names = new Map<number, string>()
  private field: Field | null = null
  private question: Question | null = null
  /** One kept one's own over that copy: it is not laid before one's save is back. */
  private kept: { id: number; lock: number; until: number } | null = null
  private page: Page

  constructor(page: Page) { this.page = page }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  get = () => this.question

  /** Where the question belongs: level with the field one is in. */
  get level(): number | null { return this.field?.el.isConnected ? this.field.el.getBoundingClientRect().top : null }

  /** One comes to a field of the sheet, or leaves it. */
  enters(el: EventTarget | null) {
    if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && written(el.type)))) return
    this.field = { el, label: el.labels?.[0]?.firstElementChild?.textContent?.trim() ?? '', first: el.value }
  }

  leaves() {
    // The field saves what it holds as one leaves it; what waited is shown just after.
    window.setTimeout(() => {
      if (this.writing) return
      this.field = null
      if (this.question?.is === 'writing') this.ask(null)
      this.page.show()
    }, 0)
  }

  private get writing(): Field | null {
    const field = this.field
    return field && document.activeElement === field.el && field.el.value !== field.first ? field : null
  }

  /** Whether one is writing in that field. A field the sheet has under another name could be any we cannot name. */
  private inHand(key: string, feature: MapFeature): boolean {
    const field = this.writing
    if (!field) return false
    const label = labelOf(key, feature)
    return label ? label === field.label : !this.known(field.label, feature)
  }

  private known(label: string, feature: MapFeature) {
    return ['name', 'notes', ...(elementFor(feature.properties.kind)?.fields.map((one) => one.key) ?? [])].some((key) => labelOf(key, feature) === label)
  }

  /** A copy that came while one writes in a field it changes: it waits. */
  waits(feature: MapFeature): boolean {
    const kept = this.kept
    if (kept?.id === feature.properties.id && feature.properties.lockVersion <= kept.lock && Date.now() < kept.until) return true
    const here = this.page.now(feature.properties.id)
    if (!here || !this.writing || this.element.id !== feature.properties.id) return false
    return this.element.differs(here, feature).some((key) => this.inHand(key, feature))
  }

  /** The page's copy of the element whose sheet is, or was, open. */
  holds(feature: MapFeature) {
    if (this.kept?.id === feature.properties.id && feature.properties.lockVersion > this.kept.lock) this.kept = null
    if (this.question && this.question.id !== feature.properties.id) this.ask(null)
    const over = this.element.holds(feature, Date.now())
    if (over) this.askOver(over.theirs, over.who, over.key, feature)
  }

  /** Someone else's change to it, as it comes. Always said here. */
  heard(message: FeatureBroadcast, current: MapFeature): boolean {
    const who = this.nameOf(message.actorId)
    if (message.action === 'remove') {
      this.ask(null)
      this.page.tell(t('relief_clash.removed', { who }))
      return true
    }
    const theirs = message.feature
    const now = Date.now()
    const keys = this.element.hears(theirs, who, current, (key) => this.inHand(key, theirs), now)
    const over = (current.properties.lockVersion ?? 0) > (theirs.properties.lockVersion ?? 0) ? this.element.over(current, now) : null
    if (over) {
      this.askOver(over.theirs, over.who, over.key, current)
      return true
    }
    const key = keys.find((one) => this.inHand(one, theirs))
    if (key) this.ask({ is: 'writing', id: message.id, key, who, theirs, mine: wordsOf(key, this.writing?.el.value, theirs) ?? '', at: now })
    else this.page.tell(this.saying(who, keys, theirs))
    return true
  }

  /** Theirs: the field gives back what it said, and their value comes into it. */
  take = () => {
    const [question, field] = [this.question, this.field]
    if (!question) return
    this.ask(null)
    if (question.is === 'over') {
      const now = this.page.now(question.id)
      if (now) void this.page.save(question.id, putBack(now, question.theirs, question.key) as FeaturePatch).catch((error: Error) => this.page.tell(error.message))
      return
    }
    this.element.settled(question.key)
    if (!field?.el.isConnected) return this.page.show()
    const proto = field.el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field.el, field.first)
    field.el.dispatchEvent(new Event('input', { bubbles: true }))
    window.setTimeout(() => field.el.blur(), 0)
  }

  /** One's own: saved as one leaves the field, over theirs, knowingly. */
  keep = () => {
    const question = this.question
    if (!question) return
    this.element.settled(question.key)
    this.ask(null)
    if (question.is !== 'writing') return
    this.kept = { id: question.id, lock: question.theirs.properties.lockVersion, until: Date.now() + KEPT_MS }
    window.setTimeout(() => { this.kept = null; this.page.show() }, KEPT_MS)
    this.field?.el.blur()
  }

  /** « Dominique vient de changer « Capacité » : 9 000 L. » */
  words({ who, key, theirs }: Pick<Question, 'who' | 'key' | 'theirs'>): string { return this.saying(who, [key], theirs) }

  value({ key, theirs }: Pick<Question, 'key' | 'theirs'>): string | null {
    return key === 'geometry' || !labelOf(key, theirs) ? null : wordsOf(key, valueAt(theirs, key), theirs)
  }

  private saying(who: string, keys: string[], theirs: MapFeature): string {
    const named = keys.flatMap((key) => {
      const field = labelOf(key, theirs)
      return field ? [t('relief_clash.field', { field, value: wordsOf(key, valueAt(theirs, key), theirs) ?? t('relief_clash.nothing') })] : []
    })
    if (named.length) return t('relief_clash.changed', { who, fields: named.slice(0, 3).join(t('relief_clash.and')) })
    return t(keys.includes('geometry') ? 'relief_clash.moved' : 'relief_clash.sheet', { who })
  }

  private askOver(theirs: MapFeature, who: string, key: string, mine: MapFeature) {
    this.ask({ is: 'over', id: theirs.properties.id, key, who, theirs, mine: wordsOf(key, key === 'geometry' ? null : valueAt(mine, key), mine) ?? '', at: Date.now() })
  }

  private nameOf(id: number | null): string {
    for (const peer of getPresence().peers) this.names.set(peer.user.id, firstName(peer.user.name))
    return (id != null && (this.names.get(id) ?? this.page.people[id])) || t('drawing.live.someone')
  }

  private ask(question: Question | null) {
    if (question === this.question) return
    this.question = question
    this.listeners.forEach((listener) => listener())
  }
}
