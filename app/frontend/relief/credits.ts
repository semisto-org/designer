/** The sources shown in a corner of the view, each named once (« A · B » and « B · C » give « A · B · C »). */
export function credits(...lines: Array<string | null | undefined>): string {
  return [...new Set(lines.flatMap((line) => line?.split(' · ') ?? []))].join(' · ')
}
