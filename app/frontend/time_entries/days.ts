/**
 * « 2026-12-02 » → that day at noon (noon, so no time zone moves it to
 * the day before); null when no browser can read it, so a formatter shows
 * the raw text instead of throwing « Invalid time value » and blanking the
 * page (SEMISTO-DESIGNER-1X).
 */
export function parseDay(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const day = new Date(`${iso.slice(0, 10)}T12:00:00`)
  return Number.isNaN(day.getTime()) ? null : day
}
