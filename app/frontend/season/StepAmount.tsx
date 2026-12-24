import { useEffect, useState } from 'react'
import { ChipButton } from '@/components/ui/ChipButton'
import { Field, Input } from '@/components/ui/Field'
import { api } from '@/lib/api'
import { tf } from '@/lib/content'
import { t } from '@/lib/i18n'
import { amountInput, formatEuros, parseAmount } from '@/time_entries/format'
import type { StepKind } from '@/types/teamBoard'

type SuggestionKey = 'pre_design' | 'design' | 'plants' | 'implementation' | 'rest'
type Invoicing = {
  available: boolean
  amountCents?: number | null
  /** The invoice that settled this step: its amount no longer changes. */
  invoiceNumber?: string | null
  suggestions?: Record<StepKind, { key: SuggestionKey; cents: number }[]>
}

/**
 * « À facturer à la fin » of a season step. The amounts are read when the
 * step opens, never with the frieze: only the project's team gets them. A
 * new design step starts from the balance the budget has left.
 */
export function useStepAmount({ mapId, stepId, kind, open }: { mapId: string; stepId: number | null; kind: StepKind; open: boolean }) {
  const [invoicing, setInvoicing] = useState<Invoicing | null>(null)
  // null until someone types: the field then shows the amount set, or proposed.
  const [typed, setTyped] = useState<string | null>(null)

  useEffect(() => {
    setInvoicing(null)
    setTyped(null)
    if (!open || !mapId) return
    let current = true
    api<Invoicing>(`/maps/${mapId}/season_steps/invoicing${stepId ? `?step_id=${stepId}` : ''}`)
      .then((answer) => { if (current) setInvoicing(answer) })
      // The step can still be saved without its amount.
      .catch(() => {})
    return () => { current = false }
  }, [mapId, stepId, open])

  const proposed = stepId ? invoicing?.amountCents : kind === 'design' ? invoicing?.suggestions?.design[0]?.cents : null
  const text = typed ?? (proposed ? amountInput(proposed) : '')
  const editable = Boolean(invoicing?.available && !invoicing.invoiceNumber)
  const cents = text.trim() === '' ? null : parseAmount(text)
  return {
    invoicing, kind, text, setText: setTyped,
    invalid: editable && text.trim() !== '' && cents == null,
    /** What to save: nothing while the amount is unknown, settled or not ours to see. */
    params: editable ? { invoice_cents: cents } : {},
  }
}

export function StepAmount({ amount }: { amount: ReturnType<typeof useStepAmount> }) {
  const { invoicing, kind, text, setText, invalid } = amount
  if (!invoicing?.available) return null
  if (invoicing.invoiceNumber) {
    return <p className="rounded-xl bg-leaf-50 px-3 py-2 text-sm text-loam-800">{tf('team_board.season.invoiced', { number: invoicing.invoiceNumber, amount: formatEuros(invoicing.amountCents ?? 0) })}</p>
  }
  const suggestions = invoicing.suggestions?.[kind] ?? []
  return (
    <div>
      <Field label={t('team_board.season.to_invoice')} hint={tf('team_board.season.to_invoice_hint')} error={invalid ? t('team_board.season.to_invoice_error') : undefined}>
        <Input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="0" />
      </Field>
      {suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {suggestions.map(({ key, cents }) => (
            <ChipButton key={key} onClick={() => setText(amountInput(cents))}>{t(`team_board.season.amounts.${key}`)} · {formatEuros(cents, true)}</ChipButton>
          ))}
        </div>
      )}
    </div>
  )
}
