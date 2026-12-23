import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { PassThrough, Writable } from 'node:stream'

import { createCliRenderer, NativeSession } from '@opentui/core'
import type { CliRenderer } from '@opentui/core'
import { render } from '@opentui/solid'
import { onCleanup } from 'solid-js'
import type { Component } from 'solid-js'
import { unwrap } from 'solid-js/store'

import type { Config } from '../core/config'
import { listenPanes } from '../rex/paneServer'
import type { PaneConnection } from '../rex/paneServer'
import { RENDERER_OPTIONS } from './rendererOptions'
import type { RexSession } from './rex'
import type { PaneHost, SharedProject } from './shared'

const SHELL = 'com.superlogical.terminal.shell'
// Each component reading the terminal or keyboard adds a `resize` and a `keypress` listener (#100).
const LISTENER_CAP = 64

interface Side {
  path: string
  block: string | null
  pane: PaneConnection | null
  renderer: CliRenderer | null
}

export interface PaneViewProps {
  rootDir: string
  openFile: string | null
  initialConfig: Config
  initialProject: Partial<Config>
  checkUpdates: boolean
  shared: SharedProject
  pane: PaneHost
}

// A compiled luoicode is its own runtime; from source, bun runs the entry again.
export const paneCommand = (socket: string, id: string): string[] =>
  Bun.main.startsWith('/$bunfs/')
    ? [process.execPath, 'pane', socket, id]
    : [process.execPath, Bun.main, 'pane', socket, id]

// OpenTUI types its streams as a tty's; a pane's are socket-backed and never call tty methods.
const asTty = (input: PassThrough, output: Writable) =>
  ({ stdin: input, stdout: output }) as unknown as {
    stdin: NodeJS.ReadStream
    stdout: NodeJS.WriteStream
  }

const failure = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

export function createRexPanes(deps: {
  rex: RexSession
  main: CliRenderer
  rootDir: string
  say: (message: string) => void
  shared: () => SharedProject
  // The app itself, handed in: importing it here would make the two modules a cycle.
  view: Component<PaneViewProps>
}) {
  const { rex } = deps
  const sides = new Map<string, Side>()
  const socket = join(tmpdir(), `luoicode-${process.pid}.sock`)
  let server: { close: () => void } | null = null
  let nextId = 1

  const closeBlock = async (block: string) => {
    const client = rex.client()
    if (!client || !rex.env) {
      return
    }
    try {
      await client.request('block.close', {
        block_id: block,
        session_id: rex.env.session,
      })
    } catch {
      // The block is already gone when Rex closed it first.
    }
  }

  const close = (id: string) => {
    const side = sides.get(id)
    if (!side) {
      return
    }
    sides.delete(id)
    side.renderer?.destroy()
    side.pane?.close()
    if (side.block) {
      void closeBlock(side.block)
    }
  }

  const mount = async (pane: PaneConnection) => {
    const side = sides.get(pane.id)
    if (!side || side.pane) {
      pane.close()
      return
    }
    side.pane = pane
    side.block = pane.block ?? side.block
    pane.onClose(() => close(pane.id))
    try {
      // A child session shares the main Context, so the one syntax style draws in both.
      const session = new NativeSession(
        pane.output,
        {},
        deps.main.nativeScene.driver
      )
      const renderer = await createCliRenderer({
        ...RENDERER_OPTIONS,
        ...asTty(pane.input, pane.output),
        exitSignals: [],
        height: pane.size.rows,
        nativeSession: session,
        remote: true,
        width: pane.size.cols,
      })
      if (!sides.has(pane.id)) {
        renderer.destroy()
        return
      }
      renderer.setMaxListeners(LISTENER_CAP)
      renderer.keyInput.setMaxListeners(LISTENER_CAP)
      side.renderer = renderer
      pane.onResize((size) => renderer.resize(size.cols, size.rows))
      const shared = deps.shared()
      const View = deps.view
      await render(
        () => (
          <View
            rootDir={deps.rootDir}
            openFile={side.path}
            initialConfig={unwrap(shared.settings.user[0])}
            initialProject={unwrap(shared.settings.project[0])}
            checkUpdates={false}
            shared={shared}
            pane={{
              block: side.block,
              close: () => close(pane.id),
              id: `pane-${pane.id}`,
            }}
          />
        ),
        renderer
      )
    } catch (error) {
      deps.say(`Cannot draw the side pane: ${failure(error)}`)
      close(pane.id)
    }
  }

  const needsRex = (what: string) => {
    deps.say(`${what} needs luoicode to run inside Rex`)
  }

  // `anchor` is the block of the view asking: a split goes beside whoever asked for it.
  const openToSide = async (path: string | null, anchor: string | null) => {
    const client = rex.client()
    if (!client || !rex.env) {
      needsRex('Open to the side')
      return
    }
    if (!path || !deps.shared().buffers.buffers[path]) {
      deps.say('Open a file first')
      return
    }
    server ??= listenPanes(socket, (pane) => {
      void mount(pane)
    })
    const id = String(nextId)
    nextId += 1
    sides.set(id, { block: null, pane: null, path, renderer: null })
    try {
      const made = (await client.request('session.new_split', {
        anchor_id: anchor ?? rex.env.block,
        direction: 'horizontal',
        focus: true,
        layout: {
          block: {
            flavor: SHELL,
            label: basename(path),
            options: {
              command: paneCommand(socket, id),
              cwd: process.cwd(),
              shell: 'none',
            },
          },
        },
        session_id: rex.env.session,
        side: 'after',
      })) as { block_ids?: (string | null)[] | null }
      const side = sides.get(id)
      if (side && !side.block) {
        side.block = made.block_ids?.[0] ?? null
      }
    } catch (error) {
      close(id)
      deps.say(`Rex did not open the split: ${failure(error)}`)
    }
  }

  const openTerminal = async (anchor: string | null) => {
    const client = rex.client()
    if (!client || !rex.env) {
      needsRex('A terminal beside luoicode')
      return
    }
    try {
      await client.request('session.new_split', {
        anchor_id: anchor ?? rex.env.block,
        direction: 'vertical',
        focus: true,
        layout: { block: { flavor: SHELL, options: { cwd: deps.rootDir } } },
        session_id: rex.env.session,
        side: 'after',
      })
    } catch (error) {
      deps.say(`Rex did not open the terminal: ${failure(error)}`)
    }
  }

  onCleanup(() => {
    for (const id of sides.keys()) {
      close(id)
    }
    server?.close()
  })

  return {
    open: () => sides.size,
    openTerminal,
    openToSide,
  }
}

export type RexPanes = ReturnType<typeof createRexPanes>
