import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { scratchDir } from '../src/core/scratch'
import { fixture, launch, press, pressEscape, untilFrame } from './helpers'

test('Ctrl+N opens an untitled tab at once, and Ctrl+S asks where it goes', async () => {
  const dir = fixture({ 'src/a.ts': 'const a = 1\n' })
  const t = await launch(dir)
  await press(t, (i) => i.pressKey('n', { ctrl: true }))
  await untilFrame(t, 'Untitled-')
  expect(t.captureCharFrame()).not.toContain('New file name')

  await press(t, (i) => i.typeText('hello scratch'))
  await press(t, (i) => i.pressKey('s', { ctrl: true }))
  await untilFrame(t, 'Save as')
  await press(t, (i) => i.typeText('notes.md'))
  await press(t, (i) => i.pressEnter())
  await untilFrame(t, 'Saved notes.md')

  expect(readFileSync(join(dir, 'notes.md'), 'utf-8')).toBe('hello scratch')
  expect(t.captureCharFrame()).not.toContain('Untitled-')
  expect(readdirSync(scratchDir())).toHaveLength(0)
})

test('a blur does not auto-save an untitled tab, and closing it asks first', async () => {
  const t = await launch(fixture({ 'a.ts': 'x\n' }))
  await press(t, (i) => i.pressKey('n', { ctrl: true }))
  await untilFrame(t, 'Untitled-')
  await press(t, (i) => i.typeText('draft'))
  await press(t, (i) => i.pressKey('\u001B[O'))
  const file = join(scratchDir(), 'Untitled-1')
  expect(readFileSync(file, 'utf-8')).toBe('')

  await press(t, (i) => i.pressKey('w', { ctrl: true }))
  await untilFrame(t, 'Unsaved')
  await press(t, (i) => i.pressEnter())
  expect(existsSync(file)).toBe(false)
  await pressEscape(t)
})
