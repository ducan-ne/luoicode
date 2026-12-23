import { expect, test } from 'bun:test'

import { fixture, launch, openFile, press, until } from './helpers'

const FILES = { 'a.ts': 'const a = 1\n', 'b.ts': '', 'c.ts': '' }

const rowOf = (frame: string, text: string) =>
  frame.split('\n').findIndex((row) => row.includes(text))

test('compact packs the tree and the editor against the strips', async () => {
  const t = await launch(fixture(FILES))
  await openFile(t, 'a.ts')
  await until(t, () => t.captureCharFrame().includes('const a'))
  const frame = t.captureCharFrame()
  expect(rowOf(frame, 'c.ts') - rowOf(frame, 'b.ts')).toBe(1)
  expect(rowOf(frame, 'const a')).toBe(1)
})

test('comfortable spaces the rows out and pads the panels', async () => {
  const t = await launch(fixture(FILES), { density: 'comfortable' })
  await openFile(t, 'a.ts')
  await until(t, () => t.captureCharFrame().includes('const a'))
  const frame = t.captureCharFrame()
  expect(rowOf(frame, 'c.ts') - rowOf(frame, 'b.ts')).toBe(2)
  expect(rowOf(frame, 'const a')).toBe(2)
  expect(rowOf(frame, 'LUOICODE-')).toBe(2)
})

test('the tree still moves one row per key when its rows are tall', async () => {
  const many = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [
      `f${String(i).padStart(2, '0')}.ts`,
      '',
    ])
  )
  const t = await launch(fixture(many), { density: 'comfortable' })
  await press(t, (i) => {
    for (let n = 0; n < 30; n += 1) {
      i.pressArrow('down')
    }
  })
  await until(t, () => t.captureCharFrame().includes('f29.ts'))
  expect(t.captureCharFrame()).not.toContain('f05.ts')
})
