import type { ChangeArea, FileStatus } from './git'

export interface Change {
  path: string
  rel: string
  status: FileStatus
  area: ChangeArea
}

export interface FileRow {
  kind: 'file'
  depth: number
  label: string
  change: Change
}

export interface DirRow {
  kind: 'dir'
  depth: number
  label: string
  rel: string
  area: ChangeArea
  collapsed: boolean
  files: number
}

export interface SectionRow {
  kind: 'section'
  depth: 0
  label: string
  area: ChangeArea
  collapsed: boolean
  files: number
}

export type CommitGroup = 'incoming' | 'outgoing'

export interface UpstreamCommit {
  oid: string
  subject: string
}

interface CommitRow {
  kind: 'commit'
  depth: 1
  label: string
  oid: string
  group: CommitGroup
}

export interface CommitSectionRow {
  kind: 'commitSection'
  depth: 0
  label: string
  group: CommitGroup
  collapsed: boolean
  count: number
}

export type ChangeRow =
  | FileRow
  | DirRow
  | SectionRow
  | CommitRow
  | CommitSectionRow

// Area is part of the key: a half-staged path has a folder row under both headings.
export const foldKey = (area: ChangeArea | CommitGroup, rel: string) =>
  `${area}:${rel}`

export const rowArea = (row: ChangeRow): ChangeArea | CommitGroup =>
  row.kind === 'file'
    ? row.change.area
    : row.kind === 'commit' || row.kind === 'commitSection'
      ? row.group
      : row.area

export const rowRel = (row: ChangeRow): string =>
  row.kind === 'file' ? row.change.rel : row.kind === 'dir' ? row.rel : ''

export const rowKey = (row: ChangeRow): string =>
  `${row.kind}\0${rowArea(row)}\0${rowRel(row)}\0${row.kind === 'commit' ? row.oid : ''}`

export function sameRow(a: ChangeRow, b: ChangeRow): boolean {
  if (a.depth !== b.depth || a.label !== b.label) {
    return false
  }
  switch (b.kind) {
    case 'file': {
      return (
        a.kind === 'file' &&
        a.change.path === b.change.path &&
        a.change.rel === b.change.rel &&
        a.change.area === b.change.area &&
        a.change.status === b.change.status
      )
    }
    case 'dir': {
      return (
        a.kind === 'dir' &&
        a.rel === b.rel &&
        a.area === b.area &&
        a.collapsed === b.collapsed &&
        a.files === b.files
      )
    }
    case 'section': {
      return (
        a.kind === 'section' &&
        a.area === b.area &&
        a.collapsed === b.collapsed &&
        a.files === b.files
      )
    }
    case 'commitSection': {
      return (
        a.kind === 'commitSection' &&
        a.group === b.group &&
        a.collapsed === b.collapsed &&
        a.count === b.count
      )
    }
    default: {
      return a.kind === 'commit' && a.oid === b.oid && a.group === b.group
    }
  }
}

export function ancestorDirs(rel: string): string[] {
  const parts = rel.split('/')
  return parts.slice(0, -1).map((_, at) => parts.slice(0, at + 1).join('/'))
}

const SECTION_LABEL: Record<ChangeArea, string> = {
  merge: 'Merge Changes',
  staged: 'Staged Changes',
  unstaged: 'Changes',
}

const AREAS: ChangeArea[] = ['merge', 'staged', 'unstaged']

export function changeRows(
  changes: readonly Change[],
  mode: 'list' | 'tree',
  collapsed: ReadonlySet<string> = new Set(),
  sections = true
): ChangeRow[] {
  if (!sections) {
    return rowsFor(changes, mode, collapsed)
  }

  const rows: ChangeRow[] = []
  for (const area of AREAS) {
    const mine = changes.filter((change) => change.area === area)
    if (mine.length === 0) {
      continue
    }
    const shut = collapsed.has(foldKey(area, ''))
    rows.push({
      area,
      collapsed: shut,
      depth: 0,
      files: mine.length,
      kind: 'section',
      label: SECTION_LABEL[area],
    })
    if (shut) {
      continue
    }
    for (const row of rowsFor(mine, mode, collapsed)) {
      rows.push({ ...row, depth: row.depth + 1 })
    }
  }
  return rows
}

