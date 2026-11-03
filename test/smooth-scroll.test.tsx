import { expect, test } from 'bun:test'
import { join } from 'node:path'

import { fixture, launch, settle, until, untilFrame } from './helpers'
import type { Harness } from './helpers'

const LINES = `${Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n')}\n`

const topLine = (t: Harness) => {
  const row = t.captureCharFrame().split('\n')[1] ?? ''
  return Number(/line (\d+)/u.exec(row)?.[1] ?? -1)
}

async function wheeled(smoothScrolling: boolean) {
  const dir = fixture({ 'a.txt': LINES })
  const t = await launch(
    dir,
    { smoothScrolling },
    { height: 24, width: 80 },
    { openFile: join(dir, 'a.txt') }
  )
  await untilFrame(t, 'line 0')
  for (let notch = 0; notch < 6; notch += 1) {
    t.mockMouse.scroll(50, 10, 'down')
  }
  await settle(t)
  return { early: topLine(t), t }
}

test('a smooth wheel glides to where a plain one jumps', async () => {
  const plain = await wheeled(false)
  const jumped = plain.early
  expect(jumped).toBeGreaterThan(3)

  const smooth = await wheeled(true)
  expect(smooth.early).toBeLessThan(jumped)
  await until(smooth.t, () => topLine(smooth.t) === jumped)
})
