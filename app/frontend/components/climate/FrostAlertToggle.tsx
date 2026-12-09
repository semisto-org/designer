import { BellRing, Snowflake } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'

type State = { alert: { daysAhead: number } | null; days: number[]; phones: number }

/**
 * « Me prévenir du gel » (K01, Eric, December 2026: the donkeys need hay when
 * it freezes): each person asks for their own alert on this map, a few days
 * ahead, on their phone or by e-mail (Climate::FrostAlerts).
 */
export function FrostAlertToggle({ mapId }: { mapId: number }) {
  const [state, setState] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  const [days, setDays] = useState(4)
  const base = `/maps/${mapId}/frost_alert`

  useEffect(() => {
    let live = true
    api<State>(base).then((s) => { if (live) { setState(s); if (s.alert) setDays(s.alert.daysAhead) } }).catch(() => {})
    return () => { live = false }
  }, [base])

  async function save(daysAhead: number | null) {
    setBusy(true)
    try {
      const next = await api<State>(base, daysAhead == null ? { method: 'DELETE' } : { method: 'PATCH', body: { days_ahead: daysAhead } })
      setState(next)
      toast(t(daysAhead == null ? 'climate.frost_alert.stopped' : 'climate.frost_alert.saved'), { tone: 'success' })
    } catch {
      toast(t('notifications.preferences.error'), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  if (!state) return null
  return (
    <section className="space-y-2 rounded-xl bg-loam-50 p-3" aria-labelledby="frost-alert-title">
      <h3 id="frost-alert-title" className="flex items-center gap-2 text-sm font-semibold text-loam-900">
        <Snowflake className="h-4 w-4 text-prune-500" aria-hidden />
        {state.alert ? t('climate.frost_alert.subscribed', { count: state.alert.daysAhead }) : t('climate.frost_alert.subscribe')}
      </h3>
      <p className="text-sm text-loam-600">{t('climate.frost_alert.hint')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-loam-700">
          <span className="sr-only">{t('climate.frost_alert.days_label')}</span>
          <Select
            value={days}
            disabled={busy}
            onChange={(e) => { const value = Number(e.target.value); setDays(value); if (state.alert) void save(value) }}
            className="w-auto py-1.5"
          >
            {state.days.map((d) => <option key={d} value={d}>{t('climate.frost_alert.days', { count: d })}</option>)}
          </Select>
        </label>
        {state.alert ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void save(null)}>{t('climate.frost_alert.stop')}</Button>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => void save(days)}>
            <BellRing className="h-4 w-4" aria-hidden />{t('climate.frost_alert.subscribe')}
          </Button>
        )}
      </div>
    </section>
  )
}
