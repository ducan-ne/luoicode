import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  fetchCatalog,
  fetchExtension,
  isStale,
  MARKET_URL,
  parseCatalog,
  readCachedCatalog,
  removeFromDisk,
  updatesFor,
  writeCachedCatalog,
  writeExtension,
} from '../src/core/market'
import type { Fetcher, MarketEntry } from '../src/core/market'
import { isNewer } from '../src/core/update'
import { loadExtensions } from '../src/extensions'
import { themeFor } from '../src/themes'
import { tempDir } from './temp'

const REGISTRY = 'https://example.test/extensions/'

const MANIFEST = {
  description: 'a deep blue palette',
  id: 'ocean',
  name: 'Ocean',
  themes: [
    {
      id: 'ocean',
      name: 'Ocean',
      syntax: {},
      ui: Object.fromEntries(
        Object.keys(themeFor('dark').ui).map((key) => [key, '#123456'])
      ),
    },
  ],
  version: '1.2.0',
}

const INDEX = {
  extensions: [
    {
      categories: ['theme'],
      description: 'a deep blue palette',
      id: 'ocean',
      name: 'Ocean',
      provides: { icons: [], themes: ['ocean'] },
      version: '1.2.0',
    },
  ],
}

const serving = (
  bodies: Record<string, unknown>,
  seen: string[] = []
): Fetcher =>
  ((url) => {
    seen.push(url)
    const body = bodies[url]
    return Promise.resolve(
      body === undefined
        ? new Response('nope', { status: 404 })
        : new Response(typeof body === 'string' ? body : JSON.stringify(body))
    )
  }) as Fetcher

const temp = (name: string) => tempDir(`luoicode-${name}-`)

test('a malformed catalog row is dropped, not fatal', () => {
  const parsed = parseCatalog({
    extensions: [
      { id: 'ok', version: '1.0.0' },
      { id: 'no version' },
      { id: 'sp ace', version: '1.0.0' },
      'not an object',
    ],
  })
  expect(parsed.map((entry) => entry.id)).toEqual(['ok'])
  expect(parsed[0]).toEqual({
    categories: [],
    description: '',
    id: 'ok',
    name: 'ok',
    provides: { icons: [], themes: [] },
    version: '1.0.0',
  })
})

test('the catalog is read from the registry directory', async () => {
  const seen: string[] = []
  const catalog = await fetchCatalog(
    REGISTRY,
    serving({ [`${REGISTRY}index.json`]: INDEX }, seen)
  )
  expect(seen).toEqual([`${REGISTRY}index.json`])
  expect(catalog?.map((entry) => entry.id)).toEqual(['ocean'])
})

test('a registry that answers with nothing usable leaves no catalog', async () => {
  expect(await fetchCatalog(REGISTRY, serving({}))).toBeNull()
  expect(
    await fetchCatalog(
      REGISTRY,
      serving({ [`${REGISTRY}index.json`]: '{ not json' })
    )
  ).toBeNull()
})

test("luoicode's own registry is the default, and it is https", () => {
  expect(MARKET_URL.startsWith('https://')).toBe(true)
  expect(MARKET_URL.endsWith('/')).toBe(true)
})

test('a manifest is fetched from <registry><id>/extension.json and validated', async () => {
  const seen: string[] = []
  const result = await fetchExtension('ocean', {
    fetcher: serving({ [`${REGISTRY}ocean/extension.json`]: MANIFEST }, seen),
    registry: REGISTRY,
  })
  expect(seen).toEqual([`${REGISTRY}ocean/extension.json`])
  expect(result.ok && result.extension.themes[0]?.id).toBe('ocean')
})

test('a manifest luoicode would reject is refused before anything is written', async () => {
  for (const body of [
    { id: 'ocean' },
    { ...MANIFEST, id: 'other' },
    {
      id: 'ocean',
      languageServers: [{ command: ['x'], filetypes: ['nim'], id: 'nim' }],
    },
    'not json at all',
  ]) {
    const result = await fetchExtension('ocean', {
      fetcher: serving({ [`${REGISTRY}ocean/extension.json`]: body }),
      registry: REGISTRY,
    })
    expect(result.ok).toBe(false)
  }
})

async function fetchedOk(manifest: unknown, id = 'ocean') {
  const result = await fetchExtension(id, {
    fetcher: serving({ [`${REGISTRY}${id}/extension.json`]: manifest }),
    registry: REGISTRY,
  })
  if (!result.ok) {
    throw new Error(result.error)
  }
  return result
}

test('a fetched manifest is written where loadExtensions finds it', async () => {
  const root = temp('extensions')
  const project = temp('project')
  expect(writeExtension('ocean', await fetchedOk(MANIFEST), root)).toBeNull()
  expect(
    JSON.parse(readFileSync(join(root, 'ocean', 'extension.json'), 'utf-8'))
  ).toEqual(MANIFEST)

  const load = loadExtensions(project, [], root)
  expect(load.problems).toEqual([])
  expect(load.extensions.map((extension) => extension.id)).toEqual(['ocean'])

  expect(removeFromDisk('ocean', root)).toBeNull()
  expect(existsSync(join(root, 'ocean'))).toBe(false)
  expect(removeFromDisk('ocean', root)).toBeNull()
})

test('the cache survives a round trip and knows when it is old', () => {
  const file = join(temp('cache'), 'market.json')
  expect(readCachedCatalog(file)).toBeNull()
  expect(isStale(null, 1000)).toBe(true)

  writeCachedCatalog(INDEX.extensions as MarketEntry[], 1000, file)
  const cached = readCachedCatalog(file)
  expect(cached?.extensions.map((entry) => entry.id)).toEqual(['ocean'])
  expect(isStale(cached, 1000 + 60_000)).toBe(false)
  expect(isStale(cached, 1000 + 31 * 60 * 1000)).toBe(true)
})

test('only an installed extension with a lower version is an update', () => {
  const catalog = INDEX.extensions as MarketEntry[]
  expect(
    updatesFor([{ id: 'ocean', version: '1.1.0' }], catalog, isNewer)
  ).toHaveLength(1)
  expect(
    updatesFor([{ id: 'ocean', version: '1.2.0' }], catalog, isNewer)
  ).toEqual([])
  expect(
    updatesFor([{ id: 'ocean', version: '2.0.0' }], catalog, isNewer)
  ).toEqual([])
  expect(updatesFor([], catalog, isNewer)).toEqual([])
})
