import '../core/assets'
import { ResourceContext, SyntaxStyle, TextAttributes } from '@opentui/core'
import type {
  NativeResourceOwner,
  RGBA,
  StyleDefinition,
  StyleDefinitionInput,
  TreeSitterClient,
} from '@opentui/core'
import {
  isSupportedLanguage,
  LiveTokenizer,
  tokenNames,
} from '@pierre/highlights'

import { mixColors, paintedTheme, syntaxTheme, ui } from '../themes'
import type { ThemeName } from '../themes'
import { filetypeForName, languageFor } from './index'

export { mixColors } from '../themes'

const INDENT_GUIDE = 'indent.guide'

let syntaxStyle: SyntaxStyle | null = null
let styleFor: ThemeName | null = null
let styleOwner: NativeResourceOwner | null = null

// A style is bound to one native context: the renderer's scene, or one of our own without a renderer.
export function setStyleOwner(owner: NativeResourceOwner): void {
  if (owner !== styleOwner) {
    styleOwner = owner
    invalidateSyntaxStyle()
  }
}

const ownerOfStyles = (): NativeResourceOwner => {
  if (!styleOwner || styleOwner.resourceContext.disposed) {
    setStyleOwner(
      new ResourceContext({ objectCapacity: 64, renderCellsMax: 1 })
    )
  }
  return styleOwner!
}

// Cleared with the style table: ids are only valid for the instance they came from.
const styleIdByGroup = new Map<string, number | null>()
let styleById: Map<number, StyleDefinitionInput> | null = null
let definitionById: Map<number, StyleDefinition> | null = null
const overlaidIds = new Map<string, number | null>()

export const DEPRECATED_GROUP = 'luoicode.problem.deprecated'

export const CONFLICT_GROUPS = {
  marker: 'luoicode.conflict.marker',
  ours: 'luoicode.conflict.ours',
  theirs: 'luoicode.conflict.theirs',
} as const

export const FLASH_GROUP = 'luoicode.jump.flash'

export const SEARCH_GROUPS = {
  current: 'luoicode.search.current',
  match: 'luoicode.search.match',
} as const

export const DIFF_GROUPS = {
  added: 'luoicode.diff.added',
  hunk: 'luoicode.diff.hunk',
  meta: 'luoicode.diff.meta',
  removed: 'luoicode.diff.removed',
} as const

// The markdown renderable and its grammar ask for groups no theme lists: the native style table
// does no dotted fallback, so an unregistered `markup.heading.1` paints as plain text, and a table
// cell with no `default` takes TextTable's own white.
function markdownGroups(): Record<string, StyleDefinitionInput> {
  const heading = syntaxTheme['markup.heading'] ?? { bold: true, fg: ui.accent }
  const list = syntaxTheme['markup.list'] ?? { fg: ui.accent }
  return {
    conceal: { fg: ui.faint },
    default: { fg: ui.text },
    'markup.heading.1': heading,
    'markup.heading.2': heading,
    'markup.heading.3': heading,
    'markup.heading.4': heading,
    'markup.heading.5': heading,
    'markup.heading.6': heading,
    'markup.list.checked': list,
    'markup.list.unchecked': list,
    'markup.raw.block': syntaxTheme['markup.raw'] ?? { fg: ui.text },
  }
}

