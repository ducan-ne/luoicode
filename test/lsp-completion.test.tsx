import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import {
  fixture,
  launch,
  press,
  pressEscape,
  runCommand,
  servedBy,
  settle,
  spansOf,
  until,
  untilFrame,
  untilGone,
} from './helpers'

const FAKE = join(import.meta.dir, 'fixtures', 'fake-lsp.ts')

const LSP_WAIT = 15_000

const READY_FILE = { 'a.ts': 'oops\n' }

const lspConfig = servedBy(process.execPath, FAKE)

async function readyEditor(files = READY_FILE) {
  const dir = fixture(files)
  const t = await launch(dir, lspConfig, {}, { openFile: join(dir, 'a.ts') })
  await untilFrame(t, '● 1', LSP_WAIT)
  return t
}

test('typing opens the menu, Enter inserts the best match', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, 'demoAlpha', LSP_WAIT)
  expect(t.captureCharFrame()).toContain('demoBeta')
  expect(t.captureCharFrame()).toContain('ƒ')
  expect(t.captureCharFrame()).toContain('() => void')

  await press(t, (input) => input.pressEnter())
  await untilFrame(t, 'demoAlpha()oops', LSP_WAIT)
  await untilGone(t, 'demoBeta')
}, 30_000)

test('Ctrl+N walks the menu instead of opening a new file', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, '1/4', LSP_WAIT)
  await press(t, (input) => input.pressKey('n', { ctrl: true }))
  expect(t.captureCharFrame()).toContain('2/4')
  await press(t, (input) => input.pressKey('p', { ctrl: true }))
  expect(t.captureCharFrame()).toContain('1/4')
}, 30_000)

test('the menu draws the origin, the kind and the resolved documentation', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, 'demoAlpha', LSP_WAIT)
  expect(t.captureCharFrame()).toContain('(alpha)')
  expect(t.captureCharFrame()).toContain('demo/alpha')
  expect(t.captureCharFrame()).toContain('function · Tab accepts')
  expect(t.captureCharFrame()).toContain('1/4')
  expect(t.captureCharFrame()).toContain('() => void')
  await untilFrame(t, 'Alpha greets the caller.', LSP_WAIT)

  // The panel's filler once painted a zero-height row over the box's own bottom border.
  expect(t.captureCharFrame()).toContain('╰──')

  await press(t, (input) => input.pressArrow('down'))
  await untilGone(t, 'Alpha greets the caller.', LSP_WAIT)
  expect(t.captureCharFrame()).toContain('variable')
}, 30_000)

test('the panel paints the signature as code and names where the symbol comes from', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, '() => void', LSP_WAIT)

  const colorOf = (text: string) =>
    spansOf(t, '() => void').find((span) => span.text.includes(text))?.fg
  await until(t, () => colorOf('void') !== colorOf('()'), LSP_WAIT)

  const rows = t
    .captureCharFrame()
    .split('\n')
    .filter((row) => row.includes('demo/alpha'))
  expect(rows.length).toBe(2)
}, 30_000)

test('typing more filters the list; Escape dismisses it', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, 'demoBeta', LSP_WAIT)

  await press(t, (input) => input.typeText('B'))
  await untilGone(t, 'demoAlpha', LSP_WAIT)
  expect(t.captureCharFrame()).toContain('demoBeta')

  await pressEscape(t)
  await untilGone(t, 'demoBeta', LSP_WAIT)
  expect(t.captureCharFrame()).toContain('demoBoops')
}, 30_000)

test('an accepted auto-import lands its additionalTextEdit', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demoImp'))
  await untilFrame(t, 'demoImported', LSP_WAIT)

  await press(t, (input) => input.pressEnter())
  await untilFrame(t, 'import { demoImported } from "demo"', LSP_WAIT)
  expect(t.captureCharFrame()).toContain('demoImportedoops')
}, 30_000)

test('an auto-import withheld until completionItem/resolve still lands', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demoLazy'))
  await untilFrame(t, 'resolve-import', LSP_WAIT)

  await press(t, (input) => input.pressEnter())
  await untilFrame(t, 'import { demoLazy } from "demo"', LSP_WAIT)
  expect(t.captureCharFrame()).toContain('demoLazyoops')
}, 30_000)

