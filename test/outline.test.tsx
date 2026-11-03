import { expect, test } from 'bun:test'
import { join } from 'node:path'

import { outlineAt, outlineRows } from '../src/lsp/symbols'
import { fixture, launch, servedBy, until, untilFrame } from './helpers'

const FAKE = join(import.meta.dir, 'fixtures', 'fake-lsp.ts')

const range = (from: number, to: number) => ({
  end: { character: 1, line: to },
  start: { character: 0, line: from },
})

test('the rows are every symbol in file order, nested ones one level deeper', () => {
  const rows = outlineRows([
    { kind: 12, name: 'late', range: range(9, 10) },
    {
      children: [{ kind: 6, name: 'ring', range: range(1, 2) }],
      kind: 5,
      name: 'Bell',
      range: range(0, 3),
    },
  ])
  expect(rows.map((row) => [row.name, row.depth, row.kind])).toEqual([
    ['Bell', 0, 'class'],
    ['ring', 1, 'method'],
    ['late', 0, 'function'],
  ])
  expect(outlineAt(rows, 2)).toBe(1)
  expect(outlineAt(rows, 0)).toBe(0)
  expect(outlineAt(rows, 5)).toBe(-1)
  expect(outlineAt(rows, 9)).toBe(2)
  expect(outlineRows(null)).toEqual([])
})

test('the outline floats over the editor and a click jumps to the symbol', async () => {
  const body = Array.from({ length: 12 }, (_, i) => `  // ${i}`).join('\n')
  const dir = fixture({
    'a.ts': `class Bell {\n  ring() {}\n${body}\n}\n`,
  })
  const t = await launch(
    dir,
    { ...servedBy(process.execPath, FAKE), outline: true },
    { height: 24, width: 110 },
    { openFile: join(dir, 'a.ts'), openLine: 10 }
  )
  await untilFrame(t, 'Outline', 15_000)
  const rows = t.captureCharFrame().split('\n')
  const y = rows.findIndex((row) => row.includes('m ring'))
  expect(y).toBeGreaterThan(0)
  await t.mockMouse.click(rows[y]!.indexOf('ring'), y)
  await until(t, () => t.captureCharFrame().includes('Ln 2, Col 3'))
}, 40_000)

test('outline off draws nothing', async () => {
  const dir = fixture({ 'a.ts': 'class Bell {\n  ring() {}\n}\n' })
  const t = await launch(
    dir,
    servedBy(process.execPath, FAKE),
    { height: 24, width: 110 },
    { openFile: join(dir, 'a.ts') }
  )
  await untilFrame(t, 'class Bell')
  expect(t.captureCharFrame()).not.toContain('Outline')
})