export function getSyntaxStyle(): SyntaxStyle {
  ownerOfStyles()
  const theme = paintedTheme()
  if (!syntaxStyle || styleFor !== theme) {
    styleFor = theme
    styleIdByGroup.clear()
    styleById = null
    definitionById = null
    overlaidIds.clear()
    syntaxStyle = SyntaxStyle.fromStyles(
      {
        ...markdownGroups(),
        ...syntaxTheme,
        [INDENT_GUIDE]: { bg: ui.indentGuide },
        // Background only, no underline: OpenTUI's underline takes the text's own colour.
        'luoicode.problem.error': { bg: mixColors(ui.solidBg, ui.error, 0.16) },
        'luoicode.problem.hint': { bg: mixColors(ui.solidBg, ui.dim, 0.1) },
        'luoicode.problem.info': { bg: mixColors(ui.solidBg, ui.dim, 0.1) },
        'luoicode.problem.unnecessary': {
          fg: mixColors(ui.solidBg, ui.text, 0.4),
        },
        'luoicode.problem.warning': {
          bg: mixColors(ui.solidBg, ui.dirty, 0.13),
        },
        [CONFLICT_GROUPS.ours]: {
          bg: mixColors(ui.solidBg, ui.gitDeleted, 0.14),
        },
        [CONFLICT_GROUPS.theirs]: {
          bg: mixColors(ui.solidBg, ui.gitAdded, 0.14),
        },
        [CONFLICT_GROUPS.marker]: {
          bg: mixColors(ui.solidBg, ui.dirty, 0.18),
          bold: true,
          fg: ui.dirty,
        },
        [FLASH_GROUP]: { bg: mixColors(ui.solidBg, ui.accent, 0.22) },
        [SEARCH_GROUPS.match]: { bg: mixColors(ui.solidBg, ui.dirty, 0.22) },
        [SEARCH_GROUPS.current]: { bg: mixColors(ui.solidBg, ui.dirty, 0.5) },
        [DIFF_GROUPS.added]: {
          bg: mixColors(ui.solidBg, ui.gitAdded, 0.14),
          fg: ui.gitAdded,
        },
        [DIFF_GROUPS.removed]: {
          bg: mixColors(ui.solidBg, ui.gitDeleted, 0.14),
          fg: ui.gitDeleted,
        },
        [DIFF_GROUPS.hunk]: {
          bg: mixColors(ui.solidBg, ui.accent, 0.12),
          fg: ui.accent,
        },
        [DIFF_GROUPS.meta]: { bold: true, fg: ui.dim },
      },
      ownerOfStyles()
    )
    registerStruckThrough(syntaxStyle, DEPRECATED_GROUP)
  }
  return syntaxStyle
}

// `SyntaxStyle.registerStyle` drops STRIKETHROUGH; `getStyle` cannot see a direct registration.
function registerStruckThrough(style: SyntaxStyle, group: string): void {
  const id = struckThroughId(style, group, null)
  if (id !== null && id !== undefined) {
    styleIdByGroup.set(group, id)
  }
}

function struckThroughId(
  style: SyntaxStyle,
  name: string,
  fg: RGBA | null
): number | null {
  try {
    const owner = ownerOfStyles().resourceContext
    return owner.renderLib.contextSyntaxStyleRegister(
      owner.context,
      style._getSceneHandle(owner),
      name,
      { attributes: TextAttributes.STRIKETHROUGH, bg: null, fg }
    )
  } catch {
    return null
  }
}

export function invalidateSyntaxStyle(): void {
  syntaxStyle = null
  styleFor = null
  styleIdByGroup.clear()
  styleById = null
  definitionById = null
  overlaidIds.clear()
}

// A style name may hold anything but this separator; a raw NUL here makes grep and ripgrep
// skip the whole file as binary.
const overlayName = (group: string, base: number) => `${group}\u0000${base}`

// The native buffer replaces a cell's style rather than merging, so the pair is combined up front.
export function styleIdOver(group: string, base: number | null): number | null {
  const plain = styleIdForGroup(group)
  if (
    base === null ||
    base === undefined ||
    plain === null ||
    plain === undefined
  ) {
    return plain
  }
  const key = overlayName(group, base)
  const hit = overlaidIds.get(key)
  if (hit !== undefined) {
    return hit
  }
  const id = registerOverlaid(group, base) ?? plain
  overlaidIds.set(key, id)
  return id
}

function registerOverlaid(group: string, base: number): number | null {
  const ss = getSyntaxStyle()
  const under = definitionForId(base)
  if (!under?.fg) {
    return null
  }
  const name = overlayName(group, base)
  if (group === DEPRECATED_GROUP) {
    return struckThroughId(ss, name, under.fg)
  }
  const over = ss.getStyle(group)
  if (!over || over.fg || !over.bg) {
    return null
  }
  return ss.registerStyle(name, { ...under, bg: over.bg })
}

function definitionForId(id: number): StyleDefinition | undefined {
  const ss = getSyntaxStyle()
  if (!definitionById) {
    definitionById = new Map()
    for (const name of ss.getRegisteredNames()) {
      const at = ss.getStyleId(name)
      const def = ss.getStyle(name)
      if (at !== null && at !== undefined && def) {
        definitionById.set(at, def)
      }
    }
  }
  return definitionById.get(id)
}

export function styleForId(id: number): StyleDefinitionInput | undefined {
  // clears `styleById` on a theme switch
  const ss = getSyntaxStyle()
  if (!styleById) {
    styleById = new Map()
    for (const [group, style] of Object.entries(syntaxTheme)) {
      const at = ss.getStyleId(group)
      if (at !== null && at !== undefined) {
        styleById.set(at, style)
      }
    }
  }
  return styleById.get(id)
}

