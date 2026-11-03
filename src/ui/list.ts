import type { KeyEvent, ScrollBoxRenderable } from '@opentui/core'
import { useRenderer, useTerminalDimensions } from '@opentui/solid'
import { createMemo, createSignal, onCleanup } from 'solid-js'

import { ui } from '../themes'
import { useKeys } from './useKeys'

export function windowAround<T>(
  items: readonly T[],
  selected: number,
  size: number,
  lead = 1
): { start: number; rows: T[] } {
  const start = Math.max(
    0,
    Math.min(selected - size + lead, items.length - size)
  )
  return { rows: items.slice(start, start + size), start }
}

// Frames a scroll keeps re-trying: a list that mounts scrolled has no height for a pass or two.
const TRIES = 6

// One frame: the layout pass writes the content height later than any macrotask.
export const LAYOUT_FRAME = 16

/**
 * Re-runs `attempt` until it reports the scroll landed. A scrollbox clamps an offset
 * against the height it still has, and the layout pass writes the new height later than
 * any macrotask, so a single shot lands short. `defer` waits a macrotask for a reveal
 * that grows the list first. Returns the canceller.
 */
export function retryFrames(
  attempt: () => boolean,
  options: { tries?: number; delay?: number; defer?: boolean } = {}
): () => void {
  const { tries = TRIES, delay = LAYOUT_FRAME, defer = false } = options
  let timer: ReturnType<typeof setTimeout> | undefined
  let left = tries
  const run = () => {
    timer = undefined
    left -= 1
    if (attempt() || left <= 0) {
      return
    }
    timer = setTimeout(run, delay)
  }
  if (defer) {
    timer = setTimeout(run, 0)
  } else {
    run()
  }
  return () => clearTimeout(timer)
}

// The scrollbox emits no scroll event; every way it moves goes through its scrollbar, which does.
export function followScroll(
  el: ScrollBoxRenderable,
  moved: (top: number) => void
) {
  el.verticalScrollBar.on('change', () => moved(el.scrollTop))
}

// A list that mounts scrolled clamps to zero until the layout pass has given it a content height.
export function restoreScroll(
  el: ScrollBoxRenderable,
  top: number
): () => void {
  return retryFrames(() => {
    el.scrollTop = top
    return el.scrollTop === top
  })
}

// `viewportCulling` still builds culled rows, and the Zig core stops a few thousand in.
const OVERSCAN = 40

// Per renderer: a Rex side pane's tree is not the main tree, though both are keyed `files`.
interface Kept {
  offsets: Map<string, number>
  rows: Map<string, number>
}
const keptBy = new WeakMap<object, Kept>()

// A sidebar view unmounts whenever another takes the slot; its offset comes back with it.
export function keptFor(renderer: object): Kept {
  let kept = keptBy.get(renderer)
  if (!kept) {
    kept = { offsets: new Map(), rows: new Map() }
    keptBy.set(renderer, kept)
  }
  return kept
}

// Cleared in place: a view unmounting after this still saves into the same maps.
export const forgetScroll = (renderer: object) => {
  const kept = keptFor(renderer)
  kept.offsets.clear()
  kept.rows.clear()
}

// `scrollTop` and the viewport are in cells; `row`, `window` and `total` count rows of `rowHeight` cells.
export function createScrollList(
  total: () => number,
  key?: string,
  rowHeight: () => number = () => 1
) {
  const kept = keptFor(useRenderer())
  const [scrollTop, setScrollTop] = createSignal(
    key ? (kept.offsets.get(key) ?? 0) : 0
  )
  const dimensions = useTerminalDimensions()
  let box: ScrollBoxRenderable | undefined

  const page = () => Math.ceil(dimensions().height / rowHeight()) + 2 * OVERSCAN
  const window = createMemo(() => {
    const start = Math.max(
      0,
      Math.min(
        Math.floor(scrollTop() / rowHeight()) - OVERSCAN,
        total() - page()
      )
    )
    return { end: Math.min(total(), start + page()), start }
  })

  // A remount putting its kept offset back: revealing the row it left on would undo that.
  let restoring = false
  let lastRow = key ? kept.rows.get(key) : undefined
  let cancelReveal: (() => void) | null = null
  onCleanup(() => cancelReveal?.())

  const reveal = (index: number, center = false) => {
    const moved = lastRow !== undefined && index !== lastRow
    lastRow = index
    if (restoring && !moved) {
      return
    }
    restoring = false
    cancelReveal?.()
    const h = rowHeight()
    const row = index * h
    // Deferred: revealing a row can grow the list, and the scrollbox clamps against the old height.
    cancelReveal = retryFrames(
      () => {
        if (!box) {
          return true
        }
        const { height } = box.viewport
        // Before the layout pass every row reads as off screen, and centring on that sticks.
        if (height === 0) {
          return false
        }
        const was = box.scrollTop
        const shown = row >= was && row + h <= was + height
        if (center && !shown) {
          box.scrollTop = Math.max(0, row - Math.floor(height / 2))
        } else if (row < was) {
          box.scrollTop = row
        } else if (row + h > was + height) {
          box.scrollTop = row + h - height
        }
        // Read it back: the box clamps to its own extent, and the wrong slice renders otherwise.
        setScrollTop(box.scrollTop)
        return row >= box.scrollTop && row + h <= box.scrollTop + height
      },
      { defer: true }
    )
  }

  const ref = (el: ScrollBoxRenderable) => {
    box = el
    followScroll(el, (top) => {
      if (top !== scrollTop()) {
        setScrollTop(top)
      }
    })
    const top = scrollTop()
    if (top > 0) {
      restoring = true
      let left = TRIES
      onCleanup(
        retryFrames(() => {
          if (!restoring) {
            return true
          }
          left -= 1
          el.scrollTop = top
          restoring = el.scrollTop !== top && left > 0
          return !restoring
        })
      )
    }
  }

  if (key) {
    onCleanup(() => {
      kept.offsets.set(key, scrollTop())
      if (lastRow !== undefined) {
        kept.rows.set(key, lastRow)
      }
    })
  }

  return { ref, reveal, rowHeight, window }
}

// A function, not a constant: the palette is a store, so an object built at import time freezes.
export const scrollbarOptions = (background = ui.sidebarBg) => ({
  trackOptions: { backgroundColor: background, foregroundColor: ui.scrollbar },
})

// `move` is given an already-wrapped index.
export function useListKeys(handlers: {
  count: () => number
  move: (next: (index: number) => number) => void
  pick: () => void
  close: () => void
  alsoClose?: string[]
}) {
  useKeys((key: KeyEvent) => {
    const count = Math.max(1, handlers.count())
    const step = (delta: number) =>
      handlers.move((index) => (index + delta + count) % count)
    if (key.name === 'up') {
      key.preventDefault()
      step(-1)
    } else if (key.name === 'down') {
      key.preventDefault()
      step(1)
    } else if (key.name === 'return' || key.name === 'enter') {
      key.preventDefault()
      handlers.pick()
    } else if (
      key.name === 'escape' ||
      handlers.alsoClose?.includes(key.name)
    ) {
      key.preventDefault()
      handlers.close()
    }
  })
}

export const rowBg = (
  selected: boolean,
  focused: boolean,
  hovered = false
): string =>
  selected
    ? focused
      ? ui.treeSelectedBg
      : ui.treeFocusBg
    : hovered
      ? ui.hoverBg
      : ui.sidebarBg
