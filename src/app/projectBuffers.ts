import { batch, createSignal } from 'solid-js'
import { createStore, unwrap } from 'solid-js/store'
import type { SetStoreFunction } from 'solid-js/store'

import type { Status } from './status'
import type { FileBuffer, Prompt } from './types'

// What the project knows about one view drawing it: the main one, or a Rex side pane.
export interface ViewHandle {
  id: string
  tabs: () => readonly string[]
  status: Status
  prompts: { prompt: () => Prompt; setPrompt: (prompt: Prompt) => void }
  adopt: (paths: readonly string[]) => void
}

type Buffers = Record<string, FileBuffer>

export function createProjectBuffers(initial: Buffers) {
  const [buffers, setRaw] = createStore<Buffers>(initial)
  // Per view, per path: how often another view changed that buffer's text.
  const [foreign, setForeign] = createStore<
    Record<string, Record<string, number>>
  >({})
  const [views, setViews] = createSignal<ViewHandle[]>([])
  const [activeId, setActiveId] = createSignal<string | null>(null)

  const register = (view: ViewHandle) => {
    setViews([...views(), view])
    setForeign(view.id, {})
    setActiveId(view.id)
    return () => {
      setViews(views().filter((other) => other !== view))
      if (activeId() === view.id) {
        setActiveId(views()[0]?.id ?? null)
      }
    }
  }

  const contents = () => {
    const raw = unwrap(buffers)
    return new Map(Object.keys(raw).map((path) => [path, raw[path]?.content]))
  }

  // Every shape `setRaw` takes goes through: the text before and after is what is compared.
  const writerFor = (id: string): SetStoreFunction<Buffers> => {
    const write = (...args: unknown[]) => {
      const before = contents()
      batch(() => {
        Reflect.apply(setRaw, undefined, args)
        for (const [path, text] of contents()) {
          if (text === undefined || text === before.get(path)) {
            continue
          }
          for (const view of views()) {
            if (view.id !== id) {
              setForeign(view.id, path, (foreign[view.id]?.[path] ?? 0) + 1)
            }
          }
        }
      })
    }
    // The store setter is an overload set; `write` forwards whichever one was called.
    return write as SetStoreFunction<Buffers>
  }

  const foreignEdits = (id: string, path: string | null) =>
    path ? (foreign[id]?.[path] ?? 0) : 0

  const openElsewhere = (id: string, path: string) =>
    views().some((view) => view.id !== id && view.tabs().includes(path))

  const openPaths = () => [
    ...new Set(views().flatMap((view) => [...view.tabs()])),
  ]

  const active = () =>
    views().find((view) => view.id === activeId()) ?? views()[0] ?? null

  return {
    active,
    buffers,
    foreignEdits,
    openElsewhere,
    openPaths,
    others: (id: string) => views().filter((view) => view.id !== id),
    register,
    touch: setActiveId,
    writerFor,
  }
}

export type ProjectBuffers = ReturnType<typeof createProjectBuffers>
