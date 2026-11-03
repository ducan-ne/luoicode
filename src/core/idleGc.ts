const CHECK_MS = 5000
const QUIET_CHECKS = 2
// CPU time per wall time: a process under half a core is not mid-burst.
const QUIET_LOAD = 0.5

// The heap stays at its peak after a burst until the next allocation pressure; collect once it ends.
export function collectGarbageWhenIdle(activity: () => number): () => void {
  let seen = activity()
  let cpu = process.cpuUsage()
  let quiet = 0
  let collected = true
  const timer = setInterval(() => {
    const now = activity()
    const used = process.cpuUsage(cpu)
    cpu = process.cpuUsage()
    const load = (used.user + used.system) / 1000 / CHECK_MS
    if (now !== seen || load >= QUIET_LOAD) {
      seen = now
      quiet = 0
      collected = false
      return
    }
    quiet += 1
    if (!collected && quiet >= QUIET_CHECKS) {
      collected = true
      Bun.gc(true)
    }
  }, CHECK_MS)
  timer.unref()
  return () => clearInterval(timer)
}