function rowsFor(
  changes: readonly Change[],
  mode: 'list' | 'tree',
  collapsed: ReadonlySet<string>
): (FileRow | DirRow)[] {
  if (mode === 'list') {
    return changes.map((change) => ({
      change,
      depth: 0,
      kind: 'file',
      label: change.rel,
    }))
  }

  const rows: (FileRow | DirRow)[] = []
  const emitted = new Map<string, { depth: number }>()
  const index = folderIndex(changes)

  for (const change of changes) {
    const dirs = ancestorDirs(change.rel)
    // The folder walk runs before the skip: a hidden file's folder row still has to be emitted.
    let hidden = false
    let depth = 0
    for (const dir of dirs) {
      if (hidden) {
        break
      }
      const seen = emitted.get(dir)
      if (seen) {
        depth = seen.depth + 1
      } else {
        const folded = foldable(index, dir)
        rows.push({
          area: change.area,
          collapsed: collapsed.has(foldKey(change.area, dir)),
          depth,
          files: index.files.get(dir) ?? 0,
          kind: 'dir',
          label: folded.slice(dir.lastIndexOf('/') + 1),
          rel: dir,
        })
        emitted.set(dir, { depth })
        for (const joined of ancestorsUnder(dir, folded)) {
          emitted.set(joined, { depth })
        }
        depth += 1
      }
      if (collapsed.has(foldKey(change.area, dir))) {
        hidden = true
      }
    }
    if (hidden) {
      continue
    }
    rows.push({
      change,
      depth,
      kind: 'file',
      label: change.rel.slice(change.rel.lastIndexOf('/') + 1),
    })
  }
  return rows
}

interface FolderIndex {
  // Files anywhere below each folder.
  files: Map<string, number>
  // Names directly inside each folder.
  children: Map<string, Set<string>>
  rels: Set<string>
}

function folderIndex(changes: readonly Change[]): FolderIndex {
  const files = new Map<string, number>()
  const children = new Map<string, Set<string>>()
  const rels = new Set<string>()
  for (const change of changes) {
    rels.add(change.rel)
    const parts = change.rel.split('/')
    let dir = parts[0]!
    for (let at = 1; at < parts.length; at += 1) {
      files.set(dir, (files.get(dir) ?? 0) + 1)
      const kids = children.get(dir) ?? new Set<string>()
      kids.add(parts[at]!)
      children.set(dir, kids)
      dir = `${dir}/${parts[at]}`
    }
  }
  return { children, files, rels }
}

function foldable(index: FolderIndex, dir: string): string {
  let at = dir
  for (;;) {
    const next = index.children.get(at)
    if (!next || next.size !== 1) {
      return at
    }
    const only = `${at}/${[...next][0]!}`
    if (index.rels.has(only)) {
      return at
    }
    at = only
  }
}

function ancestorsUnder(dir: string, folded: string): string[] {
  if (folded === dir) {
    return []
  }
  return ancestorDirs(`${folded}/x`).filter((rel) => rel.length > dir.length)
}

export function parentRow(rows: readonly ChangeRow[], at: number): number {
  const depth = rows[at]?.depth ?? 0
  for (let up = at - 1; up >= 0; up -= 1) {
    const row = rows[up]!
    if (row.kind !== 'file' && row.depth < depth) {
      return up
    }
  }
  return at
}

// Folded or not — hence the change list and not the rows, which omit a folded folder's files.
export function changesFor(
  changes: readonly Change[],
  row: ChangeRow
): Change[] {
  if (row.kind === 'file') {
    return [row.change]
  }
  if (row.kind === 'commit' || row.kind === 'commitSection') {
    return []
  }
  const area = rowArea(row)
  const mine = changes.filter((change) => change.area === area)
  return row.kind === 'section'
    ? mine
    : mine.filter((c) => c.rel.startsWith(`${row.rel}/`))
}

const COMMIT_SECTION_LABEL: Record<CommitGroup, string> = {
  incoming: 'Incoming',
  outgoing: 'Outgoing',
}

export function commitRows(
  incoming: readonly UpstreamCommit[],
  outgoing: readonly UpstreamCommit[],
  collapsed: ReadonlySet<string> = new Set()
): ChangeRow[] {
  const rows: ChangeRow[] = []
  const groups: [CommitGroup, readonly UpstreamCommit[]][] = [
    ['incoming', incoming],
    ['outgoing', outgoing],
  ]
  for (const [group, commits] of groups) {
    if (commits.length === 0) {
      continue
    }
    const shut = collapsed.has(foldKey(group, ''))
    rows.push({
      collapsed: shut,
      count: commits.length,
      depth: 0,
      group,
      kind: 'commitSection',
      label: COMMIT_SECTION_LABEL[group],
    })
    if (shut) {
      continue
    }
    for (const commit of commits) {
      rows.push({
        depth: 1,
        group,
        kind: 'commit',
        label: commit.subject,
        oid: commit.oid,
      })
    }
  }
  return rows
}
