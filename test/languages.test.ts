import { describe, expect, test } from 'bun:test'

import { isSupportedLanguage } from '@pierre/highlights'

import { languageLabel, languages } from '../src/languages'
import {
  computeHighlights,
  filetypeForPath,
  getSyntaxStyle,
  segmentsIn,
  STALE,
} from '../src/languages/highlight'
import type { Highlighted } from '../src/languages/highlight'
import { allSegments, parseHighlights, WHOLE } from './syntax'

const SAMPLES: Record<string, string> = {
  bash: '# c\nif [ -n "$HOME" ]; then echo hi; fi\n',
  javascript: '// c\nconst a = 1\n',
  javascriptreact: '// c\nconst A = () => <div className="a">{1}</div>\n',
  jsonc: '// c\n{ "a": 1 }\n',
  rust: 'fn main() {\n    let x: i32 = 1; // c\n}\n',
  typescript: '// c\nconst a: number = 1\n',
  typescriptreact: '// c\nconst A = () => <div className="a">{1}</div>\n',
}

describe('languages', () => {
  test('every language names a lexer pierre carries', () => {
    for (const lang of languages()) {
      expect(`${lang.id}:${isSupportedLanguage(lang.lexer)}`).toBe(
        `${lang.id}:true`
      )
    }
  })

  test('a label is never longer than the id it replaces', () => {
    for (const lang of languages()) {
      expect(lang.label.length).toBeLessThanOrEqual(lang.id.length)
    }
  })

  test('extensions and whole names route to a filetype', () => {
    expect(filetypeForPath('shelf.ts')).toBe('typescript')
    expect(filetypeForPath('a/b.mjs')).toBe('javascript')
    expect(filetypeForPath('C:\\x\\main.rs')).toBe('rust')
    expect(filetypeForPath('README.md')).toBe('markdown')
    expect(filetypeForPath('tsconfig.json')).toBe('jsonc')
    expect(filetypeForPath('scripts/install.sh')).toBe('bash')
    expect(filetypeForPath('/home/me/.zshrc')).toBe('bash')
    expect(filetypeForPath('main.go')).toBeUndefined()
  })

  test('labels stand in for the id on screen, and only where set', () => {
    expect(languageLabel('typescriptreact')).toBe('tsx')
    expect(languageLabel('javascriptreact')).toBe('jsx')
    expect(languageLabel('typescript')).toBe('ts')
    expect(languageLabel('javascript')).toBe('js')
    expect(languageLabel('markdown')).toBe('md')
    expect(languageLabel('python')).toBe('python')
    expect(languageLabel('css')).toBe('css')
    expect(languageLabel('plain')).toBe('plain')
  })

  test('ids are unique', () => {
    const ids = languages().map((language) => language.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  for (const [filetype, source] of Object.entries(SAMPLES)) {
    test(`${filetype} highlights`, async () => {
      const segs = await allSegments(source, filetype)
      const comment = getSyntaxStyle().getStyleId('comment')
      expect(segs.some((s) => s.styleId === comment)).toBe(true)
    })
  }
})

describe('abandoning a highlight that arrived too late', () => {
  const SOURCE = 'const alpha = 1 // note\n'

  test('says STALE instead of preparing work nobody will use', async () => {
    expect(await computeHighlights(SOURCE, 'typescript', 2, () => true)).toBe(
      STALE
    )
  })

  test('still segments normally while the text is current', async () => {
    const parsed = await computeHighlights(SOURCE, 'typescript', 2, () => false)
    expect(parsed).not.toBe(STALE)
    const comment = getSyntaxStyle().getStyleId('comment')
    expect(
      segmentsIn(parsed as Highlighted, 0, WHOLE).some(
        (s) => s.styleId === comment
      )
    ).toBe(true)
  })

  test('a caller that asks nothing can never be handed STALE', async () => {
    expect(await computeHighlights(SOURCE, 'typescript', 2)).not.toBe(STALE)
  })
})

describe('reusing a parse across tab switches', () => {
  test('the same text comes back as the same parse, not a new one', async () => {
    const source = 'const beta = 2 // note\n'
    const first = await computeHighlights(source, 'typescript', 2)
    const again = await computeHighlights(source, 'typescript', 2)
    expect(first).not.toBe(STALE)
    expect(again).toBe(first)
  })

  test('a different tab size is not the same parse', async () => {
    const source = 'if (a) {\n    b()\n}\n'
    const two = await computeHighlights(source, 'typescript', 2)
    const four = await computeHighlights(source, 'typescript', 4)
    expect(four).not.toBe(two)
  })
})

const key = (s: {
  line: number
  start: number
  end: number
  styleId: number
}) => `${s.line}:${s.start}-${s.end}:${s.styleId}`

describe('segmenting a window instead of the document', () => {
  const source = `${Array.from(
    { length: 300 },
    (_, i) => `export const value${i} = ${i} // note ${i}`
  ).join('\n')}\n`

  test('a window matches what a full segmentation produces for those lines', async () => {
    const parsed = await parseHighlights(source, 'typescript')
    const whole = segmentsIn(parsed, 0, WHOLE)

    for (const [from, to] of [
      [0, 40],
      [100, 160],
      [260, 299],
    ] as const) {
      const windowed = segmentsIn(parsed, from, to).map(key).toSorted()
      const expected = whole
        .filter((s) => s.line >= from && s.line <= to)
        .map(key)
        .toSorted()
      expect(`${from}-${to}: ${windowed.join('|')}`).toBe(
        `${from}-${to}: ${expected.join('|')}`
      )
    }
  }, 20_000)

  test('stitching every window back together reproduces the whole file', async () => {
    const parsed = await parseHighlights(source, 'typescript')
    const whole = segmentsIn(parsed, 0, WHOLE).map(key).toSorted()

    const stitched: string[] = []
    for (let from = 0; from <= 300; from += 37) {
      stitched.push(...segmentsIn(parsed, from, from + 36).map(key))
    }
    expect(stitched.toSorted()).toEqual(whole)
  }, 20_000)
})
