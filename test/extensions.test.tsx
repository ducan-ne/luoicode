import { afterEach, expect, test } from 'bun:test'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

import { MARKET_DIR } from '../scripts/extensions'
import {
  CONFIG_FILE,
  DEFAULTS,
  loadConfig,
  parsePartial,
  PROJECT_CONFIG_DIR,
  projectConfigFile,
  readDisabledExtensions,
} from '../src/core/config'
import {
  loadExtensions,
  parseManifest,
  EXTENSIONS_DIR,
  projectExtensionsDir,
} from '../src/extensions'
import { iconFor, isIconThemeName, viewIcon } from '../src/icons'
import { isThemeName, themeFor, themeNames } from '../src/themes'
import {
  fixture,
  launch,
  openPalette,
  press,
  pressEscape,
  runCommand,
  settle,
  until,
  untilFrame,
} from './helpers'

const themeColors = (color: string) =>
  Object.fromEntries(
    Object.keys(themeFor('dark').ui).map((key) => [key, color])
  )

const MANIFEST = {
  icons: [
    {
      extensions: { ts: { color: '#3178c6', glyph: '▲' } },
      file: '■',
      folder: '□',
      id: 'blocks',
      name: 'Blocks',
    },
  ],
  id: 'pack',
  name: 'Test Pack',
  themes: [
    {
      id: 'neon',
      name: 'Neon',
      syntax: { keyword: { bold: true, fg: '#ff00ff' } },
      ui: themeColors('#123456'),
    },
  ],
  version: '2.1.0',
}

function install(manifest: unknown, id = 'pack') {
  const dir = join(EXTENSIONS_DIR, id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'extension.json'), JSON.stringify(manifest))
  return dir
}

afterEach(() => {
  rmSync(EXTENSIONS_DIR, { force: true, recursive: true })
  // The registries are module state; an extension left registered leaks into the next test.
  loadExtensions(process.env.XDG_CONFIG_HOME!)
})

test('an appearance manifest contributes a theme and an icon theme', () => {
  install(MANIFEST)
  const { extensions, problems } = loadExtensions(fixture({}))

  expect(problems).toEqual([])
  expect(
    extensions.map((extension) => `${extension.name} ${extension.version}`)
  ).toEqual(['Test Pack 2.1.0'])

  expect(isThemeName('neon')).toBe(true)
  expect(themeNames()).toContain('neon')
  expect(themeFor('neon').ui.bg).toBe('#123456')
  expect(themeFor('neon').syntax.keyword).toEqual({ bold: true, fg: '#ff00ff' })

  expect(isIconThemeName('blocks')).toBe(true)
  expect(iconFor('blocks', { isDir: false, name: 'a.ts' })).toEqual({
    color: '#3178c6',
    glyph: '▲',
  })
  expect(iconFor('blocks', { isDir: false, name: 'notes.txt' })?.glyph).toBe(
    '■'
  )
  expect(iconFor('blocks', { isDir: true, name: 'src' })?.glyph).toBe('□')
})

test('what an extension is comes from what it contributes, never from a field', () => {
  const appearance = parseManifest(
    { ...MANIFEST, categories: ['lsp'] },
    '/p.json'
  )
  expect(appearance.extension?.categories).toEqual(['theme', 'icons'])

  expect(
    parseManifest({ ...MANIFEST, themes: [] }, '/i.json').extension?.categories
  ).toEqual(['icons'])
})

test('a manifest of languages and servers contributes nothing luoicode can use', () => {
  const { extension, problems } = parseManifest(
    {
      id: 'nim',
      languageServers: [
        { command: ['nimlangserver'], filetypes: ['nim'], id: 'nim' },
      ],
      languages: [{ extensions: ['.nim'], id: 'nim' }],
    },
    '/l.json'
  )
  expect(extension?.categories).toEqual([])
  expect(problems[0]?.reason).toContain('contributes nothing luoicode can use')
})

test('a project carries its own extensions', () => {
  const dir = fixture({})
  mkdirSync(projectExtensionsDir(dir), { recursive: true })
  writeFileSync(
    join(projectExtensionsDir(dir), 'local.json'),
    JSON.stringify(MANIFEST)
  )

  expect(loadExtensions(dir).extensions).toHaveLength(1)
  expect(isThemeName('neon')).toBe(true)
})

