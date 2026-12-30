import { api } from '@/lib/api'
import { t } from '@/lib/i18n'

export type NewTask = { title: string; notes?: string; due_on?: string; feature_ids?: number[] }

/** Something to go and look at outside, at the foot of the project's last list. A map begins without any: its first task makes one. */
export async function addTask(mapId: number, task: NewTask) {
  const { lists } = await api<{ lists: Array<{ id: number }> }>(`/maps/${mapId}/tasks.json`)
  const last = lists[lists.length - 1]
    ?? (await api<{ list: { id: number } }>(`/maps/${mapId}/task_lists`, { method: 'POST', body: { task_list: { name: t('relief_start.visit.list') } } })).list
  await api(`/maps/${mapId}/tasks`, { method: 'POST', body: { task: { task_list_id: last.id, ...task } } })
}