export function filetypeForPath(path: string): string | undefined {
  // Both separators: luoicode ships for Windows.
  return filetypeForName(
    path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  )
}

const FALLBACK_GROUP: Record<string, string> = {
  attribute: 'property',
  constructor: 'function',
  namespace: 'type',
}

// The renderables ask the native table by name, which walks no dots.
function registeredGroup(group: string): string {
  const ss = getSyntaxStyle()
  for (
    let g = group;
    g.length > 0;
    g = g.slice(0, Math.max(0, g.lastIndexOf('.')))
  ) {
    if (ss.getStyle(g)) {
      return g
    }
    if (!g.includes('.')) {
      const alias = FALLBACK_GROUP[g]
      return alias && ss.getStyle(alias) ? alias : group
    }
  }
  return group
}

// `getStyle`, not `getStyleId`: the native table invents an id for any name it is asked about.
export function styleIdForGroup(group: string): number | null {
  // Before the memo: the table is what drops the memo on a theme switch.
  const ss = getSyntaxStyle()
  const hit = styleIdByGroup.get(group)
  if (hit !== undefined) {
    return hit
  }
  let resolved: number | null = null
  let g = group
  while (g.length > 0) {
    if (ss.getStyle(g)) {
      resolved = ss.getStyleId(g)
      break
    }
    const dot = g.lastIndexOf('.')
    if (dot === -1) {
      const alias = FALLBACK_GROUP[g]
      if (alias && ss.getStyle(alias)) {
        resolved = ss.getStyleId(alias)
      }
      break
    }
    g = g.slice(0, dot)
  }
  styleIdByGroup.set(group, resolved)
  return resolved
}

export interface Segment {
  // Column within the line, not an offset into the document.
  start: number
  end: number
  styleId: number
  // 0-based.
  line: number
}

const specCache = new Map<string, number>()

function specificity(group: string): number {
  let spec = specCache.get(group)
  if (spec === undefined) {
    spec = group.split('.').length
    specCache.set(group, spec)
  }
  return spec
}

function lineStarts(content: string): number[] {
  const starts = [0]
  for (let i = 0; i < content.length; i += 1) {
    if (content.codePointAt(i) === 10) {
      starts.push(i + 1)
    }
  }
  return starts
}

type RawHighlight = readonly [number, number, string]

function indentGuides(content: string, tabSize: number): RawHighlight[] {
  const guides: RawHighlight[] = []
  let offset = 0
  for (const line of content.split('\n')) {
    const indent = line.length - line.trimStart().length
    let spaces = 0
    for (let column = 0; column < indent; column += 1) {
      // OpenTUI already tints a tab's first cell (`tabIndicator`); marking it widens the guide.
      if (line[column] === '\t') {
        spaces = 0
        continue
      }
      if (spaces % tabSize === 0) {
        guides.push([offset + column, offset + column + 1, INDENT_GUIDE])
      }
      spaces += 1
    }
    offset += line.length + 1
  }
  return guides
}

export const STALE = Symbol('stale')

interface Capture {
  start: number
  end: number
  group: string
  // Index into `ordered` — the paint order the per-line buckets would otherwise lose.
  ord: number
}

const WIDE_LINES = 256

// Nothing here may be derived per window: that puts a whole-file floor under painting one line.
export interface Highlighted {
  content: string
  starts: number[]
  // Least-specific first; stable, so tree-sitter's order is the painter's tie-break.
  ordered: Capture[]
  byLine: (Capture[] | undefined)[]
  wide: Capture[]
}

function lineOfOffset(starts: number[], offset: number): number {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2)
    if (starts[mid]! <= offset) {
      low = mid
    } else {
      high = mid - 1
    }
  }
  return low
}

function prepare(
  content: string,
  raw: readonly (readonly [number, number, string, ...unknown[]])[]
): Highlighted {
  // Counting sort: stable, without a string split per comparison.
  const levels: Capture[][] = []
  for (const [start, end, group] of raw) {
    if (end <= start) {
      continue
    }
    const spec = specificity(group)
    ;(levels[spec] ??= []).push({ end, group, ord: 0, start })
  }
  const ordered: Capture[] = []
  for (const level of levels) {
    if (!level) {
      continue
    }
    for (const capture of level) {
      ordered.push(capture)
    }
  }
  const starts = lineStarts(content)
  const byLine: (Capture[] | undefined)[] = Array.from({
    length: starts.length,
  })
  const wide: Capture[] = []
  for (let i = 0; i < ordered.length; i += 1) {
    const h = ordered[i]!
    h.ord = i
    const first = lineOfOffset(starts, h.start)
    const last = lineOfOffset(starts, h.end - 1)
    if (last - first >= WIDE_LINES) {
      wide.push(h)
      continue
    }
    for (let line = first; line <= last; line += 1) {
      ;(byLine[line] ??= []).push(h)
    }
  }
  return { byLine, content, ordered, starts, wide }
}

