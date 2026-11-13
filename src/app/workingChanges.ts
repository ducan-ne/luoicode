import { join, relative } from 'node:path'

import type { Change, ChangeRow } from '../core/changeTree'
import { readFile } from '../core/fs'
import { blobTexts } from '../core/git'
import type { ChangeArea, FileStatus } from '../core/git'
import { createDiffDocument } from './diffDocument'
import type { DiffContent, DiffEntry } from './diffDocument'
import type { Git } from './git'

export const slotKey = (path: string, area: ChangeArea) => `${area}:${path}`

export const rowSlotKey = (row: ChangeRow | undefined): string | null =>
  row?.kind === 'file' ? slotKey(row.change.path, row.change.area) : null

const AREA_BADGE: Record<ChangeArea, string | null> = {
  merge: 'merge',
  staged: 'staged',
  unstaged: null,
}

// FIFO cap on cached text, in UTF-16 code units.
const BLOB_CACHE_CHARS = 64 * 1024 * 1024
// Specs per `cat-file --batch`, so one call's output stays under the subprocess cap.
const PREFETCH_BATCH = 256

export function createWorkingChanges(deps: {
  rootDir: string
  git: Git
  buffer: (path: string) => string | undefined
  reloadKey: () => number
  canStage: () => boolean
}) {
  const { rootDir, git } = deps

  // Keyed `<repo>\0<spec>`; the whole map goes when git moves — a blob is whatever `revision` says.
  const blobs = new Map<string, string | null>()
  let blobChars = 0
  let blobRevision = -1
  const blobKey = (repo: string, spec: string) => `${repo}\0${spec}`
  const freshBlobs = () => {
    if (git.revision() !== blobRevision) {
      blobs.clear()
      blobChars = 0
      blobRevision = git.revision()
    }
  }
  const remember = (repo: string, texts: Map<string, string | null>) => {
    for (const [spec, text] of texts) {
      const key = blobKey(repo, spec)
      blobChars -= blobs.get(key)?.length ?? 0
      blobs.set(key, text)
      blobChars += text?.length ?? 0
    }
    while (blobChars > BLOB_CACHE_CHARS && blobs.size > 0) {
      const [key, text] = blobs.entries().next().value!
      blobs.delete(key)
      blobChars -= text?.length ?? 0
    }
  }
  const blobText = (repo: string, spec: string): string | null => {
    freshBlobs()
    const key = blobKey(repo, spec)
    if (!blobs.has(key)) {
      remember(repo, blobTexts(repo, [spec]))
    }
    return blobs.get(key) ?? null
  }

  // As `git diff` measures it: staged is HEAD against the index, unstaged the index (or HEAD,
  // with nothing staged) against the working tree.
  const sides = (change: Change) => {
    const repo = git.repoFor(change.path)
    if (repo === null) {
      return null
    }
    const rel = relative(repo, change.path)
    const entry = git.statusEntries().get(change.path)
    const staged = Boolean(entry?.staged)
    // A rename's committed side is under its old name; `HEAD:./<new>` is simply missing.
    const committed = `${git.diffBase() ?? 'HEAD'}:./${entry?.source ?? rel}`
    const index = `:./${rel}`
    const old =
      change.status === 'untracked'
        ? null
        : change.area === 'staged' || !staged
          ? committed
          : index
    const now = change.area === 'staged' ? index : null
    return { new: now, old, repo }
  }

  const prefetch = (changes: Change[]) => {
    freshBlobs()
    const wanted = new Map<string, Set<string>>()
    for (const change of changes) {
      const spec = sides(change)
      if (!spec) {
        continue
      }
      const set = wanted.get(spec.repo) ?? new Set<string>()
      for (const one of [spec.old, spec.new]) {
        if (one && !blobs.has(blobKey(spec.repo, one))) {
          set.add(one)
        }
      }
      wanted.set(spec.repo, set)
    }
    for (const [repo, specs] of wanted) {
      const list = [...specs]
      for (let at = 0; at < list.length; at += PREFETCH_BATCH) {
        if (blobChars >= BLOB_CACHE_CHARS) {
          return
        }
        remember(repo, blobTexts(repo, list.slice(at, at + PREFETCH_BATCH)))
      }
    }
  }

  const byKey = new Map<string, Change>()

  const load = (entry: DiffEntry): DiffContent => {
    const change = byKey.get(entry.key)
    if (!change) {
      return { detail: 'No longer changed', kind: 'error' }
    }
    const spec = sides(change)
    const oldText = spec?.old ? (blobText(spec.repo, spec.old) ?? '') : ''
    let newText = ''
    if (change.status !== 'deleted') {
      if (spec?.new) {
        newText = blobText(spec.repo, spec.new) ?? ''
      } else {
        const buffer = deps.buffer(change.path)
        if (buffer === undefined) {
          try {
            newText = readFile(change.path)
          } catch {
            return { kind: 'binary' }
          }
        } else {
          newText = buffer
        }
      }
    }
    return { kind: 'text', newText, oldText }
  }

  const doc = createDiffDocument(load)

  const entryFor = (change: Change): DiffEntry => {
    const repo = git.repoFor(change.path)
    const source = git.statusEntries().get(change.path)?.source
    const stage: DiffEntry['stage'] = deps.canStage()
      ? change.area === 'staged'
        ? 'unstage'
        : 'stage'
      : null
    return {
      badge: AREA_BADGE[change.area],
      key: slotKey(change.path, change.area),
      // The header says `old → new` from this: `source` is repository-relative, `rel` is not.
      oldRel:
        source && repo !== null ? relative(rootDir, join(repo, source)) : null,
      path: change.path,
      rel: relative(rootDir, change.path),
      stage,
      status: change.status as FileStatus,
    }
  }

  // Panel order, but every file: a folded folder's files are not in `rows`.
  const rebuild = () => {
    const changes = git.changes()
    const ordered = (['merge', 'staged', 'unstaged'] as const).flatMap((area) =>
      changes.filter((change) => change.area === area)
    )
    byKey.clear()
    for (const change of ordered) {
      byKey.set(slotKey(change.path, change.area), change)
    }
    prefetch(ordered)
    // Before the new list: it re-reads what was loaded, and the new list loads itself.
    doc.reload()
    doc.setEntries(ordered.map(entryFor))
    doc.setPin(rowSlotKey(git.cursorRow()))
  }

  const change = (key: string) => byKey.get(key) ?? null

  return { change, doc, rebuild }
}

export type WorkingChanges = ReturnType<typeof createWorkingChanges>
