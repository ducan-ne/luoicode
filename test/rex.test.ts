import { expect, test } from 'bun:test'

import { createRoot } from 'solid-js'

import { createRexSession } from '../src/app/rex'
import { connectRex, rexEnv } from '../src/rex/client'
import { fakeRex, ME, OTHER } from './fakeRex'
import { waitFor } from './wait'

test('the environment Rex gives a block is read, and anything else is not Rex', () => {
  expect(
    rexEnv({
      REX_BLOCK: ME,
      REX_SERVER: 'unix:///tmp/a%20b/server.sock',
      REX_SESSION: 's',
    })
  ).toEqual({ block: ME, session: 's', socket: '/tmp/a b/server.sock' })
  expect(rexEnv({ REX_SERVER: 'unix:///x' })).toBeNull()
})

test('the client handshakes over the unix socket and matches answers to requests', async () => {
  const rex = fakeRex()
  const client = await connectRex(rex.socket)
  const view = (await client.request('session.view', { session_id: 's' })) as {
    active_window_id: string
  }
  expect(view.active_window_id).toBe('w')
  client.close()
  rex.stop()
})

test('focus moving to another Rex pane is a blur', async () => {
  const rex = fakeRex()
  const saved = {
    REX_BLOCK: process.env.REX_BLOCK,
    REX_SERVER: process.env.REX_SERVER,
    REX_SESSION: process.env.REX_SESSION,
  }
  Object.assign(process.env, {
    REX_BLOCK: ME,
    REX_SERVER: `unix://${rex.socket}`,
    REX_SESSION: 's',
  })
  let blurs = 0
  let dispose = () => {}
  let session: ReturnType<typeof createRexSession> | undefined
  createRoot((d) => {
    dispose = d
    session = createRexSession({
      onBlur: () => {
        blurs += 1
      },
    })
  })
  // Attach has to land before the event, or the focus it starts from is unknown.
  await waitFor(() => rex.attached() === 1 && session?.client() !== null)
  rex.focus(OTHER)
  await waitFor(() => blurs === 1)
  dispose()
  rex.stop()
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) {
      Reflect.deleteProperty(process.env, key)
    } else {
      process.env[key] = value
    }
  }
})
