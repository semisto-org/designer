/** A half-day of work on the land (MapIntervention#as_json). */
export type Intervention = {
  id: number
  title: string
  notes: string | null
  startedAt: string
  endedAt: string | null
  autoClosed: boolean
  startedBy: string | null
  people: { id: number; name: string }[]
  documentId: number | null
  gestures: { planted: number; added: number; changed: number; tasksDone: number; observations: number; photos: number }
}

export type InterventionsIndex = {
  interventions: Intervention[]
  current: Intervention | null
  participants: { id: number; name: string }[]
}

/** Every gesture counted once, for « 5 gestes ». */
export function gestureCount(intervention: Pick<Intervention, 'gestures'>): number {
  const g = intervention.gestures
  return g.planted + g.added + g.changed + g.tasksDone + g.observations + g.photos
}

/** Minutes between two moments, never negative. */
export function minutesBetween(from: string, to: string | Date): number {
  const end = typeof to === 'string' ? Date.parse(to) : to.getTime()
  return Math.max(0, Math.round((end - Date.parse(from)) / 60000))
}

/** « 42 min », « 1 h 05 ». */
export function durationLabel(minutes: number, labels: { minutes: (n: number) => string; hours: (h: number, m: string) => string }): string {
  if (minutes < 60) return labels.minutes(Math.max(1, minutes))
  return labels.hours(Math.floor(minutes / 60), String(minutes % 60).padStart(2, '0'))
}
