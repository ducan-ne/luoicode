import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'

import { isId, parseManifest } from '../extensions/manifest'
import { CATEGORIES } from '../extensions/types'
import type { Extension, ExtensionCategory } from '../extensions/types'
// Never import `../extensions` here: it reads `core/config`, which reads MARKET_URL from this file.
import { errorMessage } from './errors'

// A manifest URL is always `<registry><id>/extension.json`: the index carries ids, nothing fetchable.
export const MARKET_URL =
  'https://raw.githubusercontent.com/ducan-ne/luoicode/main/extensions/'

const TIMEOUT_MS = 2500

const MAX_MANIFEST_BYTES = 512 * 1024

const CATALOG_MAX_AGE_MS = 30 * 60 * 1000

export interface MarketEntry {
  id: string
  name: string
  version: string
  description: string
  provides: {
    themes: string[]
    icons: string[]
  }
  categories: ExtensionCategory[]
}

export interface CachedCatalog {
  at: number
  extensions: MarketEntry[]
}

const CACHE_FILE = join(
  process.env.XDG_CACHE_HOME ?? join(os.homedir(), '.cache'),
  'luoicode',
  'market.json'
)

export function entryFor(extension: Extension): MarketEntry {
  return {
    categories: extension.categories,
    description: extension.description,
    id: extension.id,
    name: extension.name,
    provides: {
      icons: extension.icons.map((theme) => theme.id),
      themes: extension.themes.map((entry) => entry.id),
    },
    version: extension.version,
  }
}

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)

const ids = (raw: unknown): string[] =>
  Array.isArray(raw)
    ? raw.filter((entry) => typeof entry === 'string' && entry)
    : []

function parseEntry(raw: unknown): MarketEntry | null {
  if (!isRecord(raw)) {
    return null
  }
  const { id, name, version, description } = raw
  // The id names a directory in the registry and a folder on disk, and `removeFromDisk` deletes
  // that folder: the install-side check is the one to hold a catalog row to, `..` included.
  if (!isId(id)) {
    return null
  }
  if (typeof version !== 'string' || !version) {
    return null
  }
  const provides = isRecord(raw.provides) ? raw.provides : {}
  return {
    categories: ids(raw.categories).filter((word): word is ExtensionCategory =>
      (CATEGORIES as string[]).includes(word)
    ),
    description: typeof description === 'string' ? description : '',
    id,
    name: typeof name === 'string' && name ? name : id,
    provides: {
      icons: ids(provides.icons),
      themes: ids(provides.themes),
    },
    version,
  }
}

export function parseCatalog(raw: unknown): MarketEntry[] {
  const list =
    isRecord(raw) && Array.isArray(raw.extensions) ? raw.extensions : []
  return list.map(parseEntry).filter((entry) => entry !== null)
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

async function get(url: string, fetcher: Fetcher): Promise<string | null> {
  try {
    const res = await fetcher(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      return null
    }
    const text = await res.text()
    return text.length > MAX_MANIFEST_BYTES ? null : text
  } catch {
    return null
  }
}

const dir = (registry: string): string =>
  registry.endsWith('/') ? registry : `${registry}/`

export async function fetchCatalog(
  registry = MARKET_URL,
  fetcher: Fetcher = fetch
): Promise<MarketEntry[] | null> {
  const body = await get(`${dir(registry)}index.json`, fetcher)
  if (body === null) {
    return null
  }
  try {
    return parseCatalog(JSON.parse(body))
  } catch {
    return null
  }
}

export function readCachedCatalog(file = CACHE_FILE): CachedCatalog | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(file, 'utf-8'))
    if (!isRecord(raw) || typeof raw.at !== 'number') {
      return null
    }
    return { at: raw.at, extensions: parseCatalog(raw) }
  } catch {
    return null
  }
}

export function writeCachedCatalog(
  extensions: MarketEntry[],
  at: number,
  file = CACHE_FILE
): void {
  try {
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, JSON.stringify({ at, extensions }))
  } catch {
    // best-effort
  }
}

export const isStale = (cached: CachedCatalog | null, now: number): boolean =>
  !cached || now - cached.at > CATALOG_MAX_AGE_MS

const extensionDir = (id: string, root: string): string => join(root, id)

export type Fetched =
  | { ok: true; extension: Extension; body: string }
  | { ok: false; error: string }

export async function fetchExtension(
  id: string,
  options: { registry?: string; fetcher?: Fetcher } = {}
): Promise<Fetched> {
  const { registry = MARKET_URL, fetcher = fetch } = options
  const source = `${dir(registry)}${id}/extension.json`
  const body = await get(source, fetcher)
  if (body === null) {
    return { error: `could not fetch ${source}`, ok: false }
  }
  let raw: unknown
  try {
    raw = JSON.parse(body)
  } catch (error) {
    const reason = errorMessage(error)
    return { error: `${id} is not valid JSON: ${reason}`, ok: false }
  }
  const { extension, problems } = parseManifest(raw, source)
  // Validated before anything is written: luoicode never stores a manifest it would reject at load.
  if (!extension || problems.length > 0) {
    return {
      error:
        problems[0]?.reason ?? `${id} is not an extension luoicode can use`,
      ok: false,
    }
  }
  // The id decides the folder: one naming itself otherwise installs where luoicode cannot find it.
  if (extension.id !== id) {
    return { error: `${id} declares itself "${extension.id}"`, ok: false }
  }
  return { body, extension, ok: true }
}

export function writeExtension(
  id: string,
  fetched: Fetched & { ok: true },
  root: string
): string | null {
  const folder = extensionDir(id, root)
  try {
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'extension.json'), fetched.body)
    return null
  } catch (error) {
    return errorMessage(error)
  }
}

export function removeFromDisk(id: string, root: string): string | null {
  try {
    rmSync(extensionDir(id, root), { force: true, recursive: true })
    return null
  } catch (error) {
    return errorMessage(error)
  }
}

export function updatesFor(
  installed: { id: string; version: string }[],
  catalog: MarketEntry[],
  newer: (latest: string, current: string) => boolean
): { entry: MarketEntry; current: string }[] {
  const have = new Map(
    installed.map((extension) => [extension.id, extension.version])
  )
  const updates: { entry: MarketEntry; current: string }[] = []
  for (const entry of catalog) {
    const current = have.get(entry.id)
    if (current !== undefined && newer(entry.version, current)) {
      updates.push({ current, entry })
    }
  }
  return updates
}
