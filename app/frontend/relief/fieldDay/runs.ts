// Numbers that follow one another, said by their two ends. Pure, tested in
// test/frontend/relief.

/** [1, 2, 3, 7, 6] → [[1, 2, 3], [7, 6]]: in the order given, up or down. */
export function runsOf(numbers: readonly number[]): number[][] {
  const runs: number[][] = []
  for (const n of numbers) {
    const run = runs[runs.length - 1]
    const way = run && run.length > 1 ? run[1] - run[0] : null
    if (run && (way == null ? Math.abs(n - run[0]) === 1 : n - run[run.length - 1] === way)) run.push(n)
    else runs.push([n])
  }
  return runs
}

/** The ids of an address, « 1201-1224,1230 » (read back by stakesAsked): the code printed for forty-seven plants stays one a phone can read. */
export const idsText = (ids: readonly number[]): string => runsOf(ids).map((run) => (run.length > 1 && run[1] > run[0] ? `${run[0]}-${run[run.length - 1]}` : run.join())).join()
