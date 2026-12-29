// What the page's main thread did while something happened, from Chromium's own
// trace: the time spent (waiting for the software renderer left out: a task's
// CPU time, not the clock's) and the longest task.
const CATEGORIES = ['disabled-by-default-devtools.timeline', 'toplevel']

export async function mainThread(browser, page, act) {
  await browser.startTracing(page, { categories: CATEGORIES, screenshots: false })
  const start = Date.now()
  try {
    await act()
  } finally {
    var trace = JSON.parse((await browser.stopTracing()).toString('utf8'))
  }
  return { ...readTrace(trace.traceEvents), elapsedMs: Date.now() - start }
}

/** The page's thread is the busiest of the renderers' main threads. */
export function readTrace(events) {
  const mains = new Set(events.filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain').map((e) => `${e.pid}:${e.tid}`))
  const threads = new Map()
  for (const event of events) {
    if (event.ph !== 'X' || event.name !== 'RunTask' && event.name !== 'ThreadControllerImpl::RunTask') continue
    const key = `${event.pid}:${event.tid}`
    if (!mains.has(key)) continue
    const thread = threads.get(key) ?? threads.set(key, { cpuMs: 0, longestMs: 0, longestClockMs: 0, longTasks: 0 }).get(key)
    // One task can be told twice, under each name: the timeline's own is enough.
    if (event.name !== 'RunTask') continue
    const cpu = (event.tdur ?? event.dur ?? 0) / 1000
    thread.cpuMs += cpu
    thread.longestMs = Math.max(thread.longestMs, cpu)
    thread.longestClockMs = Math.max(thread.longestClockMs, (event.dur ?? 0) / 1000)
    if (cpu > 50) thread.longTasks++
  }
  const busiest = [...threads.values()].sort((a, b) => b.cpuMs - a.cpuMs)[0] ?? { cpuMs: 0, longestMs: 0, longestClockMs: 0, longTasks: 0 }
  return Object.fromEntries(Object.entries(busiest).map(([key, value]) => [key, Math.round(value)]))
}
