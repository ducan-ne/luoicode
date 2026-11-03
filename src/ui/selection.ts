import type { CliRenderer, RawMouseEvent } from '@opentui/core'
import { useRenderer } from '@opentui/solid'
import { onCleanup } from 'solid-js'

import { copyToClipboard } from '../core/clipboard'
import { cut } from './text'

const hosts = new WeakSet<object>()
const gated = new WeakSet<object>()

interface Node {
  parent?: Node | null
}

function allowed(renderable: unknown): boolean {
  for (let at = renderable as Node | null | undefined; at; at = at.parent) {
    if (hosts.has(at)) {
      return true
    }
  }
  return false
}

export function allowSelectionIn(el: object): void {
  hosts.add(el)
  const renderer = useRenderer() as unknown as {
    startSelection: (renderable: unknown, x: number, y: number) => void
  }
  if (gated.has(renderer)) {
    return
  }
  gated.add(renderer)
  const start = renderer.startSelection.bind(renderer)
  renderer.startSelection = (renderable: unknown, x: number, y: number) => {
    if (allowed(renderable)) {
      start(renderable, x, y)
    }
  }
}

export function copyText(
  renderer: CliRenderer,
  text: string,
  say: (message: string) => void
) {
  copyToClipboard(text, renderer)
  // A trailing newline ends the last line, it does not start another: a triple-click takes one line.
  const rows = text.split('\n')
  const lines = rows.at(-1) === '' ? rows.length - 1 : rows.length
  say(lines > 1 ? `Copied ${lines} lines` : `Copied ${cut(text, 40)}`)
}

/** A finished drag is a copy: the renderer emits `selection` when the mouse comes up. */
export function copyOnSelect(say: (message: string) => void) {
  const renderer = useRenderer()
  const copy = () => {
    const text = renderer.getSelection()?.getSelectedText()
    if (text) {
      copyText(renderer, text, say)
    }
  }
  renderer.on('selection', copy)
  onCleanup(() => renderer.off('selection', copy))
}

// processSingleMouseEvent is private: it spends a Ctrl+click on extending the selection, even
// the empty one every plain click leaves, so the click never reaches the editor.
export function ctrlClickThrough(): void {
  const renderer = useRenderer()
  const host = renderer as unknown as {
    processSingleMouseEvent: (event: RawMouseEvent) => boolean
  }
  const original = host.processSingleMouseEvent.bind(renderer)
  host.processSingleMouseEvent = (event: RawMouseEvent) => {
    if (
      event.type === 'down' &&
      event.button === 0 &&
      event.modifiers.ctrl &&
      !renderer.getSelection()?.getSelectedText()
    ) {
      renderer.clearSelection()
    }
    return original(event)
  }
}
