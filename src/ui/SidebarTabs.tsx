import { TextAttributes } from '@opentui/core'
import { For } from 'solid-js'

import { viewIcon } from '../icons'
import { ui } from '../themes'
import { useTooltip } from './tooltip'

export type SidebarView = 'files' | 'git' | 'review' | 'extensions'

interface SidebarTabsProps {
  view: SidebarView
  focused: boolean
  width: number
  reviewCount: number
  iconTheme: string
  onSelect: (view: SidebarView) => void
  onMore: (x: number, y: number) => void
}

const TABS: {
  id: SidebarView
  label: string
  short: string
  command?: string
}[] = [
  { id: 'files', label: 'Files', short: 'F' },
  { command: 'view.git', id: 'git', label: 'Git', short: 'G' },
  { command: 'view.review', id: 'review', label: 'Review', short: 'R' },
  { command: 'view.extensions', id: 'extensions', label: 'Ext', short: 'E' },
]

const MAIN = new Set<SidebarView>(['files', 'git'])
const MORE = { id: 'more', label: '⋯', short: '⋯' } as const

export const overflowViews = (reviewCount: number) =>
  TABS.filter((tab) => !MAIN.has(tab.id)).map((tab) => ({
    command: tab.command!,
    id: tab.id,
    label:
      tab.id === 'review'
        ? `Review${reviewCount > 0 ? ` ${reviewCount}` : ''}`
        : 'Extensions',
  }))

const stripWidth = (labels: string[], padding: number) =>
  1 + labels.reduce((sum, label) => sum + label.length + 1 + 2 * padding, 0)

// `barBg`, never `panelBg`: the sidebar's right edge is found by where `panelBg` stops on a row.
export function SidebarTabs(props: SidebarTabsProps) {
  type Tab = (typeof TABS)[number] | typeof MORE
  const shown = (): Tab[] => [
    ...TABS.filter((tab) => MAIN.has(tab.id) || tab.id === props.view),
    MORE,
  ]
  const glyph = (tab: Tab) =>
    tab.id === 'more' ? undefined : viewIcon(props.iconTheme, tab.id)?.glyph
  const shortOf = (tab: Tab) => glyph(tab) ?? tab.short
  const nameOf = (tab: Tab) => {
    const icon = glyph(tab)
    const label =
      tab.id === 'review' && props.reviewCount > 0
        ? `${tab.label} ${props.reviewCount}`
        : tab.label
    return icon ? `${icon} ${label}` : label
  }
  const long = () => stripWidth(shown().map(nameOf), 1) <= props.width
  const padded = () =>
    long() || stripWidth(shown().map(shortOf), 1) <= props.width
  const pad = () => (padded() ? 1 : 0)
  return (
    <box
      height={1}
      flexDirection="row"
      flexShrink={0}
      backgroundColor={ui.barBg}
    >
      <box width={1} flexShrink={0} backgroundColor={ui.barBg} />
      <For each={shown()}>
        {(tab) => {
          const active = () => props.view === tab.id
          const hover = useTooltip('command' in tab ? tab.command : undefined)
          let box: { x: number; y: number; height: number } | undefined
          const bg = () =>
            active()
              ? props.focused
                ? ui.statusBg
                : ui.treeSelectedBg
              : hover.lit()
                ? ui.hoverBg
                : ui.sidebarBg
          const fg = () =>
            active()
              ? props.focused
                ? ui.statusFg
                : ui.text
              : ui.inactiveTabFg
          return (
            <>
              <box
                ref={(node) => {
                  hover.ref(node)
                  box = node
                }}
                flexDirection="row"
                flexShrink={0}
                backgroundColor={bg()}
                paddingLeft={pad()}
                paddingRight={pad()}
                onMouseDown={() => {
                  if (tab.id !== 'more') {
                    props.onSelect(tab.id)
                  } else if (box) {
                    props.onMore(box.x, box.y + box.height)
                  }
                }}
                onMouseOver={hover.enter}
                onMouseOut={hover.leave}
              >
                <text
                  fg={fg()}
                  bg={bg()}
                  content={long() ? nameOf(tab) : shortOf(tab)}
                  attributes={active() ? TextAttributes.BOLD : undefined}
                />
              </box>
              <box width={1} flexShrink={0} backgroundColor={ui.barBg} />
            </>
          )
        }}
      </For>
      <box flexGrow={1} backgroundColor={ui.barBg} />
    </box>
  )
}
