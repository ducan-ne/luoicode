import type { TreeNode } from '../core/fs'
import type { MenuItem } from '../ui/ContextMenu'
import type { Command } from './commands'

// A command id draws the palette's own label and chord; `run` overrides what it does.
type Entry = string | { id: string; run: () => void } | MenuItem

function findCommand(commands: Command[], id: string): Command | null {
  for (const command of commands) {
    if (command.id === id && command.run) {
      return command
    }
    const found = command.children && findCommand(command.children, id)
    if (found) {
      return found
    }
  }
  return null
}

function resolve(commands: Command[], entry: Entry): MenuItem | undefined {
  if (entry === null || (typeof entry === 'object' && 'label' in entry)) {
    return entry
  }
  const id = typeof entry === 'string' ? entry : entry.id
  const command = findCommand(commands, id)
  if (!command?.run) {
    return undefined
  }
  const run = typeof entry === 'string' ? command.run : entry.run
  return command.hint
    ? { hint: command.hint, label: command.label, run }
    : { label: command.label, run }
}

export function menuItems(commands: Command[], entries: Entry[]): MenuItem[] {
  const items: MenuItem[] = []
  for (const entry of entries) {
    const item = resolve(commands, entry)
    if (item === undefined || (item === null && items.at(-1) === null)) {
      continue
    }
    items.push(item)
  }
  while (items[0] === null) {
    items.shift()
  }
  while (items.length > 0 && items.at(-1) === null) {
    items.pop()
  }
  return items
}

const PATH_ENTRIES: Entry[] = [
  'file.revealInFileManager',
  'file.copyPath',
  'file.copyRelativePath',
]

export function treeMenu(
  commands: Command[],
  node: TreeNode,
  open: () => void
): MenuItem[] {
  return menuItems(commands, [
    ...(node.isDir ? [] : [{ label: 'Open', run: open }, null]),
    'file.new',
    'file.newDir',
    null,
    ...PATH_ENTRIES,
    null,
    'file.rename',
    'file.delete',
  ])
}

export function tabMenu(
  commands: Command[],
  tab: { isFile: boolean; close: () => void }
): MenuItem[] {
  return menuItems(commands, [
    { id: 'tabs.close', run: tab.close },
    'tabs.closeOthers',
    'tabs.closeAll',
    ...(tab.isFile ? [null, 'tree.reveal', ...PATH_ENTRIES] : []),
  ])
}
