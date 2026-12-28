import { router } from '@inertiajs/react'
import { Plus, Star, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Pill } from '@/components/ui/Pill'
import { TabButton } from '@/components/ui/TabButton'
import { confirmAction } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { OfferFormulaSummary } from '@/types/offers'
import { euros } from './shared'

const MAX_FORMULAS = 3

type Props = {
  mapId: number
  /** The formula this page prices. */
  current: string
  formulas: OfferFormulaSummary[]
  /** The total of the formula on screen, live while the team types. */
  currentTotal: number
  readOnly: boolean
  /** Saves what is pending before leaving the formula. */
  beforeLeave: () => Promise<void>
  onFormulas: (formulas: OfferFormulaSummary[]) => void
}

type Answer = { formula: string; formulas: OfferFormulaSummary[] }

/**
 * Two or three formulas for the client to choose from (« Design »,
 * « Design plus », « Co-design »…), each with its whole pricing; the letter
 * and the document's texts are shared. One tab per formula, the one on
 * screen named, recommended or taken out here. With a single formula, an
 * invitation to offer several.
 */
export function FormulasCard({ mapId, current, formulas, currentTotal, readOnly, beforeLeave, onFormulas }: Props) {
  const base = `/maps/${mapId}/offer`
  const active = formulas.find((formula) => formula.key === current)
  const [name, setName] = useState(active?.name ?? '')
  const [busy, setBusy] = useState(false)
  useEffect(() => setName(active?.name ?? ''), [active?.name])

  const open = async (key: string) => {
    await beforeLeave()
    router.visit(key === 'main' ? base : `${base}?formula=${encodeURIComponent(key)}`, { preserveScroll: true })
  }

  async function call(url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: Record<string, unknown>): Promise<Answer | null> {
    setBusy(true)
    try {
      const answer = await api<Answer>(url, { method, body })
      onFormulas(answer.formulas)
      return answer
    } catch (error) {
      toast((error as Error).message, { tone: 'error' })
      return null
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    await beforeLeave()
    const answer = await call(`${base}/formulas`, 'POST', { from: current })
    if (answer) await open(answer.formula)
  }

  async function rename() {
    const next = name.trim()
    if (!active || !next || next === active.name) return
    await call(`${base}/formulas/${active.key}`, 'PATCH', { name: next })
  }

  async function remove() {
    if (!active) return
    const ok = await confirmAction({
      title: t('offers.formulas.remove_confirm', { name: active.name ?? '' }),
      confirmLabel: t('offers.formulas.remove_confirm_label'),
      tone: 'danger',
    })
    if (!ok) return
    await beforeLeave()
    const answer = await call(`${base}/formulas/${active.key}`, 'DELETE')
    if (answer) router.visit(base, { preserveScroll: true })
  }

  if (formulas.length < 2) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="min-w-0 max-w-2xl space-y-1">
          <h3 className="font-serif text-xl font-semibold text-prune-800">{t('offers.formulas.title')}</h3>
          <p className="text-sm text-loam-600">{t('offers.formulas.intro_single')}</p>
        </div>
        {!readOnly && (
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void add()}>
            <Plus className="h-4 w-4" aria-hidden />{t('offers.formulas.offer_several')}
          </Button>
        )}
      </Card>
    )
  }

  return (
    <Card className="space-y-4 print:hidden">
      <div className="space-y-1">
        <h3 className="font-serif text-xl font-semibold text-prune-800">{t('offers.formulas.title')}</h3>
        <p className="max-w-3xl text-sm text-loam-600">{t('offers.formulas.intro')}</p>
      </div>
      <div role="tablist" className="flex flex-wrap items-end gap-1 border-b border-loam-200">
        {formulas.map((formula) => {
          const selected = formula.key === current
          return (
            <TabButton key={formula.key} role="tab" aria-selected={selected} active={selected} onClick={() => { if (!selected) void open(formula.key) }}>
              {formula.recommended && <Star className="h-4 w-4 fill-humus-400 text-humus-500" aria-label={t('offers.formulas.recommended')} />}
              <span>{formula.name}</span>
              <span className="tabular-nums text-loam-500">{euros(selected ? currentTotal : formula.totalTvac)}</span>
            </TabButton>
          )
        })}
        {!readOnly && formulas.length < MAX_FORMULAS && (
          <TabButton onClick={() => void add()} disabled={busy} title={t('offers.formulas.add_hint')}>
            <Plus className="h-4 w-4" aria-hidden />{t('offers.formulas.add')}
          </TabButton>
        )}
      </div>
      {active && !readOnly && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('offers.formulas.name')} className="w-64">
            <Input
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => void rename()}
              onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur() }}
            />
          </Field>
          <Button
            variant={active.recommended ? 'secondary' : 'ghost'}
            size="sm"
            disabled={busy}
            onClick={() => void call(`${base}/formulas/${active.key}`, 'PATCH', { recommended: !active.recommended })}
          >
            <Star className="h-4 w-4" aria-hidden />{active.recommended ? t('offers.formulas.unrecommend') : t('offers.formulas.recommend')}
          </Button>
          <Button variant="danger-ghost" size="sm" disabled={busy} onClick={() => void remove()}>
            <Trash2 className="h-4 w-4" aria-hidden />{t('offers.formulas.remove')}
          </Button>
        </div>
      )}
      {active?.recommended && readOnly && <Pill tone="humus">{t('offers.formulas.recommended')}</Pill>}
    </Card>
  )
}