test('a disabled extension is listed but registers nothing', () => {
  install(MANIFEST)
  const { extensions: found } = loadExtensions(fixture({}), ['pack'])
  expect(found.map((extension) => extension.disabled)).toEqual([true])
  expect(isThemeName('neon')).toBe(false)
})

test('reloading drops what an uninstalled extension contributed', () => {
  const dir = install(MANIFEST)
  const project = fixture({})
  loadExtensions(project)
  expect(isThemeName('neon')).toBe(true)

  rmSync(dir, { force: true, recursive: true })
  loadExtensions(project)
  expect(isThemeName('neon')).toBe(false)
  expect(themeNames()).not.toContain('neon')
})

test('an extension may register over a shipped id, and dropping it puts that back', () => {
  install({
    icons: [{ file: '#', id: 'unicode', name: 'Mine' }],
    id: 'over',
    themes: [
      { id: 'dark', name: 'My Dark', syntax: {}, ui: themeColors('#010203') },
    ],
  })
  const project = fixture({})
  loadExtensions(project)
  expect(themeFor('dark').ui.bg).toBe('#010203')
  expect(iconFor('unicode', { isDir: false, name: 'a.ts' })?.glyph).toBe('#')

  rmSync(EXTENSIONS_DIR, { force: true, recursive: true })
  loadExtensions(project)
  expect(themeFor('dark').name).toBe('GitHub Dark')
  expect(themeNames()).toContain('dark')
  expect(iconFor('unicode', { isDir: false, name: 'a.ts' })?.glyph).toBe('◆')
})

test('an icon map points at definitions, and a folder gets its open form', () => {
  const { extension, problems } = parseManifest(
    {
      icons: [
        {
          definitions: {
            'folder-src': { color: '#4caf50', glyph: '◈', open: '◇' },
            typescript: { color: '#3178c6', glyph: '◆' },
          },
          extensions: { '.tsx': 'typescript', ts: 'typescript' },
          folders: { src: 'folder-src' },
          id: 'named',
          names: { '.gitignore': 'typescript' },
        },
      ],
      id: 'defs',
    },
    '/extensions/defs/extension.json'
  )
  expect(problems).toEqual([])
  const icons = extension!.icons[0]!
  expect(icons.extensions).toEqual({
    ts: { color: '#3178c6', glyph: '◆' },
    tsx: { color: '#3178c6', glyph: '◆' },
  })
  expect(icons.names['.gitignore']?.glyph).toBe('◆')
  expect(icons.folders.src?.glyph).toBe('◈')
  expect(icons.foldersOpen.src).toEqual({ color: '#4caf50', glyph: '◇' })
})

test('a named folder is found however the project spelled it', () => {
  install({
    icons: [
      {
        definitions: { 'folder-github': { glyph: '◉', open: '◎' } },
        folder: '□',
        folderOpen: '▽',
        folders: { github: 'folder-github' },
        id: 'dirs',
      },
    ],
    id: 'dirs',
  })
  loadExtensions(fixture({}))
  for (const name of ['github', '.github', '_github', '__github__']) {
    expect(`${name}:${iconFor('dirs', { isDir: true, name })?.glyph}`).toBe(
      `${name}:◉`
    )
  }
  expect(
    iconFor('dirs', { expanded: true, isDir: true, name: '.github' })?.glyph
  ).toBe('◎')
  expect(
    iconFor('dirs', { expanded: true, isDir: true, name: 'whatever' })?.glyph
  ).toBe('▽')
})

test('a Nerd Font glyph above the BMP is one cell, and still not an emoji', () => {
  const { extension } = parseManifest(
    {
      icons: [
        { extensions: { ts: '\u{1F600}' }, file: '\u{F07D3}', id: 'nerd' },
      ],
      id: 'nerd',
    },
    '/extensions/nerd/extension.json'
  )
  expect(extension?.icons[0]?.file.glyph).toBe('\u{F07D3}')
  expect(extension?.icons[0]?.extensions).toEqual({})
})

test('a bad contribution is reported and costs the extension only that entry', () => {
  const { extension, problems } = parseManifest(
    {
      icons: [
        { file: '👍', id: 'wide' },
        { file: '#', id: 'ok' },
      ],
      id: 'half',
      themes: [{ id: 'broken', syntax: {}, ui: { bg: 'red' } }],
    },
    '/extensions/half/extension.json'
  )

  expect(extension?.themes).toEqual([])
  expect(extension?.icons.map((icons) => icons.id)).toEqual(['wide', 'ok'])
  expect(extension?.icons[0]?.file.glyph).not.toBe('👍')
  expect(problems.map((problem) => problem.reason)).toEqual([
    // The first ui key the theme is missing, in the order `THEMES.dark.ui` lists them.
    'theme "broken" needs a #rrggbb accent',
  ])
})

