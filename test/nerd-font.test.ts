import { expect, test } from 'bun:test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { hasNerdFont } from '../src/icons/nerdFont'
import { tempDir } from './temp'

const fonts = (...names: string[]) => {
  const dir = tempDir('luoicode-fonts-')
  for (const name of names) {
    writeFileSync(join(dir, name), '')
  }
  return dir
}

test('a terminal that brings the glyphs needs no font', () => {
  expect(hasNerdFont({ TERM: 'xterm-ghostty' }, [])).toBe(true)
  expect(hasNerdFont({ TERM_PROGRAM: 'WezTerm' }, [])).toBe(true)
})

test('elsewhere a patched font has to be installed', () => {
  expect(hasNerdFont({}, [fonts('Menlo.ttc')])).toBe(false)
  expect(hasNerdFont({}, [fonts('JetBrainsMonoNerdFont-Regular.ttf')])).toBe(
    true
  )
  expect(hasNerdFont({}, [fonts('MesloLGSNF-Regular.ttf')])).toBe(true)
})

test('over SSH the fonts of this machine say nothing', () => {
  const dir = fonts('HackNerdFont-Regular.ttf')
  expect(hasNerdFont({ SSH_CONNECTION: 'x' }, [dir])).toBe(false)
})
