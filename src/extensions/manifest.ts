import type { StyleDefinitionInput } from '@opentui/core'

import { countList } from '../core/text'
import type { IconEntry, IconTheme } from '../icons'
import { THEMES } from '../themes'
import type { Theme, ThemeUi } from '../themes'
import type { Extension, ExtensionCategory, ExtensionProblem } from './types'

const UI_KEYS = Object.keys(THEMES.dark.ui) as (keyof ThemeUi)[]

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)

const text = (raw: unknown): string | null =>
  typeof raw === 'string' && raw ? raw : null

const isColor = (raw: unknown): raw is string =>
  typeof raw === 'string' && /^#[0-9a-f]{6}$/iu.test(raw)

// Ids name files and config keys: held to what a file name may be. The leading character may not
// be a dot, or `".."` is a directory an install writes to and an uninstall recursively deletes.
export const isId = (raw: unknown): raw is string =>
  typeof raw === 'string' && /^[\w-][\w.-]*$/u.test(raw)

function parseTheme(
  raw: unknown,
  fail: (reason: string) => void
): { id: string; theme: Theme } | null {
  if (!isRecord(raw)) {
    fail('a theme must be an object')
    return null
  }
  const { id } = raw
  if (!isId(id)) {
    fail(`theme id ${JSON.stringify(raw.id)} is not a name`)
    return null
  }
  if (!isRecord(raw.ui)) {
    fail(`theme "${id}" has no ui colors`)
    return null
  }
  const ui = {} as ThemeUi
  for (const key of UI_KEYS) {
    const color = raw.ui[key]
    if (!isColor(color)) {
      fail(`theme "${id}" needs a #rrggbb ${key}`)
      return null
    }
    ui[key] = color
  }
  if (!isRecord(raw.syntax)) {
    fail(`theme "${id}" has no syntax groups`)
    return null
  }
  const syntax: Theme['syntax'] = {}
  for (const [group, style] of Object.entries(raw.syntax)) {
    if (!isRecord(style)) {
      fail(`theme "${id}": syntax group "${group}" is not an object`)
      continue
    }
    const parsed: StyleDefinitionInput = {}
    if (isColor(style.fg)) {
      parsed.fg = style.fg
    }
    if (isColor(style.bg)) {
      parsed.bg = style.bg
    }
    if (typeof style.bold === 'boolean') {
      parsed.bold = style.bold
    }
    if (typeof style.italic === 'boolean') {
      parsed.italic = style.italic
    }
    if (typeof style.underline === 'boolean') {
      parsed.underline = style.underline
    }
    if (typeof style.dim === 'boolean') {
      parsed.dim = style.dim
    }
    syntax[group] = parsed
  }
  return { id, theme: { name: text(raw.name) ?? id, syntax, ui } }
}

// Stops short of U+F0000: Nerd Fonts put one-cell Material icons at U+F0001 and up.
// The East Asian Wide ranges plus the emoji-presentation symbols: any of them draws two cells,
// and one in a tree row shifts every name after it.
const WIDE =
  /[\u1100-\u115F\u231A-\u231B\u2329-\u232A\u23E9-\u23EC\u23F0\u23F3\u25FD-\u25FE\u2614-\u2615\u2648-\u2653\u267F\u2693\u26A1\u26AA-\u26AB\u26BD-\u26BE\u26C4-\u26C5\u26CE\u26D4\u26EA\u26F2-\u26F3\u26F5\u26FA\u26FD\u2705\u270A-\u270B\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u2B1B-\u2B1C\u2B50\u2B55\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]|[\u{1F000}-\u{EFFFF}]/u

function parseIcon(raw: unknown): IconEntry | null {
  const glyph = typeof raw === 'string' ? raw : isRecord(raw) ? raw.glyph : null
  if (typeof glyph !== 'string') {
    return null
  }
  if ([...glyph].length !== 1 || WIDE.test(glyph)) {
    return null
  }
  const color = isRecord(raw) && isColor(raw.color) ? raw.color : undefined
  return color ? { color, glyph } : { glyph }
}

interface IconDefinition {
  icon: IconEntry
  open?: IconEntry
}

function parseDefinitions(raw: unknown): Record<string, IconDefinition> {
  const map: Record<string, IconDefinition> = {}
  if (!isRecord(raw)) {
    return map
  }
  for (const [name, value] of Object.entries(raw)) {
    const icon = parseIcon(value)
    if (!icon) {
      continue
    }
    const open = isRecord(value)
      ? parseIcon({ ...value, glyph: value.open })
      : null
    map[name] = open ? { icon, open } : { icon }
  }
  return map
}

