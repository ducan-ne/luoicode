import { expect, test } from 'bun:test'
import { join } from 'node:path'

import { fixture, launch, runCommand, untilFrame } from './helpers'

const CIRCLE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="6" fill="red"/></svg>\n'

test('an SVG opens drawn, scaled up from its own size, and the toggle shows its source', async () => {
  const dir = fixture({ 'dot.svg': CIRCLE })
  const t = await launch(dir, {}, {}, { openFile: join(dir, 'dot.svg') })
  await untilFrame(t, '512×512')
  expect(t.captureCharFrame()).toContain('SVG')
  expect(t.captureCharFrame()).not.toContain('<circle')

  await runCommand(t, 'Markdown: rendered')
  await untilFrame(t, '<circle')
})

test('a broken SVG says so instead of drawing nothing', async () => {
  const dir = fixture({ 'bad.svg': '<svg><g></svg>\n' })
  const t = await launch(dir, {}, {}, { openFile: join(dir, 'bad.svg') })
  await untilFrame(t, 'Cannot draw this SVG')
})
