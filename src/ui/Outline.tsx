import type { MouseEvent } from '@opentui/core'
import { For } from 'solid-js'

import type { OutlineRow } from '../lsp/symbols'
import { ui } from '../themes'
import { useHoverKey } from './hover'
import { windowAround } from './list'
import { cut } from './text'

const GLYPHS: Record<string, string> = {
  class: 'C',
  constant: 'c',
  constructor: 'ƒ',
  enum: 'E',
  'enum member': 'e',
  field: 'p',
  function: 'ƒ',
  interface: 'I',
  method: 'm',
  module: 'M',
  namespace: 'N',
  property: 'p',
  struct: 'S',
  'type parameter': 'T',
  variable: 'v',
}

const MIN_WIDTH = 14

export function Outline(props: {
  rows: readonly OutlineRow[]
  current: number
  maxWidth: number
  maxRows: number
  onPick: (row: OutlineRow) => void
}) {
  const hover = useHoverKey<number>()
  const shown = () =>
    windowAround(
      props.rows,
      Math.max(0, props.current),
      Math.min(props.rows.length, props.maxRows),
      Math.floor(props.maxRows / 2)
    )
  const indentOf = (row: OutlineRow) => '  '.repeat(Math.min(row.depth, 4))
  // Two border columns and one cell of padding each side.
  const width = () =>
    Math.min(
      props.maxWidth,
      Math.max(
        MIN_WIDTH,
        ...props.rows.map((row) => indentOf(row).length + row.name.length + 6)
      )
    )
  const inner = () => width() - 4
  return (
    <box
      width={width()}
      flexDirection="column"
      backgroundColor={ui.panelBg}
      border
      borderStyle="rounded"
      borderColor={ui.border}
      title=" Outline "
      paddingLeft={1}
      paddingRight={1}
    >
      <For each={shown().rows}>
        {(row, at) => {
          const index = () => shown().start + at()
          const active = () => index() === props.current
          const bg = () =>
            active()
              ? ui.treeSelectedBg
              : hover.hovered(index())
                ? ui.hoverBg
                : ui.panelBg
          const indent = () => indentOf(row)
          return (
            <box
              flexDirection="row"
              backgroundColor={bg()}
              onMouseDown={(event: MouseEvent) => {
                if (event.button === 0) {
                  event.stopPropagation()
                  props.onPick(row)
                }
              }}
              onMouseOver={() => hover.enter(index())}
              onMouseOut={() => hover.leave(index())}
            >
              <text
                wrapMode="none"
                flexShrink={0}
                fg={ui.faint}
                bg={bg()}
                content={`${indent()}${GLYPHS[row.kind] ?? '·'} `}
              />
              <text
                wrapMode="none"
                fg={active() ? ui.text : ui.dim}
                bg={bg()}
                content={cut(
                  row.name,
                  Math.max(0, inner() - indent().length - 2)
                )}
              />
            </box>
          )
        }}
      </For>
    </box>
  )
}
