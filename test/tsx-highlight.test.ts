import { describe, expect, test } from 'bun:test'

import {
  highlightClient,
  segmentsIn,
  styleIdForGroup,
} from '../src/languages/highlight'
import { registerTheme, setTheme, themeFor } from '../src/themes'
import { parseHighlights, WHOLE } from './syntax'

const SOURCE = `import * as React from 'react'
import { cn } from '@/lib/utils'

const TableRow = ({ className, ...props }: React.ComponentProps<'tr'>) => (
  <tr
    data-slot="table-row"
    className={cn(\`
      border-b transition-colors
    \`, className)}
    {...props}
  />
)

function total(rows: Row[]) {
  return rows.length > 0 ? 1 : 2
}
`

async function captured(source: string) {
  const result = await highlightClient().highlightOnce(
    source,
    'typescriptreact'
  )
  const byGroup = new Map<string, string[]>()
  for (const [start, end, group] of result.highlights ?? []) {
    byGroup.set(group, [
      ...(byGroup.get(group) ?? []),
      source.slice(start, end).trim(),
    ])
  }
  return (group: string) => byGroup.get(group) ?? []
}

function paintedAs(
  source: string,
  parsed: Awaited<ReturnType<typeof parseHighlights>>
) {
  const lines = source.split('\n')
  return (text: string, group: string) => {
    const wanted = styleIdForGroup(group)
    if (wanted === null || wanted === undefined) {
      throw new Error(`no style for ${group}`)
    }
    return segmentsIn(parsed, 0, WHOLE).some(
      (segment) =>
        lines[segment.line]?.slice(segment.start, segment.end).trim() ===
          text && segment.styleId === wanted
    )
  }
}

describe('tsx highlighting', () => {
  test('paints the tokens a component file is mostly made of', async () => {
    const group = await captured(SOURCE)

    expect(
      group('string').some((text) =>
        text.includes('border-b transition-colors')
      )
    ).toBe(true)
    expect(group('variable')).toContain('props')
    expect(group('variable.parameter')).toContain('rows')
    expect(group('type')).toContain('React')
    expect(group('function')).toContain('cn')
    expect(group('function')).toContain('total')
    expect(group('attribute.jsx')).toContain('data-slot')
    expect(group('attribute.jsx')).toContain('className')
    expect(group('tag.jsx')).toContain('tr')
    expect(group('punctuation.bracket.jsx')).toContain('/>')
    expect(group('operator')).toContain('=>')
    expect(group('operator')).toContain('...')
  })

  test('the specific captures win over the generic identifier one', async () => {
    const parsed = await parseHighlights(SOURCE, 'typescriptreact')
    const painted = paintedAs(SOURCE, parsed)

    expect(painted('total', 'function')).toBe(true)
    expect(painted('React', 'type')).toBe(true)
    expect(painted('tr', 'tag')).toBe(true)
    expect(painted('data-slot', 'attribute')).toBe(true)
  })

  test('a dotted tag name paints as a tag on both sides of the dot', async () => {
    const source =
      'const A = () => (\n  <Slider.Root>\n    <Radix.Slider.Thumb />\n  </Slider.Root>\n)\n'
    const parsed = await parseHighlights(source, 'typescriptreact')
    const painted = paintedAs(source, parsed)

    expect(painted('Slider.Root', 'tag')).toBe(true)
    expect(painted('Radix.Slider.Thumb', 'tag')).toBe(true)
  })

  test('a plain .ts identifier paints as a variable, not a constant', async () => {
    const source = 'const title = other\n'
    const parsed = await parseHighlights(source, 'typescript')
    const painted = paintedAs(source, parsed)
    expect(painted('title', 'variable')).toBe(true)
    expect(painted('other', 'variable')).toBe(true)
  })

  test('a theme listing none of the newer root scopes still paints them', () => {
    registerTheme('spartan', {
      name: 'Spartan',
      syntax: {
        function: { fg: '#00ff00' },
        property: { fg: '#ff0000' },
        type: { fg: '#0000ff' },
      },
      ui: themeFor('dark').ui,
    })
    setTheme('spartan')
    try {
      expect(styleIdForGroup('attribute')).toBe(styleIdForGroup('property'))
      expect(styleIdForGroup('constructor')).toBe(styleIdForGroup('function'))
      expect(styleIdForGroup('namespace')).toBe(styleIdForGroup('type'))
    } finally {
      setTheme('dark')
    }
  })
})
