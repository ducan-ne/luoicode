import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import {
  buildIndex,
  INDEX_FILE,
  marketIds,
  readMarket,
} from '../scripts/extensions'

const market = readMarket()

const rgb = (hex: string) =>
  [0, 2, 4].map((i) =>
    Number.parseInt(hex.replace('#', '').slice(i, i + 2), 16)
  )

const themes = market.flatMap((extension) =>
  extension.themes.map((entry) => ({ ...entry, from: extension.id }))
)

test('every manifest in the market is one luoicode can use', () => {
  expect(market.map((extension) => extension.id)).toEqual(marketIds())
  expect(market.every((extension) => extension.version !== '0.0.0')).toBe(true)
  expect(market.every((extension) => extension.description.length > 0)).toBe(
    true
  )
})

test('the committed index is what the generator writes', () => {
  // Fails when the index is stale. Compared parsed, not as text: the formatter owns whitespace.
  expect(JSON.parse(readFileSync(INDEX_FILE, 'utf-8'))).toEqual(buildIndex())
})

test('no two extensions claim the same id', () => {
  const claimed = [
    ...themes.map((theme) => `theme:${theme.id}`),
    ...market.flatMap((extension) =>
      extension.icons.map((icons) => `icons:${icons.id}`)
    ),
  ]
  expect(new Set(claimed).size).toBe(claimed.length)
})

test('every market theme tints the current line instead of filling it', () => {
  for (const theme of themes) {
    const [bg, line] = [rgb(theme.theme.ui.bg), rgb(theme.theme.ui.currentLine)]
    const delta = Math.max(...bg.map((value, i) => Math.abs(value - line[i]!)))
    expect(`${theme.id}:${delta > 0 && delta <= 20}`).toBe(`${theme.id}:true`)
  }
})

test('indent guides are visible in every market theme', () => {
  for (const theme of themes) {
    const [bg, guide] = [
      rgb(theme.theme.ui.bg),
      rgb(theme.theme.ui.indentGuide),
    ]
    const delta = Math.max(...bg.map((value, i) => Math.abs(value - guide[i]!)))
    expect(`${theme.id}:${delta >= 6}`).toBe(`${theme.id}:true`)
  }
})

test('every market theme colours the groups a file actually uses', () => {
  for (const theme of themes) {
    for (const group of ['comment', 'string', 'keyword', 'function', 'type']) {
      expect(`${theme.id}/${group}`).toBe(
        theme.theme.syntax[group]
          ? `${theme.id}/${group}`
          : `${theme.id}/${group} missing`
      )
    }
  }
})

test('every market icon glyph survives parsing and is one cell wide', () => {
  for (const extension of market) {
    for (const icons of extension.icons) {
      const raw = JSON.parse(readFileSync(extension.source, 'utf-8')) as {
        icons: Record<
          'extensions' | 'names' | 'folders',
          Record<string, unknown> | undefined
        >[]
      }
      const declared = raw.icons[0]!
      for (const map of ['extensions', 'names', 'folders'] as const) {
        expect(`${icons.id}/${map}:${Object.keys(icons[map]).length}`).toBe(
          `${icons.id}/${map}:${Object.keys(declared[map] ?? {}).length}`
        )
      }
      for (const entry of [
        icons.file,
        icons.folder,
        icons.folderOpen,
        ...Object.values(icons.extensions),
        ...Object.values(icons.names),
        ...Object.values(icons.folders),
        ...Object.values(icons.foldersOpen),
      ]) {
        expect([...entry.glyph]).toHaveLength(1)
      }
    }
  }
})

test('the material set has an icon for the files a project is made of', () => {
  const icons = market.find((extension) => extension.id === 'material-icons')!
    .icons[0]!
  for (const [name, color] of [
    ['a.ts', '#0288d1'],
    ['a.tsx', '#0288d1'],
    ['a.rs', '#ff7043'],
    ['a.go', '#00acc1'],
    ['a.py', '#0288d1'],
    ['package.json', '#8bc34a'],
    ['.gitignore', '#e64a19'],
    ['dockerfile', '#0288d1'],
  ] as const) {
    const entry = name.includes('.')
      ? (icons.names[name] ?? icons.extensions[name.split('.').pop()!])
      : icons.names[name]
    expect(`${name}:${entry?.color}`).toBe(`${name}:${color}`)
  }
  for (const folder of ['src', 'test', 'dist', 'node_modules', 'github']) {
    expect(
      `${folder}:${folder in icons.folders && folder in icons.foldersOpen}`
    ).toBe(`${folder}:true`)
  }
})
