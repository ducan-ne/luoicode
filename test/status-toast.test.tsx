import { expect, test } from 'bun:test'
import { join } from 'node:path'

import { fixture, launch, press, untilFrame } from './helpers'

test('with the status bar off, a message floats and the editor gets the row', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(
    dir,
    { statusBar: false },
    { height: 12 },
    { openFile: join(dir, 'a.ts') }
  )
  expect(t.captureCharFrame()).not.toContain('F1 commands')

  await press(t, (input) => input.pressKey('\\', { ctrl: true }))
  await untilFrame(t, 'needs luoicode to run inside Rex')
  const last = t.captureCharFrame().trimEnd().split('\n').at(-1)!
  expect(last).toContain('needs luoicode to run inside Rex')
})
