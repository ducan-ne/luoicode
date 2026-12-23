import { onCleanup } from 'solid-js'

import { connectRex, rexEnv } from '../rex/client'
import type { RexClient, RexEnv } from '../rex/client'

interface View {
  active_window_id?: string
  windows?: { window_id?: string; focused_block_id?: string }[]
}

const focusedIn = (view: View, block: string) =>
  view.windows?.find((window) => window.window_id === view.active_window_id)
    ?.focused_block_id === block

// Inside Rex, moving to another pane is a blur the terminal may never report.
export function createRexSession(deps: { onBlur: () => void }) {
  const env: RexEnv | null = rexEnv()
  let client: RexClient | null = null
  let closed = false
  onCleanup(() => {
    closed = true
    client?.close()
  })
  if (!env) {
    return { client: () => client, env }
  }

  void (async () => {
    try {
      const rex = await connectRex(env.socket)
      if (closed) {
        rex.close()
        return
      }
      client = rex
      const attached = (await rex.request('session.attach', {
        session_id: env.session,
      })) as { view?: View }
      let focused = focusedIn(attached.view ?? {}, env.block)
      const refocus = async () => {
        try {
          const view = await rex.request('session.view', {
            session_id: env.session,
          })
          const now = focusedIn(view as View, env.block)
          if (focused && !now) {
            deps.onBlur()
          }
          focused = now
        } catch {
          // A view that did not come back is a focus left as it was.
        }
      }
      rex.onEvent((event) => {
        if (event.name === 'session_view_changed') {
          void refocus()
        }
      })
    } catch {
      // No server, or an older one: luoicode works the same without it.
      client = null
    }
  })()

  return { client: () => client, env }
}
export type RexSession = ReturnType<typeof createRexSession>
