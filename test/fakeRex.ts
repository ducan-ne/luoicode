import { join } from 'node:path'

import { tempDir } from './temp'

export const ME = 'block:me'
export const OTHER = 'block:other'

// A Rex server reduced to the handshake, a view and one event.
export function fakeRex() {
  const socket = join(tempDir('luoicode-rex-'), 'server.sock')
  let focused = ME
  let attached = 0
  const requests: { method: string; payload: Record<string, unknown> }[] = []
  const clients = new Set<{ send: (text: string) => void }>()
  const server = Bun.serve({
    fetch(request, srv) {
      return srv.upgrade(request)
        ? undefined
        : new Response('no', { status: 400 })
    },
    unix: socket,
    websocket: {
      close(ws) {
        clients.delete(ws)
      },
      message(ws, raw) {
        const message = JSON.parse(String(raw))
        if (message.type === 'hello') {
          clients.add(ws)
          ws.send(
            JSON.stringify({
              api_revision: 7,
              limits: { max_message_bytes: 65_536 },
              protocol: 'rex.control.v1',
              type: 'welcome',
            })
          )
          return
        }
        requests.push({ method: message.method, payload: message.payload })
        if (message.method === 'session.attach') {
          attached += 1
        }
        if (message.method === 'session.new_split') {
          ws.send(
            JSON.stringify({
              id: message.id,
              payload: {
                anchor_id: ME,
                block_ids: ['block:side'],
                revision: 3,
                split_ids: ['split:1'],
              },
              seq: 1,
              type: 'response',
            })
          )
          return
        }
        const view = {
          active_window_id: 'w',
          windows: [{ focused_block_id: focused, window_id: 'w' }],
        }
        const payload =
          message.method === 'session.attach' ? { client_id: 'c', view } : view
        ws.send(
          JSON.stringify({ id: message.id, payload, seq: 1, type: 'response' })
        )
      },
    },
  })
  return {
    attached: () => attached,
    focus(block: string) {
      focused = block
      for (const ws of clients) {
        ws.send(
          JSON.stringify({
            payload: {
              payload: {
                event: {
                  payload: { revision: 2 },
                  type: 'session_view_changed',
                },
                session_id: 's',
              },
              type: 'session_event',
            },
            seq: 2,
            type: 'event',
          })
        )
      }
    },
    requests,
    socket,
    stop: () => server.stop(true),
  }
}
