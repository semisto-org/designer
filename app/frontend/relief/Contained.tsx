import * as Sentry from '@sentry/react'
import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'

type Props = {
  children: ReactNode
  /** Which part of the page this is, for the report. */
  part: string
  /** It fell: the page lets go of what held it open. The part is then shown again, closed. */
  onFault?: () => void
  /** Where the card that takes its place stands, when the page cannot do without it. */
  card?: string
}
/** A part that falls more often than this stays away until the page is loaded again. */
const FALLS = 3

/**
 * What is laid over the land (the notebooks, the hand that draws) can fail
 * without taking the land with it. Without this, React takes the whole page
 * down with it: a white screen in the middle of one's own garden.
 */
export class Contained extends Component<Props, { fallen: boolean }> {
  state = { fallen: false }
  private falls = 0

  static getDerivedStateFromError() { return { fallen: true } }

  componentDidCatch(error: unknown) {
    Sentry.captureException(error, { tags: { relief_part: this.props.part } })
    this.props.onFault?.()
    if (!this.props.card && ++this.falls < FALLS) this.setState({ fallen: false })
  }

  render() {
    if (!this.state.fallen) return this.props.children
    if (!this.props.card) return null
    return (
      <div role="alert" className={`absolute z-30 max-w-[25.5rem] space-y-3 rounded-2xl bg-paper p-4 shadow-xl ring-1 ring-loam-200 ${this.props.card}`}>
        <p className="text-base leading-snug text-loam-900">{t('relief.page.part_stopped')}</p>
        <Button className="min-h-[44px]" onClick={() => window.location.reload()}>{t('relief.page.part_reload')}</Button>
      </div>
    )
  }
}