test('Ctrl+Space asks without a prefix and ↓ walks the list', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.pressKey(' ', { ctrl: true }))
  await untilFrame(t, 'demoAlpha', LSP_WAIT)

  await press(t, (input) => input.pressArrow('down'))
  await press(t, (input) => input.pressArrow('down'))
  await press(t, (input) => input.pressEnter())
  await untilFrame(t, 'import { demoImported } from "demo"', LSP_WAIT)
}, 30_000)

test('a dot typed over the open menu asks again at the member position', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, 'demoAlpha', LSP_WAIT)

  await press(t, (input) => input.typeText('.'))
  await untilFrame(t, 'memTable', LSP_WAIT)
  await untilGone(t, 'demoAlpha')
  expect(t.captureCharFrame()).toContain('memOther')
}, 30_000)

test('a trigger retyped after a backspace is asked at the member position', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, 'demoAlpha', LSP_WAIT)

  for (let round = 0; round < 3; round += 1) {
    await press(t, (input) => input.typeText('.'))
    await untilFrame(t, 'memTable', LSP_WAIT)
    await press(t, (input) => input.pressBackspace())
    await press(t, (input) => input.typeText('.'))
    await untilFrame(t, 'memTable', LSP_WAIT)
    // Fixed wait: the stale global list would arrive 400ms later.
    await settle(t, 600)
    expect(t.captureCharFrame()).not.toContain('demoAlpha')
    await press(t, (input) => input.pressBackspace())
    await untilGone(t, 'memTable', LSP_WAIT)
  }
}, 30_000)

test('a keystroke that leaves the scope cancels the ask the trigger scheduled', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, 'demoAlpha', LSP_WAIT)
  await press(t, (input) => input.typeText('.'))
  await press(t, (input) => input.typeText(')'))
  // Fixed wait, longer than the fake's 400ms delay: the menu must stay shut.
  await settle(t, 800)
  expect(t.captureCharFrame()).not.toContain('memTable')
  expect(t.captureCharFrame()).not.toContain('demoAlpha')
}, 30_000)

test('a reply overtaken by a scope-changing keystroke is dropped', async () => {
  const t = await readyEditor()

  await press(t, (input) => input.typeText('demo'))
  await sleep(150)
  await press(t, (input) => input.typeText('('))
  await sleep(600)
  await press(t, (input) => input.pressArrow('right'))
  expect(t.captureCharFrame()).not.toContain('demoAlpha')
}, 30_000)

test('the palette command triggers the menu, Escape dismisses it', async () => {
  const t = await readyEditor()

  await runCommand(t, 'Trigger autocomplete')
  await untilFrame(t, 'demoAlpha', LSP_WAIT)
  await pressEscape(t)
  await untilGone(t, 'demoAlpha', LSP_WAIT)
}, 30_000)

test('the settings page carries the Autocomplete toggle', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  // Tall: the page windows its rows and the server rows come last.
  const t = await launch(dir, {}, { height: 56 })

  await runCommand(t, 'Settings')
  await untilFrame(t, 'Autocomplete')
}, 15_000)

test('lspCompletion off means no menu, however hard you ask', async () => {
  const dir = fixture(READY_FILE)
  const t = await launch(
    dir,
    { ...lspConfig, lspCompletion: false },
    {},
    { openFile: join(dir, 'a.ts') }
  )
  await untilFrame(t, '● 1', LSP_WAIT)

  await press(t, (input) => input.typeText('demo'))
  await press(t, (input) => input.pressKey(' ', { ctrl: true }))
  await sleep(300)
  await press(t, (input) => input.pressKey('x'))
  expect(t.captureCharFrame()).not.toContain('demoAlpha')
}, 30_000)

test('the menu opens under the caret in a scrolled file', async () => {
  const lines = ['oops']
  for (let n = 2; n <= 130; n += 1) {
    lines.push(`x${n}`)
  }
  const dir = fixture({ 'a.ts': `${lines.join('\n')}\n` })
  const t = await launch(
    dir,
    lspConfig,
    { height: 50, width: 100 },
    { openFile: join(dir, 'a.ts'), openLine: 103 }
  )
  await untilFrame(t, '● 1', LSP_WAIT)

  await press(t, (input) => input.typeText('demo'))
  await untilFrame(t, 'demoAlpha', LSP_WAIT)
  const rows = t.captureCharFrame().split('\n')
  const caret = rows.findIndex((row) => row.includes('demox104'))
  // `visualRow` is a viewport row: subtracting the scroll offset again drops the menu off-screen.
  expect(rows[caret + 2]).toContain('demoAlpha')
}, 30_000)
