import { useTerminalDimensions } from '@opentui/solid'
import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js'

import { ui } from '../themes'
import type { Tone } from './StatusBar'
import { cut } from './text'

const SHOWN_MS = 4000

// statusBg/statusFg is the pair every palette keeps legible; a tone colour over it is not.
const TONE_GLYPHS: Record<Tone, string> = { error: '✗ ', info: '', warn: '▲ ' }

// With the status bar off, a message still has to reach the reader: floated, so no row moves.
export function StatusToast(props: {
  status: { msg: string; tone: Tone }
  busy: string | null
}) {
  const dimensions = useTerminalDimensions()
  const [shown, setShown] = createSignal<{ msg: string; tone: Tone } | null>(
    null
  )

  // Keyed on the object: saying the same words twice is two messages.
  createEffect(
    on(
      () => props.status,
      (status) => {
        if (!status.msg) {
          setShown(null)
          return
        }
        setShown(status)
        const timer = setTimeout(() => setShown(null), SHOWN_MS)
        onCleanup(() => clearTimeout(timer))
      }
    )
  )

  const text = () => {
    if (props.busy) {
      return props.busy
    }
    const at = shown()
    return at ? `${TONE_GLYPHS[at.tone]}${at.msg}` : ''
  }

  return (
    <Show when={text()}>
      <box
        position="absolute"
        bottom={0}
        right={1}
        zIndex={70}
        height={1}
        paddingLeft={1}
        paddingRight={1}
        backgroundColor={ui.statusBg}
      >
        <text fg={ui.statusFg} wrapMode="none">
          {cut(text(), Math.max(8, dimensions().width - 6))}
        </text>
      </box>
    </Show>
  )
}
