import { afterEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

import { listenPanes } from '../src/rex/paneServer'
import type { PaneConnection } from '../src/rex/paneServer'
import { encodeFrame, Frame, frameReader } from '../src/rex/paneWire'
import { fakeRex, ME } from './fakeRex'
import {
  fixture,
  launch,
  press,
  runCommand,
  settle,
  until,
  untilFrame,
} from './helpers'
import { tempDir } from './temp'
import { waitFor } from './wait'

const ENTRY = join(import.meta.dir, '..', 'src', 'index.tsx')
const REX_KEYS = ['REX_BLOCK', 'REX_SERVER', 'REX_SESSION'] as const

// A style change mid-token splits the text with SGR codes.
const plain = stripVTControlCharacters

afterEach(() => {
  for (const key of REX_KEYS) {
    Reflect.deleteProperty(process.env, key)
  }
})

test('luoicode pane relays its terminal to the process that owns the view', async () => {
  const socket = join(tempDir('luoicode-pane-'), 'pane.sock')
  const panes: PaneConnection[] = []
  let typed = ''
  const server = listenPanes(socket, (pane) => {
    panes.push(pane)
    pane.input.on('data', (chunk: Buffer) => {
      typed += chunk.toString()
    })
    pane.output.write('drawn by the owner')
  })
  const child = Bun.spawn([process.execPath, ENTRY, 'pane', socket, 'p1'], {
    stdin: 'pipe',
    stdout: 'pipe',
  })
  await waitFor(() => panes.length === 1)
  expect(panes[0]!.id).toBe('p1')
  expect(panes[0]!.size).toEqual({ cols: 80, rows: 24 })

  child.stdin.write('typed in the pane')
  await child.stdin.flush()
  await waitFor(() => typed === 'typed in the pane')

  panes[0]!.close()
  expect(await child.exited).toBe(0)
  expect(await new Response(child.stdout).text()).toContain(
    'drawn by the owner'
  )
  server.close()
}, 20_000)

function enterRex() {
  const rex = fakeRex()
  Object.assign(process.env, {
    REX_BLOCK: ME,
    REX_SERVER: `unix://${rex.socket}`,
    REX_SESSION: 's',
  })
  return rex
}

// Plays the `luoicode pane` process for the nth split luoicode asked Rex for.
async function connectSplit(rex: ReturnType<typeof fakeRex>, nth = 0) {
  await waitFor(
    () =>
      rex.requests.filter((request) => request.method === 'session.new_split')
        .length > nth
  )
  const split = rex.requests.filter(
    (request) => request.method === 'session.new_split'
  )[nth]!.payload
  const { command } = (
    split.layout as { block: { options: { command: string[] } } }
  ).block.options
  const [socket, id] = command.slice(-2) as [string, string]
  let drawn = ''
  const read = frameReader((type, payload) => {
    if (type === Frame.Output) {
      drawn += new TextDecoder().decode(payload)
    }
  })
  const pane = await Bun.connect({
    socket: { data: (_socket, chunk) => read(chunk) },
    unix: socket,
  })
  pane.write(
    encodeFrame(
      Frame.Hello,
      JSON.stringify({ block: `block:side${nth}`, cols: 80, id, rows: 20 })
    )
  )
  return {
    anchor: split.anchor_id,
    command,
    drawn: () => plain(drawn),
    end: () => pane.end(),
    reset: () => {
      drawn = ''
    },
    type: (text: string) => pane.write(encodeFrame(Frame.Input, text)),
  }
}

test('Open file to the side draws the file in a Rex split and edits the same buffer', async () => {
  const rex = enterRex()
  const dir = fixture({ 'a.ts': 'const alpha = 1\n' })
  const t = await launch(dir, {}, {}, { openFile: join(dir, 'a.ts') })
  await waitFor(() => rex.attached() === 1)

  await runCommand(t, 'Open file to the side')
  const pane = await connectSplit(rex)
  expect(pane.anchor).toBe(ME)
  expect(pane.command.at(-3)).toBe('pane')
  await until(t, () => pane.drawn().includes('alpha'))

  pane.type('X')
  await until(t, () => t.captureCharFrame().includes('Xconst alpha'))

  pane.reset()
  await press(t, (input) => input.typeText('Y'))
  await until(t, () => pane.drawn().includes('YXconst'))

  await press(t, (input) => input.pressKey('w', { ctrl: true }))
  await until(t, () => !t.captureCharFrame().includes('YXconst'))
  pane.type('\u0013')
  await until(
    t,
    () => readFileSync(join(dir, 'a.ts'), 'utf-8') === 'YXconst alpha = 1\n'
  )

  pane.end()
  await until(t, () =>
    rex.requests.some(
      (request) =>
        request.method === 'block.close' &&
        request.payload.block_id === 'block:side0'
    )
  )
  rex.stop()
}, 30_000)

test('a side pane is a whole luoicode: Ctrl+P opens another file there, and a split from it lands beside it', async () => {
  const rex = enterRex()
  const dir = fixture({
    'a.ts': 'const alpha = 1\n',
    'b.ts': 'const beta = 2\n',
  })
  const t = await launch(dir, {}, {}, { openFile: join(dir, 'a.ts') })
  await waitFor(() => rex.attached() === 1)
  await runCommand(t, 'Open file to the side')
  const pane = await connectSplit(rex)
  await until(t, () => pane.drawn().includes('alpha'))

  pane.type('\u0010')
  await until(t, () => pane.drawn().includes('b.ts'))
  pane.type('b.ts')
  await settle(t, 100)
  pane.type('\r')
  await until(t, () => pane.drawn().includes('beta'))
  expect(t.captureCharFrame()).not.toContain('beta')

  pane.type('Q')
  await until(t, () => pane.drawn().includes('Qconst beta'))

  pane.type('\u001C')
  const nested = await connectSplit(rex, 1)
  expect(nested.anchor).toBe('block:side0')
  await until(t, () => nested.drawn().includes('Qconst beta'))
  nested.end()

  pane.end()
  await until(t, () => t.captureCharFrame().includes('b.ts'))
  rex.stop()
}, 30_000)

test('outside Rex, Ctrl+\\ says what it needs instead of doing nothing', async () => {
  const dir = fixture({ 'a.ts': 'const alpha = 1\n' })
  const t = await launch(dir, {}, {}, { openFile: join(dir, 'a.ts') })
  await press(t, (input) => input.pressKey('\\', { ctrl: true }))
  await untilFrame(t, 'needs luoicode to run inside Rex')
})