const PARSE_CACHE_LIMIT = 8
interface ParseEntry {
  filetype: string | undefined
  tabSize: number
  parsed: Highlighted
}
const parseCache = new Map<string, ParseEntry>()

function cachedParse(
  content: string,
  filetype: string | undefined,
  tabSize: number
) {
  const hit = parseCache.get(content)
  if (!hit || hit.filetype !== filetype || hit.tabSize !== tabSize) {
    return null
  }
  return hit.parsed
}

function storeParse(
  content: string,
  filetype: string | undefined,
  tabSize: number,
  parsed: Highlighted
) {
  parseCache.set(content, { filetype, parsed, tabSize })
  while (parseCache.size > PARSE_CACHE_LIMIT) {
    parseCache.delete(parseCache.keys().next().value!)
  }
}

export function lexerFor(filetype: string | undefined): string | null {
  if (!filetype) {
    return null
  }
  const own = languageFor(filetype)?.lexer
  if (own) {
    return own
  }
  // A markdown fence names any language; pierre carries lexers luoicode opens no file in.
  return isSupportedLanguage(filetype) ? filetype : null
}

// Pierre's names where luoicode's themes say them otherwise; null is a token nothing paints.
const PIERRE_GROUP: Record<string, string | null> = {
  background: null,
  emphasis: 'markup.italic',
  'emphasis.strong': 'markup.strong',
  foreground: null,
  link_text: 'markup.link.label',
  link_uri: 'markup.link.url',
  none: null,
  predictive: null,
  primary: null,
  'punctuation.list_marker': 'markup.list',
  'punctuation.markup': 'markup.quote',
  'text.jsx': null,
  'text.literal': 'markup.raw',
  title: 'markup.heading',
}

const GROUPS = tokenNames.map((name) =>
  name in PIERRE_GROUP ? PIERRE_GROUP[name]! : name
)

// Theme options are required, and luoicode paints from the names rather than pierre's colours.
const NO_THEME = { appearance: 'dark', name: 'luoicode', style: {} }

// `packed24` records are `id << 24 | end`.
const PACKED_ID = 2 ** 24

// One per lexer: a new LiveTokenizer instantiates its own wasm, which a page of diffs did thousands of times.
const tokenizers = new Map<string, LiveTokenizer>()

function tokenizerWith(content: string, lexer: string): LiveTokenizer {
  const live = tokenizers.get(lexer)
  if (live) {
    const last = live.lineCount - 1
    try {
      live.applyEdits([
        {
          newText: content,
          range: {
            end: { character: live.getLineLength(last), line: last },
            start: { character: 0, line: 0 },
          },
        },
      ])
      return live
    } catch {
      live.dispose()
    }
  }
  const fresh = new LiveTokenizer({
    code: content,
    lang: lexer,
    theme: NO_THEME,
  } as ConstructorParameters<typeof LiveTokenizer>[0])
  tokenizers.set(lexer, fresh)
  return fresh
}

function tokenize(
  content: string,
  lexer: string,
  starts: number[]
): RawHighlight[] {
  const live = tokenizerWith(content, lexer)
  live.flush()
  const out: RawHighlight[] = []
  for (let line = 0; line < live.lineCount; line += 1) {
    const base = starts[line] ?? content.length
    const { data, format } = live.getLineRecords(line)
    const step = format === 'packed24' ? 1 : 2
    let from = 0
    for (let at = 0; at < data.length; at += step) {
      const [end, id] =
        format === 'packed24'
          ? [data[at]! % PACKED_ID, Math.floor(data[at]! / PACKED_ID)]
          : [data[at]!, data[at + 1]!]
      const group = GROUPS[id]
      if (group && end > from) {
        out.push([base + from, base + end, group])
      }
      from = end
    }
  }
  return out
}