// A glyph is one character and a definition name is not, so the two never collide.
const resolveIcon = (
  value: unknown,
  definitions: Record<string, IconDefinition>
): IconEntry | null =>
  parseIcon(value) ??
  (typeof value === 'string' ? (definitions[value]?.icon ?? null) : null)

function parseIconMap(
  raw: unknown,
  definitions: Record<string, IconDefinition>,
  key: (name: string) => string
): Record<string, IconEntry> {
  const map: Record<string, IconEntry> = {}
  if (!isRecord(raw)) {
    return map
  }
  for (const [name, value] of Object.entries(raw)) {
    const icon = resolveIcon(value, definitions)
    if (icon) {
      map[key(name)] = icon
    }
  }
  return map
}

const wholeName = (name: string): string => name.toLowerCase()

const extensionName = (name: string): string =>
  name.toLowerCase().replace(/^\./u, '')

const FALLBACK: Record<'file' | 'folder' | 'folderOpen', IconEntry> = {
  file: { glyph: '·' },
  folder: { glyph: '▸' },
  folderOpen: { glyph: '▾' },
}

function parseIconTheme(
  raw: unknown,
  fail: (reason: string) => void
): IconTheme | null {
  if (!isRecord(raw)) {
    fail('an icon theme must be an object')
    return null
  }
  const { id } = raw
  if (!isId(id)) {
    fail(`icon theme id ${JSON.stringify(raw.id)} is not a name`)
    return null
  }
  const definitions = parseDefinitions(raw.definitions)
  const folders = parseIconMap(raw.folders, definitions, wholeName)
  const foldersOpen = parseIconMap(raw.foldersOpen, definitions, wholeName)
  // A folder's open form comes from the definition it names, so a name is listed once.
  if (isRecord(raw.folders)) {
    for (const [name, value] of Object.entries(raw.folders)) {
      const open =
        typeof value === 'string' ? definitions[value]?.open : undefined
      const key = wholeName(name)
      if (open && !(key in foldersOpen)) {
        foldersOpen[key] = open
      }
    }
  }
  return {
    extensions: parseIconMap(raw.extensions, definitions, extensionName),
    file: resolveIcon(raw.file, definitions) ?? FALLBACK.file,
    folder: resolveIcon(raw.folder, definitions) ?? FALLBACK.folder,
    folderOpen:
      resolveIcon(raw.folderOpen, definitions) ??
      resolveIcon(raw.folder, definitions) ??
      FALLBACK.folderOpen,
    folders,
    foldersOpen,
    id,
    name: text(raw.name) ?? id,
    names: parseIconMap(raw.names, definitions, wholeName),
    patchedFont: raw.patchedFont === true,
    views: parseIconMap(raw.views, definitions, wholeName),
  }
}

export function parseManifest(
  raw: unknown,
  source: string
): { extension: Extension | null; problems: ExtensionProblem[] } {
  const problems: ExtensionProblem[] = []
  const fail = (reason: string) => {
    problems.push({ reason, source })
  }
  if (!isRecord(raw)) {
    fail('not a JSON object')
    return { extension: null, problems }
  }
  const { id } = raw
  if (!isId(id)) {
    fail(`id ${JSON.stringify(raw.id)} is missing, or is not a name`)
    return { extension: null, problems }
  }
  const list = (value: unknown) => (Array.isArray(value) ? value : [])
  const themes = list(raw.themes)
    .map((entry) => parseTheme(entry, fail))
    .filter((entry) => entry !== null)
  const icons = list(raw.icons)
    .map((entry) => parseIconTheme(entry, fail))
    .filter((entry) => entry !== null)
  if (themes.length === 0 && icons.length === 0) {
    fail(`"${id}" contributes nothing luoicode can use`)
  }
  return {
    extension: {
      categories: categoriesOf({ icons, themes }),
      description: text(raw.description) ?? '',
      disabled: false,
      icons,
      id,
      name: text(raw.name) ?? id,
      source,
      themes,
      version: text(raw.version) ?? '0.0.0',
    },
    problems,
  }
}

function categoriesOf(parts: {
  themes: unknown[]
  icons: unknown[]
}): ExtensionCategory[] {
  const found: ExtensionCategory[] = []
  if (parts.themes.length > 0) {
    found.push('theme')
  }
  if (parts.icons.length > 0) {
    found.push('icons')
  }
  return found
}

export function contributionSummary(extension: Extension): string {
  return countList([
    [extension.themes.length, 'theme'],
    [extension.icons.length, 'icon theme'],
  ])
}
