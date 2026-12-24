/**
 * The design steps (Observer → Planter), « À faire maintenant » and « Passer
 * à l'action » guide people who design their own place. A map that a Pro or
 * Team plan covers (`map.hidesDesignSteps`) is a professional's project: its
 * editor shows none of them, whoever looks at it, and says which design
 * phase is in progress instead (Michael, 2026-12-24).
 */
export type StepPanel = { id: string; essential?: boolean; hiddenFromRail?: boolean }

const PHASES = 'design-phases'

/**
 * The panels as the rail and the phone's bar list them on this map: without
 * the steps, « Passer à l'action » leaves the lists (a link still opens it,
 * to follow a request already sent) and « Phases du projet » no longer waits
 * under « N autres outils ».
 */
export function railPanels<T extends StepPanel>(panels: T[], hidesDesignSteps: boolean | undefined): T[] {
  if (!hidesDesignSteps) return panels
  return panels.filter((p) => p.id !== 'actions').map((p) => (p.id === PHASES ? { ...p, essential: true } : p))
}

/** The panel a link or a guide really opens: the four steps give way to the project's phases. */
export function panelToOpen(id: string | null, hidesDesignSteps: boolean | undefined): string | null {
  return hidesDesignSteps && id === 'journey' ? PHASES : id
}
