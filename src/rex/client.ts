import { connectUnixWebSocket } from './websocket'

const PROTOCOL = 'rex.control.v1'
const API_REVISION = 7
const REQUEST_MS = 10_000

export interface RexEvent {
  name: string
  sessionId: string | null
  payload: unknown
}

export interface RexClient {
  request: (method: string, payload?: object) => Promise<unknown>
  onEvent: (listener: (event: RexEvent) => void) => () => void
  close: () => void
}

// What a process started inside a Rex block is told about where it runs.
export interface RexEnv {
  socket: string
  session: string
  block: string
}

export function rexEnv(env: NodeJS.ProcessEnv = process.env): RexEnv | null {
  const server = env.REX_SERVER
  const session = env.REX_SESSION
  const block = env.REX_BLOCK
  if (!server?.startsWith('unix://') || !session || !block) {
    return null
  }
  return {
    block,
    session,
    socket: decodeURIComponent(server.slice('unix://'.length)),
  }
}

type Json = Record<string, unknown>
const field = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null
    ? (value as Json)[name]
    : undefined

function toEvent(message: Json): RexEvent | null {
  let event = message.payload
  let sessionId: string | null = null
  if (field(event, 'type') === 'session_event') {
    const inner = field(event, 'payload')
    const id = field(inner, 'session_id')
    sessionId = typeof id === 'string' ? id : null
    event = field(inner, 'event')
  }
  const name = field(event, 'type')
  return typeof name === 'string'
    ? { name, payload: field(event, 'payload') ?? null, sessionId }
    : null
}

export async function connectRex(
  socket: string,
  name = 'luoicode'
): Promise<RexClient> {
  const waiting = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >()
  const listeners = new Set<(event: RexEvent) => void>()
  let nextId = 1
  let welcomed: (() => void) | null = null

  const ws = await connectUnixWebSocket(socket, '/api/control', PROTOCOL, {
    onClose: () => {
      for (const pending of waiting.values()) {
        pending.reject(new Error('Rex closed the connection'))
      }
      waiting.clear()
    },
    onMessage: (text) => {
      let message: Json
      try {
        message = JSON.parse(text) as Json
      } catch {
        return
      }
      if (message.type === 'welcome') {
        welcomed?.()
        return
      }
      if (message.type === 'response') {
        const id = String(message.id)
        const pending = waiting.get(id)
        waiting.delete(id)
        const { error } = message
        if (error && typeof error === 'object') {
          pending?.reject(
            new Error(String(field(error, 'message') ?? 'Rex error'))
          )
        } else {
          pending?.resolve(message.payload ?? null)
        }
        return
      }
      if (message.type === 'event') {
        const event = toEvent(message)
        if (event) {
          for (const listener of listeners) {
            listener(event)
          }
        }
      }
    },
  })

  const welcome = Promise.withResolvers<null>()
  const welcomeTimer = setTimeout(
    () => welcome.reject(new Error('Rex sent no welcome')),
    REQUEST_MS
  )
  welcomed = () => {
    clearTimeout(welcomeTimer)
    welcome.resolve(null)
  }
  ws.send(
    JSON.stringify({
      api_revision: API_REVISION,
      client: { kind: 'other', name },
      type: 'hello',
    })
  )
  await welcome.promise

  return {
    close: ws.close,
    onEvent: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    request: (method, payload) => {
      const { promise, reject, resolve } = Promise.withResolvers<unknown>()
      const id = String(nextId)
      nextId += 1
      const timer = setTimeout(() => {
        waiting.delete(id)
        reject(new Error(`Rex did not answer ${method}`))
      }, REQUEST_MS)
      waiting.set(id, {
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
      })
      ws.send(
        JSON.stringify(
          payload === undefined
            ? { id, method, type: 'request' }
            : { id, method, payload, type: 'request' }
        )
      )
      return promise
    },
  }
}
