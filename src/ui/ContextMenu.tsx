import type { KeyEvent, MouseEvent } from '@opentui/core'
import { useTerminalDimensions } from '@opentui/solid'
import { createSignal, For, Show } from 'solid-js'

import { ui } from '../themes'
import { useHoverKey } from './hover'
import { cut } from './text'
import { useKeys } from './useKeys'

// `null` draws a separator.
export type MenuItem = { label: string; hint?: string; run: () => void } | null

const GAP = 3
const MAX_WIDTH = 48

export function ContextMenu(props: {
  x: number
  y: number
  items: MenuItem[]
  onClose: () => void
}) {
  const dimensions = useTerminalDimensions()
  const hover = useHoverKey<number>()
  const actionable = () => props.items.flatMap((item, at) => (item ? [at] : []))
  const [index, setIndex] = createSignal(actionable()[0] ?? 0)

  const labelWidth = () =>
    Math.max(...props.items.map((item) => item?.label.length ?? 0))
  const hintWidth = () =>
    Math.max(...props.items.map((item) => item?.hint?.length ?? 0))
  // Two border columns and one cell of padding each side.
  const width = () =>
    Math.min(
      MAX_WIDTH,
      dimensions().width,
      labelWidth() + (hintWidth() > 0 ? GAP + hintWidth() : 0) + 4
    )
  const inner = () => width() - 4
  const height = () => props.items.length + 2
  const left = () =>
    Math.max(0, Math.min(props.x, dimensions().width - width()))
  const top = () =>
    props.y + height() <= dimensions().height
      ? props.y
      : Math.max(0, props.y - height() + 1)

  const pick = (at: number) => {
    const item = props.items[at]
    if (!item) {
      return
    }
    props.onClose()
    item.run()
  }

  const step = (delta: number) => {
    const list = actionable()
    if (list.length === 0) {
      return
    }
    const at = list.indexOf(index())
    setIndex(list[(at + delta + list.length) % list.length]!)
  }

  useKeys((key: KeyEvent) => {
    const k = key.name
    if (k === 'up' || (key.ctrl && k === 'p')) {
      key.preventDefault()
      step(-1)
    } else if (k === 'down' || (key.ctrl && k === 'n')) {
      key.preventDefault()
      step(1)
    } else if (k === 'return' || k === 'enter') {
      key.preventDefault()
      pick(index())
    } else if (k === 'escape') {
      key.preventDefault()
      props.onClose()
    }
  })

  const dismiss = (event: MouseEvent) => {
    if (event.target === event.currentTarget) {
      props.onClose()
    }
  }

  return (
    <box
      position="absolute"
      top={0}
      left={0}
      width="100%"
      height="100%"
      zIndex={170}
      onMouseDown={dismiss}
    >
      <box
        position="absolute"
        top={top()}
        left={left()}
        width={width()}
        flexDirection="column"
        backgroundColor={ui.panelBg}
        border
        borderStyle="rounded"
        borderColor={ui.border}
        paddingLeft={1}
        paddingRight={1}
      >
        <For each={props.items}>
          {(item, at) => (
            <Show
              when={item}
              fallback={
                <text
                  fg={ui.border}
                  bg={ui.panelBg}
                  wrapMode="none"
                  content={'─'.repeat(inner())}
                />
              }
            >
              {(entry: () => NonNullable<MenuItem>) => {
                const active = () => index() === at()
                const bg = () =>
                  active()
                    ? ui.treeSelectedBg
                    : hover.hovered(at())
                      ? ui.hoverBg
                      : ui.panelBg
                const hint = () => entry().hint ?? ''
                return (
                  <box
                    flexDirection="row"
                    backgroundColor={bg()}
                    onMouseDown={(event: MouseEvent) => {
                      if (event.button === 0 || event.button === 2) {
                        pick(at())
                      }
                    }}
                    onMouseOver={() => {
                      hover.enter(at())
                      setIndex(at())
                    }}
                    onMouseOut={() => hover.leave(at())}
                  >
                    <box flexGrow={1} backgroundColor={bg()}>
                      <text
                        wrapMode="none"
                        fg={active() ? ui.text : ui.dim}
                        bg={bg()}
                        content={cut(
                          entry().label,
                          inner() - (hint() ? GAP + hint().length : 0)
                        )}
                      />
                    </box>
                    <Show when={hint()}>
                      <text
                        wrapMode="none"
                        flexShrink={0}
                        fg={ui.faint}
                        bg={bg()}
                        content={`${' '.repeat(GAP)}${hint()}`}
                      />
                    </Show>
                  </box>
                )
              }}
            </Show>
          )}
        </For>
      </box>
    </box>
  )
}
