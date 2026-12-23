// `fetch` is stubbed for the whole file: `core/market.ts` reads the global at call time.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { CONFIG_FILE } from '../src/core/config'
import { loadExtensions, EXTENSIONS_DIR } from '../src/extensions'
import { THEMES } from '../src/themes'
import {
  fixture,
  launch,
  press,
  pressEscape,
  pressTimes,
  runCommand,
  settle,
  untilFrame,
} from './helpers'
import type { Harness } from './helpers'

const paint = (color: string) =>
  Object.fromEntries(Object.keys(THEMES.dark.ui).map((key) => [key, color]))

const theme = (id: string, name: string) => ({
  id,
  name,
  syntax: { keyword: { fg: '#ffc799' } },
  ui: paint('#101010'),
})

const VESPER_EXTENSION = {
  description: 'a dark palette',
  id: 'vesper',
  name: 'Vesper',
  themes: [theme('vesper', 'Vesper')],
  version: '1.1.0',
}

const CATPPUCCIN_EXTENSION = {
  description: 'four flavors',
  icons: [{ file: '·', id: 'catppuccin-icons', name: 'Catppuccin Icons' }],
  id: 'catppuccin',
  name: 'Catppuccin',
  themes: [
    theme('catppuccin-mocha', 'Catppuccin Mocha'),
    theme('catppuccin-latte', 'Catppuccin Latte'),
  ],
  version: '1.0.0',
}

interface Manifest {
  id: string
  name: string
  version: string
  description: string
}
interface Provides {
  themes?: string[]
  icons?: string[]
}

// A catalog row is the manifest's own header plus what it contributes.
const listing = (manifest: Manifest, provides: Provides) => ({
  description: manifest.description,
  id: manifest.id,
  name: manifest.name,
  provides: { icons: [], themes: [], ...provides },
  version: manifest.version,
})

const INDEX = {
  extensions: [
    listing(VESPER_EXTENSION, { themes: ['vesper'] }),
    listing(CATPPUCCIN_EXTENSION, {
      icons: ['catppuccin-icons'],
      themes: ['catppuccin-mocha', 'catppuccin-latte'],
    }),
  ],
}

const realFetch = globalThis.fetch
let requested: string[] = []
let catalog: unknown = INDEX

beforeEach(() => {
  requested = []
  catalog = INDEX
  globalThis.fetch = ((url: string) => {
    requested.push(String(url))
    const manifests: Record<string, unknown> = {
      catppuccin: CATPPUCCIN_EXTENSION,
      vesper: VESPER_EXTENSION,
    }
    const served = Object.entries(manifests).find(([id]) =>
      String(url).endsWith(`${id}/extension.json`)
    )
    const body = String(url).endsWith('index.json')
      ? catalog
      : (served?.[1] ?? null)
    return Promise.resolve(
      body ? Response.json(body) : new Response('no', { status: 404 })
    )
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
  rmSync(EXTENSIONS_DIR, { force: true, recursive: true })
  rmSync(join(process.env.XDG_CACHE_HOME!, 'luoicode', 'market.json'), {
    force: true,
  })
  // The registries are module state; an extension left registered leaks into the next test.
  loadExtensions(process.env.XDG_CONFIG_HOME!)
})

function install(manifest: unknown, id: string) {
  mkdirSync(join(EXTENSIONS_DIR, id), { recursive: true })
  writeFileSync(
    join(EXTENSIONS_DIR, id, 'extension.json'),
    JSON.stringify(manifest)
  )
}

test('an installed extension with a newer version in the market updates itself at startup', async () => {
  install({ ...VESPER_EXTENSION, version: '1.0.0' }, 'vesper')
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  loadExtensions(dir)
  const t = await launch(
    dir,
    { extensionUpdates: true },
    {},
    { checkUpdates: true }
  )

  await untilFrame(t, 'Updated Vesper to 1.1.0')
  expect(
    JSON.parse(
      readFileSync(join(EXTENSIONS_DIR, 'vesper', 'extension.json'), 'utf-8')
    )
  ).toEqual(VESPER_EXTENSION)
})

test('the market is not touched when the setting is off', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(
    dir,
    { extensionUpdates: false },
    {},
    { checkUpdates: true }
  )
  await settle(t, 200)

  expect(requested.filter((url) => url.includes('extensions'))).toEqual([])
})

async function openMarketRow(t: Harness, name: string) {
  await runCommand(t, 'Extensions panel')
  await settle(t)
  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText(name))
  await press(t, (input) => input.pressEnter())
}

test('the extensions page lists the market and installs from it', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, { extensionUpdates: true }, { height: 40 })

  await runCommand(t, 'Check for extension updates')
  await untilFrame(t, 'Extension market: 2 extensions')

  await openMarketRow(t, 'dark palette')
  await untilFrame(t, 'Extension available')
  await settle(t)
  t.mockInput.pressEnter()
  await untilFrame(t, 'Installed Vesper 1.1.0')
})

