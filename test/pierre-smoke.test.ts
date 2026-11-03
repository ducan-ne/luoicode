import { expect, test } from 'bun:test'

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
