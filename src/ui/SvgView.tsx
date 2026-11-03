import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js'

import { errorMessage } from '../core/errors'
import { rasterizeSvg } from '../core/svg'
import { ui } from '../themes'
import { ImageView } from './ImageView'

// An edit re-rasterises: wait for the typing to stop rather than drawing every keystroke.
const SETTLE_MS = 150

export function SvgView(props: {
  path: string
  content: string
  blocked?: boolean
  onFocus: () => void
}) {
  const [png, setPng] = createSignal<Uint8Array | null>(null)
  const [problem, setProblem] = createSignal<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let run = 0
  onCleanup(() => clearTimeout(timer))

  createEffect(
    on(
      () => props.content,
      (content, previous) => {
        clearTimeout(timer)
        run += 1
        const mine = run
        const draw = async () => {
          try {
            const bytes = await rasterizeSvg(content)
            if (mine === run) {
              setProblem(null)
              setPng(bytes)
            }
          } catch (error) {
            if (mine === run) {
              setProblem(errorMessage(error))
            }
          }
        }
        if (previous === undefined) {
          void draw()
        } else {
          timer = setTimeout(draw, SETTLE_MS)
        }
      }
    )
  )

  return (
    <Show
      when={png()}
      fallback={
        <box width="100%" height="100%" backgroundColor={ui.bg}>
          <text
            fg={problem() ? ui.error : ui.dim}
            bg={ui.bg}
            content={` ${problem() ? `Cannot draw this SVG: ${problem()}` : 'Drawing…'}`}
          />
        </box>
      }
    >
      {(bytes: () => Uint8Array) => (
        <ImageView
          path={props.path}
          bytes={bytes()}
          note={problem() ? `last good drawing — ${problem()}` : 'SVG'}
          blocked={props.blocked}
          onFocus={props.onFocus}
        />
      )}
    </Show>
  )
}
