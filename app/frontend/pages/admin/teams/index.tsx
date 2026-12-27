import { Head, router } from '@inertiajs/react'
import { Link2, Map as MapIcon, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { AdminNav } from '@/components/admin/AdminNav'
import { CopyField } from '@/components/CopyField'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/Card'
import { confirmAction } from '@/components/ui/confirm'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { formatDate } from '@/lib/money'

type Row = {
  id: number
  name: string
  createdAt: string
  membersCount: number
  mapsCount: number
  /** When Semisto granted « Territoire », or null. */
  territoryModule: string | null
  /** When Semisto opened « Collègue IA » for the team, or null. */
  agentsModule: string | null
  /** When the team was linked to its hub in My Semisto, or null. */
  hubLink: string | null
  territoriesActive: number
  territoriesArchived: number
}

/** « Équipes »: every team, and the « Territoire » module Semisto grants it (a team never turns it on itself). */
export default function AdminTeams({ teams }: { teams: Row[] }) {
  const [key, setKey] = useState<{ team: string; value: string } | null>(null)

  const linkHub = async (team: Row) => {
    if (team.hubLink && !await confirmAction({
      title: t('admin.teams.hub.renew_confirm.title', { name: team.name }),
      body: t('admin.teams.hub.renew_confirm.body'),
      confirmLabel: t('admin.teams.hub.renew'),
    })) return
    try {
      const made = await api<{ key: string }>(`/admin/teams/${team.id}/hub-link`, { method: 'POST' })
      setKey({ team: team.name, value: made.key })
      router.reload({ only: ['teams'] })
    } catch {
      toast(t('admin.teams.hub.failed'), { tone: 'error' })
    }
  }

  const unlinkHub = async (team: Row) => {
    const ok = await confirmAction({
      title: t('admin.teams.hub.unlink_confirm.title', { name: team.name }),
      body: t('admin.teams.hub.unlink_confirm.body'),
      confirmLabel: t('admin.teams.hub.unlink'),
    })
    if (ok) router.delete(`/admin/teams/${team.id}/hub-link`, { preserveScroll: true })
  }

  const set = async (team: Row, value: 'grant' | 'revoke') => {
    if (value === 'revoke') {
      const ok = await confirmAction({
        title: t('admin.teams.revoke_confirm.title', { name: team.name }),
        body: t('admin.teams.revoke_confirm.body'),
        confirmLabel: t('admin.teams.revoke'),
      })
      if (!ok) return
    }
    router.patch(`/admin/teams/${team.id}`, { territory_module: value }, { preserveScroll: true })
  }

  const setAgents = async (team: Row, value: 'grant' | 'revoke') => {
    if (value === 'revoke') {
      const ok = await confirmAction({
        title: t('admin.teams.agents.revoke_confirm.title', { name: team.name }),
        body: t('admin.teams.agents.revoke_confirm.body'),
        confirmLabel: t('admin.teams.agents.revoke'),
      })
      if (!ok) return
    }
    router.patch(`/admin/teams/${team.id}`, { agents_module: value }, { preserveScroll: true })
  }

  return (
    <div>
      <Head title={t('admin.teams.title')} />
      <AdminNav />
      <h1 className="text-2xl">{t('admin.teams.title')}</h1>
      <p className="mt-1 max-w-3xl text-loam-500">{t('admin.teams.intro')}</p>

      {teams.length === 0 ? (
        <div className="mt-8"><EmptyState title={t('admin.teams.empty')} /></div>
      ) : (
        <ul className="mt-8 grid gap-3">
          {teams.map((team) => (
            <li key={team.id} className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-loam-200 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-serif text-lg font-semibold text-prune-900">{team.name}</span>
                  {team.territoryModule && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-leaf-100 px-2.5 py-0.5 text-sm font-medium text-leaf-800">
                      <MapIcon className="h-3.5 w-3.5" aria-hidden />
                      {t('admin.teams.granted_on', { date: formatDate(team.territoryModule) })}
                    </span>
                  )}
                  {team.agentsModule && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-leaf-100 px-2.5 py-0.5 text-sm font-medium text-leaf-800">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden />
                      {t('admin.teams.agents.granted_on', { date: formatDate(team.agentsModule) })}
                    </span>
                  )}
                  {team.hubLink && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-leaf-100 px-2.5 py-0.5 text-sm font-medium text-leaf-800">
                      <Link2 className="h-3.5 w-3.5" aria-hidden />
                      {t('admin.teams.hub.linked_on', { date: formatDate(team.hubLink) })}
                    </span>
                  )}
                </p>
                <p className="mt-1 text-sm text-loam-500">
                  {[
                    t('admin.teams.members', { count: team.membersCount }),
                    t('admin.teams.maps', { count: team.mapsCount }),
                    team.territoriesActive + team.territoriesArchived > 0
                      ? t('admin.teams.territories', { count: team.territoriesActive, archived: team.territoriesArchived })
                      : null,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 sm:max-w-md sm:justify-end">
                {team.territoryModule
                  ? <Button size="sm" variant="secondary" onClick={() => set(team, 'revoke')}>{t('admin.teams.revoke')}</Button>
                  : <Button size="sm" onClick={() => set(team, 'grant')}>{t('admin.teams.grant')}</Button>}
                {team.agentsModule
                  ? <Button size="sm" variant="secondary" onClick={() => setAgents(team, 'revoke')}>{t('admin.teams.agents.revoke')}</Button>
                  : <Button size="sm" onClick={() => setAgents(team, 'grant')}>{t('admin.teams.agents.grant')}</Button>}
                <Button size="sm" variant={team.hubLink ? 'secondary' : 'primary'} onClick={() => void linkHub(team)}>{t(team.hubLink ? 'admin.teams.hub.renew' : 'admin.teams.hub.link')}</Button>
                {team.hubLink && <Button size="sm" variant="secondary" onClick={() => void unlinkHub(team)}>{t('admin.teams.hub.unlink')}</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={key !== null}
        onClose={() => setKey(null)}
        dismissOnBackdrop={false}
        title={t('admin.teams.hub.key.title', { name: key?.team ?? '' })}
        footer={<Button onClick={() => setKey(null)}>{t('admin.teams.hub.key.done')}</Button>}
      >
        <p className="text-loam-700">{t('admin.teams.hub.key.body')}</p>
        <CopyField mono value={key?.value ?? ''} className="mt-4" />
        <p className="mt-2 text-sm text-loam-600">{t('admin.teams.hub.key.once')}</p>
      </Dialog>
    </div>
  )
}
