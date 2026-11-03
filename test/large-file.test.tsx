import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { fixture, launch, press, settle, untilFrame } from './helpers'

// Past OpenTUI's 1 MiB read-back, so the buffer cannot be the file's source of truth.
const HUGE = `${'const value = "abcdefghijklmnopqrstuvwxyz0123456789"\n'.repeat(25_000)}last line\n`
const LONG = `const a = 1\nconst b = "${'x'.repeat(20_000)}"\n`

test('a file past the read-back limit opens read-only and is never dirty', async () => {
  const dir = fixture({ 'huge.js': HUGE })
  const t = await launch(dir, {}, {}, { openFile: join(dir, 'huge.js') })
  await untilFrame(t, 'read-only')
  expect(t.captureCharFrame()).toContain('const value')
  expect(t.captureCharFrame()).not.toContain('unsaved')

  await press(t, (i) => i.typeText('zz'))
  await untilFrame(t, 'Read-only: this file is too large')
  await press(t, (i) => i.pressKey('s', { ctrl: true }))
  await settle(t, 100)

  expect(t.captureCharFrame()).not.toContain('zz')
  expect(t.captureCharFrame()).not.toContain('unsaved')
  expect(readFileSync(join(dir, 'huge.js'), 'utf-8')).toBe(HUGE)
}, 30_000)

test('a file with a very long line opens plain but stays editable', async () => {
  const dir = fixture({ 'long.ts': LONG })
  const t = await launch(dir, {}, {}, { openFile: join(dir, 'long.ts') })
  await untilFrame(t, 'Large file:')

  await press(t, (i) => i.typeText('// '))
  await untilFrame(t, '// const a')
}, 30_000)