test('a manifest that is not JSON is a reported problem, not a crash', () => {
  const dir = join(EXTENSIONS_DIR, 'bad')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'extension.json'), '{ not json')

  const { extensions: found, problems } = loadExtensions(fixture({}))
  expect(found).toEqual([])
  expect(problems).toHaveLength(1)
})

test('the config takes an extension theme, and drops one no extension registers', () => {
  install(MANIFEST)
  loadExtensions(fixture({}))
  expect(parsePartial({ iconTheme: 'blocks', theme: 'neon' })).toEqual({
    iconTheme: 'blocks',
    theme: 'neon',
  })

  rmSync(EXTENSIONS_DIR, { force: true, recursive: true })
  loadExtensions(fixture({}))
  expect(parsePartial({ iconTheme: 'blocks', theme: 'neon' })).toEqual({})
})

test('startup order: extensions load, then the config keeps their theme', () => {
  install(MANIFEST)
  const dir = fixture({})
  mkdirSync(join(dir, PROJECT_CONFIG_DIR), { recursive: true })
  writeFileSync(
    projectConfigFile(dir),
    JSON.stringify({ disabledExtensions: [] })
  )
  writeFileSync(
    CONFIG_FILE,
    JSON.stringify({ disabledExtensions: ['pack'], theme: 'neon' })
  )

  expect(readDisabledExtensions(dir)).toEqual([])
  loadExtensions(dir, readDisabledExtensions(dir))
  expect(loadConfig().theme).toBe('neon')

  rmSync(projectConfigFile(dir))
  expect(readDisabledExtensions(dir)).toEqual(['pack'])
  loadExtensions(dir, readDisabledExtensions(dir))
  expect(loadConfig().theme).toBe(DEFAULTS.theme)
})

test('icons take the arrow column in the tree', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n', 'notes.md': '# hi\n' })
  const t = await launch(dir, { iconTheme: 'unicode' })

  const frame = t.captureCharFrame()
  expect(frame).toContain('◆ a.ts')
  expect(frame).toContain('¶ notes.md')
  expect(frame).not.toContain('   a.ts')
  expect(frame.split('\n')[0]).toContain(' Files   Git ')
})

test('an extension icon theme is a value of the setting', async () => {
  install(MANIFEST)
  loadExtensions(fixture({}))
  const t = await launch(fixture({ 'a.ts': 'const a = 1\n' }), {
    iconTheme: 'blocks',
  })
  expect(t.captureCharFrame()).toContain('▲ a.ts')
})

test('the material set draws the tree it is installed for', async () => {
  install(
    JSON.parse(
      readFileSync(
        join(MARKET_DIR, 'material-icons', 'extension.json'),
        'utf-8'
      )
    ),
    'material-icons'
  )
  const dir = fixture({
    'a.ts': 'const a = 1\n',
    'src/b.rs': 'fn main() {}\n',
  })
  loadExtensions(dir)
  const t = await launch(dir, { iconTheme: 'material' })

  const glyph = (name: string, isDir: boolean) =>
    iconFor('material', { expanded: false, isDir, name })!.glyph
  const frame = t.captureCharFrame()
  expect(frame).toContain(`${glyph('a.ts', false)} a.ts`)
  expect(frame).toContain(`${glyph('src', true)} src`)
  const widths = frame
    .split('\n')
    .filter(Boolean)
    .map((line) => [...line].length)
  expect(new Set(widths).size).toBe(1)
})

test('an icon set with view glyphs draws them on the sidebar strip', async () => {
  install(
    JSON.parse(
      readFileSync(join(MARKET_DIR, 'nerd-icons', 'extension.json'), 'utf-8')
    ),
    'nerd-icons'
  )
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  loadExtensions(dir)
  expect(viewIcon('nerd', 'git')?.glyph).toBe('\uEA68')

  const t = await launch(dir, { iconTheme: 'nerd', sidebarWidth: 50 })
  const strip = t.captureCharFrame().split('\n')[0]!
  expect(strip).toContain('\uEAF0 Files   \uEA68 Git   ⋯')

  await runCommand(t, 'Extensions panel')
  await settle(t)
  expect(t.captureCharFrame().split('\n')[0]).toContain(
    '\uEA68 Git   \uEAE6 Ext   ⋯'
  )
})

