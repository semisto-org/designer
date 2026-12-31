// Hours as they are written in the person's language: « 6 h 15 » and
// « 14 h 05 » in French, « 6 u 15 » and « 14.05 u » in Dutch, as in the rest of
// the app (time_entries.nl.yml, site_visits.nl.yml). Pure, tested in
// test/frontend/relief.

const two = (n: number) => String(n).padStart(2, '0')
const unit = (language: string) => (language.startsWith('nl') ? 'u' : 'h')

/** A length of time: hours, and minutes when there are any (or `whole` asks for them). */
export function hoursIn(language: string, minutes: number, whole = false): string {
  const [h, m] = [Math.floor(minutes / 60), Math.round(minutes % 60)]
  return m || whole ? `${h} ${unit(language)} ${two(m)}` : `${h} ${unit(language)}`
}

/** An hour of the day, from the minutes since midnight. */
export function clockIn(language: string, minutes: number): string {
  const [h, m] = [Math.floor(minutes / 60), Math.round(minutes % 60)]
  return language.startsWith('nl') ? `${h}.${two(m)} u` : `${h} h ${two(m)}`
}

/** `amount` hours, already written as a number. */
export const hoursOf = (language: string, amount: string) => `${amount} ${unit(language)}`
