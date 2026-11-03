import { expect, test } from 'bun:test'

import { FILE_MANAGER } from '../src/core/browser'
import {
  fixture,
  launch,
  openFile,
  pressEscape,
  settle,
  untilFrame,
  untilGone,
} from './helpers'

const RIGHT = 2

const find = (frame: string, text: string, from = 0) => {
  const rows = frame.split('\n')
  for (let y = from; y < rows.length; y += 1) {
    const x = rows[y]!.indexOf(text)
    if (x !== -1) {
      return { x, y }
    }
  }
  throw new Error(`${text} is not on screen`)
}

test('right-clicking a file in the tree opens its menu', async () => {
  const t = await launch(
    fixture({ 'a.ts': 'const a = 1\n', 'src/b.ts': 'const b = 2\n' })
  )
  const at = find(t.captureCharFrame(), 'a.ts', 1)
  await t.mockMouse.click(at.x, at.y, RIGHT)
  await untilFrame(t, 'Copy relative path')
  const frame = t.captureCharFrame()
  expect(frame).toContain('Open')
  expect(frame).toContain(`Reveal in ${FILE_MANAGER}`)
  expect(frame).toContain('Rename…')

  await pressEscape(t)
  await untilGone(t, 'Copy relative path')

  await t.mockMouse.click(at.x, at.y, RIGHT)
  await untilFrame(t, 'Copy relative path')
  const item = find(t.captureCharFrame(), 'Copy relative path')
  await t.mockMouse.click(item.x, item.y)
  await untilFrame(t, 'Copied a.ts')
  expect(t.captureCharFrame()).not.toContain('Copy relative path')
})

test('a click outside the menu closes it and does nothing else', async () => {
  const t = await launch(fixture({ 'a.ts': 'const a = 1\n' }))
  const at = find(t.captureCharFrame(), 'a.ts', 1)
  await t.mockMouse.click(at.x, at.y, RIGHT)
  await untilFrame(t, 'Copy path')
  await t.mockMouse.click(70, 15)
  await untilGone(t, 'Copy path')
  expect(t.captureCharFrame()).toContain('no open files')
})

test('the menu acts on the row that was right-clicked', async () => {
  const t = await launch(
    fixture({ 'a.ts': 'const a = 1\n', 'z.ts': 'const z = 1\n' })
  )
  const at = find(t.captureCharFrame(), 'z.ts', 1)
  await t.mockMouse.click(at.x, at.y, RIGHT)
  await untilFrame(t, 'Rename…')
  const item = find(t.captureCharFrame(), 'Rename…')
  await t.mockMouse.click(item.x, item.y)
  await untilFrame(t, 'Rename')
  expect(t.captureCharFrame()).toContain('z.ts')
})

test('right-clicking a tab offers to close it and to reveal its file', async () => {
  const t = await launch(
    fixture({ 'a.ts': 'const a = 1\n', 'b.ts': 'const b = 2\n' })
  )
  await openFile(t, 'a.ts')
  await openFile(t, 'b.ts')
  const tab = find(t.captureCharFrame(), 'a.ts')
  expect(tab.y).toBe(0)
  await t.mockMouse.click(tab.x, tab.y, RIGHT)
  await untilFrame(t, 'Close other tabs')
  const frame = t.captureCharFrame()
  expect(frame).toContain('Reveal open file in explorer')
  expect(frame).toContain('Copy path')

  const item = find(frame, 'Close tab')
  await t.mockMouse.click(item.x, item.y)
  await settle(t)
  expect(t.captureCharFrame().split('\n')[0]).not.toContain('a.ts')
  expect(t.captureCharFrame().split('\n')[0]).toContain('b.ts')
})