test('an extension theme is in the palette and the settings page', async () => {
  install(MANIFEST)
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  loadExtensions(dir)
  const t = await launch(dir)

  await openPalette(t)
  await press(t, (input) => input.typeText('Neon'))
  expect(t.captureCharFrame()).toContain('Neon')
})

test('the sidebar panel lists what is installed and turns one off', async () => {
  install(MANIFEST)
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  loadExtensions(dir)
  const t = await launch(dir, {}, { height: 40 })

  await runCommand(t, 'Extensions panel')
  await settle(t)
  expect(t.captureCharFrame()).toContain('Test Pack')
  expect(t.captureCharFrame()).toContain('✓ Test Pack')

  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText('Test Pack'))
  await press(t, (input) => input.pressEnter())
  await settle(t)
  expect(t.captureCharFrame()).toContain('✗ Test Pack')
})

test('Backspace asks before it deletes an extension, and deleting is what it does', async () => {
  const folder = install(MANIFEST)
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  loadExtensions(dir)
  const t = await launch(dir, {}, { height: 40 })

  await runCommand(t, 'Extensions panel')
  await settle(t)
  await press(t, (input) => input.typeText('/'))
  await press(t, (input) => input.typeText('Test Pack'))
  await pressEscape(t)
  await press(t, (input) => input.pressBackspace())
  expect(t.captureCharFrame()).toContain('Uninstall extension')
  expect(existsSync(folder)).toBe(true)

  await press(t, (input) => input.pressEnter())
  await until(t, () => !existsSync(folder))
})

test("the panel is behind the strip's ⋯, beside files and git", async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(dir, {}, { height: 40 })

  const strip = t.captureCharFrame().split('\n')[0]!
  expect(strip).toContain('Files')
  expect(strip).toContain('Git')
  expect(strip).not.toContain('Ext')

  await t.mockMouse.click(strip.indexOf('⋯'), 0)
  await untilFrame(t, 'Extensions')
  const menu = t.captureCharFrame().split('\n')
  const y = menu.findIndex((row) => row.includes('Extensions'))
  await t.mockMouse.click(menu[y]!.indexOf('Extensions'), y)
  await untilFrame(t, 'INSTALLED')
  const panel = t.captureCharFrame()
  expect(panel).toContain('installed')
  expect(panel.split('\n')[0]).toContain('Ext')
})

test('every icon glyph luoicode ships is one cell wide', () => {
  for (const theme of ['unicode']) {
    for (const name of [
      'a.ts',
      'a.js',
      'readme.md',
      'package.json',
      'photo.png',
      'x.unknown',
    ]) {
      const glyph = iconFor(theme, { isDir: false, name })?.glyph ?? ''
      expect(`${theme}/${name}:${[...glyph].length}`).toBe(`${theme}/${name}:1`)
    }
  }
})

test('the default icon set is built in, and none draws nothing', () => {
  expect(isIconThemeName(DEFAULTS.iconTheme)).toBe(true)
  expect(iconFor('none', { isDir: false, name: 'a.ts' })).toBeNull()
})

test('the palette picks an icon set, as it picks a theme', async () => {
  install(MANIFEST)
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  loadExtensions(dir)
  const t = await launch(dir, {}, { height: 40 })

  await openPalette(t)
  await press(t, (input) => input.typeText('File icons'))
  expect(t.captureCharFrame()).toContain('File icons')
  await pressEscape(t)

  await runCommand(t, 'Blocks')
  await settle(t)
  expect(t.captureCharFrame()).toContain('▲ a.ts')
})

test('an id that is a relative path is refused', () => {
  // `..` reaches the config directory: installing it writes there, uninstalling it rm -rf's it.
  for (const id of ['..', '.', '.hidden']) {
    const { extension, problems } = parseManifest(
      { ...MANIFEST, id },
      '/p.json'
    )
    expect(extension).toBeNull()
    expect(problems[0]?.reason).toContain('is not a name')
  }
  expect(
    parseManifest({ ...MANIFEST, id: 'a.b-c_d' }, '/p.json').extension?.id
  ).toBe('a.b-c_d')
})
