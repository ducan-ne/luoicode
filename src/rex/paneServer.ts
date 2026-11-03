import { rmSync } from 'node:fs'
import { PassThrough, Writable } from 'node:stream'

import type { Socket } from 'bun'

import { decodeJson, encodeFrame, Frame, frameReader } from './paneWire'
import type { PaneHello, PaneSize } from './paneWire'

export interface PaneConnection {
  id: string
  block: string | null
  size: PaneSize
  input: PassThrough
  output: Writable
  onResize: (listener: (size: PaneSize) => void) => void
  onClose: (listener: () => void) => void
  close: () => void
}

interface State {
  read: (chunk: Uint8Array) => void
  queue: Uint8Array[]
  pane: PaneConnection | null
  resize: Set<(size: PaneSize) => void>
  closed: Set<() => void>
  ended: boolean
}

// Bun's socket.write takes what fits and says how much: the rest waits for drain.
function pump(socket: Socket<State>) {
  const { queue } = socket.data
  while (queue.length > 0) {
    const head = queue[0]!
    const wrote = socket.write(head)
    if (wrote < head.length) {
      queue[0] = head.slice(Math.max(wrote, 0))
      return
    }
    queue.shift()
  }
}

function send(socket: Socket<State>, frame: Uint8Array) {
  if (socket.data.ended) {
    return
  }
  socket.data.queue.push(frame)
  if (socket.data.queue.length === 1) {
    pump(socket)
  }
}

function connect(
  socket: Socket<State>,
  hello: PaneHello,
  onPane: (pane: PaneConnection) => void
) {
  const { data } = socket
  const input = new PassThrough()
  const output = new Writable({
    write(chunk: Buffer, _encoding, next) {
      send(socket, encodeFrame(Frame.Output, chunk))
      next()
    },
  })
  data.pane = {
    block: hello.block ?? null,
    close: () => {
      send(socket, encodeFrame(Frame.Exit))
      data.ended = true
      socket.end()
    },
    id: hello.id,
    input,
    onClose: (listener) => data.closed.add(listener),
    onResize: (listener) => data.resize.add(listener),
    output,
    size: { cols: hello.cols, rows: hello.rows },
  }
  onPane(data.pane)
}

export function listenPanes(
  path: string,
  onPane: (pane: PaneConnection) => void
): { close: () => void } {
  rmSync(path, { force: true })
  const server = Bun.listen<State>({
    socket: {
      close(socket) {
        socket.data.ended = true
        socket.data.pane?.input.end()
        for (const listener of socket.data.closed) {
          listener()
        }
      },
      data(socket, chunk) {
        socket.data.read(chunk)
      },
      drain: pump,
      open(socket) {
        socket.data = {
          closed: new Set(),
          ended: false,
          pane: null,
          queue: [],
          read: frameReader((type, payload) => {
            const { pane } = socket.data
            if (type === Frame.Hello && !pane) {
              connect(socket, decodeJson<PaneHello>(payload), onPane)
            } else if (type === Frame.Input && pane) {
              pane.input.write(payload)
            } else if (type === Frame.Resize && pane) {
              pane.size = decodeJson<PaneSize>(payload)
              for (const listener of socket.data.resize) {
                listener(pane.size)
              }
            }
          }),
          resize: new Set(),
        }
      },
    },
    unix: path,
  })
  return {
    close: () => {
      server.stop(true)
      rmSync(path, { force: true })
    },
  }
}