test('the panel lists the whole market, not only what was searched for', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, { extensionUpdates: true }, { height: 40 })

  await runCommand(t, 'Check for extension updates')
  await untilFrame(t, 'Extension market: 2 extensions')

  await runCommand(t, 'Extensions panel')
  await settle(t)
  const idle = t.captureCharFrame()
  expect(idle).toContain('INSTALLED')
  expect(idle).toContain('AVAILABLE')
  expect(idle).toContain('Vesper')
  expect(idle).toContain('Catppuccin')

  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText('dark palette'))
  const searched = t.captureCharFrame()
  expect(searched).toContain('AVAILABLE')
  expect(searched).toContain('Vesper')

  await pressEscape(t)
  expect(t.captureCharFrame()).toContain('AVAILABLE')
})
test('opening the panel refetches a catalog the cache still calls fresh', async () => {
  const cache = join(process.env.XDG_CACHE_HOME!, 'luoicode', 'market.json')
  mkdirSync(join(cache, '..'), { recursive: true })
  writeFileSync(cache, JSON.stringify({ at: Date.now(), extensions: [] }))

  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, { extensionUpdates: false }, { height: 40 })
  await settle(t)
  expect(requested).toEqual([])

  await runCommand(t, 'Extensions panel')
  await untilFrame(t, 'AVAILABLE')
  expect(t.captureCharFrame()).toContain('Vesper')
  expect(requested.filter((url) => url.endsWith('index.json'))).toHaveLength(1)

  await runCommand(t, 'Extensions panel')
  await runCommand(t, 'Extensions panel')
  await settle(t)
  expect(requested.filter((url) => url.endsWith('index.json'))).toHaveLength(1)
})

test('a search that matches most of a big market says what it left out', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, { extensionUpdates: true }, { height: 40 })
  catalog = {
    extensions: Array.from({ length: 120 }, (_, at) => ({
      description: 'a palette pack',
      id: `pack${at}`,
      name: `Pack ${at}`,
      provides: { icons: [], themes: [`x${at}`] },
      version: '1.0.0',
    })),
  }

  await runCommand(t, 'Check for extension updates')
  await untilFrame(t, 'Extension market: 120 extensions')
  await runCommand(t, 'Extensions panel')
  await settle(t)
  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText('pack'))

  const frame = t.captureCharFrame()
  expect(frame).toContain('AVAILABLE')
  expect(frame).toContain('Pack 0')
  await pressTimes(t, 60, (input) => input.pressArrow('down'))
  expect(t.captureCharFrame()).toContain('+70 more matches')
})

test('the search answers a kind, not only a name', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, { extensionUpdates: true }, { height: 40 })
  catalog = {
    extensions: [
      {
        categories: ['icons'],
        description: 'glyphs',
        id: 'seti',
        name: 'Seti',
        provides: { icons: ['seti'], themes: [] },
        version: '1.1.0',
      },
      {
        categories: ['theme'],
        description: 'a palette',
        id: 'dracula',
        name: 'Dracula',
        provides: { icons: [], themes: ['dracula'] },
        version: '1.0.0',
      },
    ],
  }
  await runCommand(t, 'Check for extension updates')
  await untilFrame(t, 'Extension market: 2 extensions')
  await runCommand(t, 'Extensions panel')
  await settle(t)

  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText('theme'))
  const themes = t.captureCharFrame()
  expect(themes).toContain('Dracula')
  expect(themes).not.toContain('Seti')

  await pressEscape(t)
  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText('icons'))
  const icons = t.captureCharFrame()
  expect(icons).toContain('Seti')
  expect(icons).not.toContain('Dracula')
})

test('a kind search reaches what is installed too', async () => {
  install(VESPER_EXTENSION, 'vesper')
  install(
    { ...CATPPUCCIN_EXTENSION, id: 'glyphs', name: 'Glyphs', themes: [] },
    'glyphs'
  )
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  loadExtensions(dir)
  const t = await launch(dir, {}, { height: 40 })
  await runCommand(t, 'Extensions panel')
  await settle(t)

  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText('icons'))
  const frame = t.captureCharFrame()
  expect(frame).toContain('Glyphs')
  expect(frame).not.toContain('Vesper')
})

test('a theme extension offers to activate what it brought', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, { extensionUpdates: true }, { height: 40 })

  await runCommand(t, 'Check for extension updates')
  await untilFrame(t, 'Extension market: 2 extensions')
  await openMarketRow(t, 'Vesper')
  await untilFrame(t, 'Extension available')
  await settle(t)
  t.mockInput.pressEnter()

  await untilFrame(t, 'Extension installed')
  expect(t.captureCharFrame()).toContain('Use the Vesper theme?')
  await settle(t)
  t.mockInput.pressEnter()

  await untilFrame(t, 'Theme: Vesper')
  expect(JSON.parse(readFileSync(CONFIG_FILE, 'utf-8')).theme).toBe('vesper')
})

test('several appearances are a choice, and declining changes nothing', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, { extensionUpdates: true }, { height: 40 })

  await runCommand(t, 'Check for extension updates')
  await untilFrame(t, 'Extension market: 2 extensions')
  await openMarketRow(t, 'Catppuccin')
  await untilFrame(t, 'Extension available')
  await settle(t)
  t.mockInput.pressEnter()

  await untilFrame(t, 'Extension installed')
  const frame = t.captureCharFrame()
  expect(frame).toContain('Catppuccin Mocha theme')
  expect(frame).toContain('Catppuccin Icons file icons')

  await pressEscape(t)
  await settle(t)
  expect(t.captureCharFrame()).not.toContain('Extension installed')
  expect(JSON.parse(readFileSync(CONFIG_FILE, 'utf-8')).theme).not.toBe(
    'catppuccin-mocha'
  )
})
