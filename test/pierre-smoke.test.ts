import { expect, test } from 'bun:test'

import { computeHighlights } from '../src/languages/highlight'
import { painted } from './syntax'

test('ts paints through pierre', async () => {
  const of = await painted('const a: number = f(1) // hi\n', 'typescript')
  expect(of('keyword')).toContain('const')
  expect(of('function')).toContain('f')
  expect(of('comment')).toContain('// hi')
})

test('the rendered markdown view hides the delimiters pierre keeps in its tokens', async () => {
  const { fixture, launch, untilFrame } = await import('./helpers')
  const { join } = await import('node:path')
  const dir = fixture({
    'a.md':
      '# Heading\n\nSome **bold** and `code` and [link](http://x.y) end.\n\n```ts\nconst a = 1\n```\n',
  })
  const t = await launch(
    dir,
    { markdownPreview: true },
    { width: 100 },
    { openFile: join(dir, 'a.md') }
  )
  await untilFrame(t, 'bold')
  const frame = t.captureCharFrame()
  expect(frame).not.toContain('**bold**')
  expect(frame).not.toContain('`code`')
})

test('a highlight does not carry anything over from the one before it', () => {
  // Each tab size is its own cache entry, so every call below tokenizes.
  const tokens = (content: string, tabSize: number) => {
    const parsed = computeHighlights(content, 'typescript', tabSize)
    return typeof parsed === 'symbol'
      ? []
      : parsed.ordered
          .filter((capture) => capture.group !== 'indent.guide')
          .map(({ start, end, group }) => [start, end, group])
  }
  const short = 'const a = 1\n'
  const long = `${'// a comment line\n'.repeat(40)}function f() {\n  return "s"\n}\n`
  const first = tokens(short, 2)
  const firstLong = tokens(long, 2)
  expect(first.length).toBeGreaterThan(0)
  tokens('', 3)
  expect(tokens(short, 4)).toEqual(first)
  expect(tokens(long, 5)).toEqual(firstLong)
  expect(tokens(short, 6)).toEqual(first)
})