export function computeHighlights(
  content: string,
  filetype: string | undefined,
  tabSize = 2,
  isStale?: () => boolean
): Highlighted | typeof STALE {
  // The probe outranks the cache: a caller that knows the text moved on was promised STALE.
  if (isStale?.()) {
    return STALE
  }
  const cached = cachedParse(content, filetype, tabSize)
  if (cached) {
    return cached
  }
  const lexer = lexerFor(filetype)
  const tokens = lexer ? tokenize(content, lexer, lineStarts(content)) : []
  const parsed = prepare(content, [
    ...tokens,
    ...indentGuides(content, tabSize),
  ])
  storeParse(content, filetype, tabSize, parsed)
  return parsed
}

// Pierre keeps a delimiter inside its token; the rendered view hides it as tree-sitter's conceal did.
const CONCEALED: Record<string, RegExp> = {
  'markup.italic': /^([*_])[\s\S]*\1$/u,
  'markup.raw': /^(`+)[^`][\s\S]*?\1$/u,
  'markup.strong': /^(\*\*|__)[\s\S]*\1$/u,
}

function concealDelimiters(content: string, tokens: RawHighlight[]) {
  const out: (RawHighlight | readonly [number, number, string, object])[] = []
  for (const token of tokens) {
    const [start, end, group] = token
    const delimiter = CONCEALED[group]?.exec(content.slice(start, end))?.[1]
    if (delimiter) {
      const width = delimiter.length
      out.push(
        [start, start + width, 'conceal', { conceal: '' }],
        [start + width, end - width, group],
        [end - width, end, 'conceal', { conceal: '' }]
      )
    } else if (
      group === 'punctuation.bracket' &&
      /^[[\]()]+$/u.test(content.slice(start, end))
    ) {
      out.push([start, end, 'conceal', { conceal: '' }])
    } else {
      out.push(token)
    }
  }
  return out
}

// OpenTUI's `<code>` and `<markdown>` ask a tree-sitter client; this one answers with pierre.
const pierreClient = {
  highlightOnce(content: string, filetype: string) {
    const lexer = lexerFor(filetype)
    if (!lexer) {
      return { highlights: [] }
    }
    const tokens = tokenize(content, lexer, lineStarts(content)).map(
      ([start, end, group]) => [start, end, registeredGroup(group)] as const
    )
    return {
      highlights:
        filetype === 'markdown' ? concealDelimiters(content, tokens) : tokens,
    }
  },
}

// The renderables type the prop as the whole client class; they call `highlightOnce` alone.
export const highlightClient = (): TreeSitterClient =>
  pierreClient as unknown as TreeSitterClient

// Inclusive range; segments are in per-line coordinates.
export function segmentsIn(
  parsed: Highlighted,
  from: number,
  to: number
): Segment[] {
  const { content, starts, byLine, wide } = parsed
  const first = Math.max(0, Math.min(from, starts.length - 1))
  const last = Math.max(first, Math.min(to, starts.length - 1))
  const sliceStart = starts[first]!
  const sliceEnd =
    last + 1 < starts.length ? starts[last + 1]! - 1 : content.length

  const picked: Capture[] = []
  for (const h of wide) {
    if (h.end > sliceStart && h.start < sliceEnd) {
      picked.push(h)
    }
  }
  // A capture sits in every bucket it touches.
  const seen = new Set<Capture>()
  for (let line = first; line <= last; line += 1) {
    const bucket = byLine[line]
    if (!bucket) {
      continue
    }
    for (const h of bucket) {
      if (!seen.has(h)) {
        seen.add(h)
        picked.push(h)
      }
    }
  }
  picked.sort((a, b) => a.ord - b.ord)

  const styleAt = new Int32Array(Math.max(0, sliceEnd - sliceStart)).fill(-1)
  for (const h of picked) {
    const styleId = styleIdForGroup(h.group)
    if (styleId === null || styleId === undefined) {
      continue
    }
    const start = Math.max(h.start, sliceStart)
    const end = Math.min(h.end, sliceEnd)
    for (let i = start; i < end; i += 1) {
      styleAt[i - sliceStart] = styleId
    }
  }

  const segments: Segment[] = []
  let column = 0
  let line = first
  let run: Segment | null = null
  for (let i = sliceStart; i < sliceEnd; i += 1) {
    if (content.codePointAt(i) === 10) {
      run = null
      line += 1
      column = 0
      continue
    }
    const styleId = styleAt[i - sliceStart]!
    if (styleId < 0) {
      run = null
    } else if (run && run.styleId === styleId) {
      run.end = column + 1
    } else {
      run = { end: column + 1, line, start: column, styleId }
      segments.push(run)
    }
    column += 1
  }
  return segments
}
