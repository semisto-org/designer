import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useEditor } from '@/map/editor/EditorContext'
import { useGuide } from '@/map/editor/guide'
import { seasonToObserve } from '@/map/editor/guideTarget'
import type { Board, TaskData } from '@/tasks/types'
import type { FirstHourMissions, Season } from '@/types/journey'
import { studioStore, useStudio } from './store'

export type Outings = { missions: FirstHourMissions | null; season: Season | null; tasks: TaskData[]; count: number; tick: (task: TaskData) => Promise<void> }

let known: { mapId: number; stamp: number; loading: Promise<TaskData[]> } | null = null

/** The tasks still open that speak of a spot of the map; read once for everyone who shows them. */
function openTasks(mapId: number, stamp: number): Promise<TaskData[]> {
  if (known?.mapId !== mapId || known.stamp !== stamp) {
    const loading = api<Board>(`/maps/${mapId}/tasks.json`).then((board) => board.tasks.filter((task) => !task.completedAt && (task.features?.length ?? 0) > 0)).catch(() => [])
    known = { mapId, stamp, loading }
  }
  return known.loading
}

/** What waits outside: the first hour's missions or the season never seen yet, and the places one noted to go and see. */
export function useOutings(): Outings {
  const { map, notify } = useEditor()
  const { data } = useGuide()
  const stamp = useStudio((s) => s.outings)
  const [tasks, setTasks] = useState<TaskData[]>([])
  useEffect(() => {
    let live = true
    void openTasks(map.id, stamp).then((list) => live && setTasks(list))
    return () => { live = false }
  }, [map.id, stamp])
  const missions = data?.firstHour && !data.firstHour.done ? data.firstHour : null
  const season = data && !missions ? seasonToObserve(data) : null
  const count = tasks.length + (missions ? missions.missions.filter((m) => !m.done).length : season ? 1 : 0)
  const tick = async (task: TaskData) => {
    try {
      await api(`/maps/${map.id}/tasks/${task.id}`, { method: 'PATCH', body: { task: { completed: true } } })
      studioStore.set({ outings: studioStore.get().outings + 1 })
    } catch (error) {
      notify((error as Error).message, 'error')
    }
  }
  return { missions, season, tasks, count, tick }
}
