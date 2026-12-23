import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { resolveTarget } from '../src/core/cli'
import type { Config } from '../src/core/config'
import { loadSession, saveSession } from '../src/core/session'
import { fixture, launch, press, settle, toggleSidebar } from './helpers'
import type { Harness } from './helpers'
import { tempDir } from './temp'

const save = (t: Harness) => press(t, (i) => i.pressKey('s', { ctrl: true }))

const PROJECT = {
  'one.ts': 'const one = 1\n',
  'src/deep.ts': 'const deep = 3\n',
  'two.ts': 'const two = 2\n',
}

const openOne = (file: string, config: Partial<Config> = {}) =>
  launch(dirname(file), config, {}, { openFile: file })

const tabBar = (t: Harness) => t.captureCharFrame().split('\n')[0]!

describe('luoicode <file>', () => {
  test('opens that file with the sidebar out of the way', async () => {
    const dir = fixture(PROJECT)
    const t = await openOne(join(dir, 'two.ts'))

    expect(t.captureCharFrame()).toContain('const two = 2')
    expect(tabBar(t)).toContain('two.ts')
    expect(t.captureCharFrame()).not.toContain('LUOICODE-')
    expect(t.captureCharFrame()).not.toContain('one.ts')
  })

  test('the file is the only tab, whatever the folder had open before', async () => {
    const dir = fixture(PROJECT)
    saveSession(dir, {
      activePath: join(dir, 'one.ts'),
      expanded: [join(dir, 'src')],
      sidebar: true,
      tabs: [join(dir, 'one.ts'), join(dir, 'two.ts')],
    })

    const t = await openOne(join(dir, 'two.ts'))
    expect(tabBar(t)).toContain('two.ts')
    expect(tabBar(t)).not.toContain('one.ts')
    expect(t.captureCharFrame()).not.toContain('LUOICODE-')
  })

  test('and it does not write that layout back over the folder’s own', async () => {
    const dir = fixture(PROJECT)
    const before = {
      activePath: join(dir, 'one.ts'),
      expanded: [join(dir, 'src')],
      sidebar: true,
      tabs: [join(dir, 'one.ts')],
    }
    saveSession(dir, before)

    const t = await openOne(join(dir, 'two.ts'))
    await press(t, (input) => input.typeText('X'))
    await press(t, (input) => input.pressKey('s', { ctrl: true }))
    await settle(t)

    expect(loadSession(dir)).toMatchObject({ sidebar: true, tabs: before.tabs })
  })

  test('typing lands in the file, not the tree', async () => {
    const dir = fixture(PROJECT)
    const file = join(dir, 'two.ts')
    const t = await openOne(file)

    await press(t, (input) => input.typeText('EDIT'))
    await press(t, (input) => input.pressKey('s', { ctrl: true }))
    await settle(t)
    expect(readFileSync(file, 'utf-8')).toContain('EDIT')
  })

  test('Ctrl+Shift+B still brings the tree in when you want it', async () => {
    const dir = fixture(PROJECT)
    const t = await openOne(join(dir, 'two.ts'))
    expect(t.captureCharFrame()).not.toContain('LUOICODE-')

    await toggleSidebar(t)
    await settle(t)
    const frame = t.captureCharFrame()
    expect(frame).toContain('LUOICODE-')
    expect(frame).toContain('one.ts')
  })

  test('a file luoicode cannot display says so instead of opening blank', async () => {
    const dir = fixture(PROJECT)
    const blob = join(dir, 'blob.bin')
    writeFileSync(blob, Buffer.from([0, 1, 2, 0]))

    const t = await openOne(blob)
    await settle(t)
    const frame = t.captureCharFrame()
    expect(frame).toContain('blob.bin cannot be shown')
  })

  test('a nested file still gets its own folder as the project', async () => {
    const dir = fixture(PROJECT)
    const t = await openOne(join(dir, 'src/deep.ts'))
    expect(t.captureCharFrame()).toContain('const deep = 3')

    await toggleSidebar(t)
    await settle(t)
    const frame = t.captureCharFrame()
    expect(frame).toContain('deep.ts')
    expect(frame).not.toContain('one.ts')
  })

  test('accepts a not-created file and creates it after save', async () => {
    const dir = fixture(PROJECT)
    const newFile = join(dir, 'brand-new.ts')
    expect(existsSync(newFile)).toBe(false)

    const t = await openOne(newFile)
    await settle(t)
    expect(tabBar(t)).toContain('brand-new.ts')
    expect(existsSync(newFile)).toBe(false)

    await press(t, (i) => i.typeText('const created = true\n'))
    await save(t)
    await settle(t)

    expect(existsSync(newFile)).toBe(true)
    expect(readFileSync(newFile, 'utf-8')).toBe('const created = true\n')
  })

  test('creates parent directories recursively when saving a not-created file', async () => {
    const dir = fixture(PROJECT)
    const nestedFile = join(dir, 'a/b/c/nested.txt')
    expect(existsSync(nestedFile)).toBe(false)

    const t = await openOne(nestedFile)
    await settle(t)
    expect(tabBar(t)).toContain('nested.txt')
    expect(existsSync(nestedFile)).toBe(false)

    await press(t, (i) => i.typeText('nested content\n'))
    await save(t)
    await settle(t)

    expect(existsSync(nestedFile)).toBe(true)
    expect(readFileSync(nestedFile, 'utf-8')).toBe('nested content\n')
  })
})

function run(args: string[]) {
  const home = tempDir('luoicode-home-')
  const proc = Bun.spawnSync([process.execPath, 'src/index.tsx', ...args], {
    cwd: process.cwd(),
    env: { ...process.env, XDG_CONFIG_HOME: home },
    stdin: 'ignore',
  })
  return {
    code: proc.exitCode,
    stderr: new TextDecoder().decode(proc.stderr),
  }
}

describe('the CLI itself', () => {
  // From the repo root: without `bunfig.toml`'s preload the Solid JSX transform never happens.

  test('an explicit missing directory is reported', () => {
    const dir = fixture(PROJECT)
    const missing = join(dir, 'no/such/dir/')
    const { code, stderr } = run([missing])

    expect(code).toBe(1)
    expect(stderr).toContain(`no such file or directory: ${missing}`)
  })
})

describe('resolveTarget', () => {
  test('a directory is the project, with no file to open', () => {
    const dir = fixture(PROJECT)
    expect(resolveTarget(dir, '/')).toEqual({
      col: null,
      line: null,
      openFile: null,
      rootDir: dir,
    })
  })

  test('a file opens alone, rooted at the folder holding it', () => {
    const dir = fixture(PROJECT)
    expect(resolveTarget(join(dir, 'src/deep.ts'), '/')).toEqual({
      col: null,
      line: null,
      openFile: join(dir, 'src/deep.ts'),
      rootDir: join(dir, 'src'),
    })
  })

  test('a relative path resolves against the working directory', () => {
    const dir = fixture(PROJECT)
    expect(resolveTarget('two.ts', dir)).toEqual({
      col: null,
      line: null,
      openFile: join(dir, 'two.ts'),
      rootDir: dir,
    })
  })

  test('no argument at all means the working directory', () => {
    const dir = fixture(PROJECT)
    expect(resolveTarget(undefined, dir)).toEqual({
      col: null,
      line: null,
      openFile: null,
      rootDir: dir,
    })
  })

  test('a not-yet-created file path is accepted as a new file target', () => {
    const dir = fixture(PROJECT)
    expect(resolveTarget('nope.ts', dir)).toEqual({
      col: null,
      line: null,
      openFile: join(dir, 'nope.ts'),
      rootDir: dir,
    })
    expect(resolveTarget('/tmp/email1.txt', '/')).toEqual({
      col: null,
      line: null,
      openFile: '/tmp/email1.txt',
      rootDir: '/tmp',
    })
    expect(resolveTarget(join(dir, 'no/such/dir/'), '/')).toBeNull()
  })

  test('file.ts:42 opens the file at that line, 0-based', () => {
    const dir = fixture(PROJECT)
    expect(resolveTarget('two.ts:42', dir)).toEqual({
      col: null,
      line: 41,
      openFile: join(dir, 'two.ts'),
      rootDir: dir,
    })
    // 0-based in the result; the CLI form is 1-based.
    expect(resolveTarget('two.ts:42:7', dir)).toMatchObject({
      col: 6,
      line: 41,
    })
    expect(resolveTarget('two.ts:42:0', dir)?.col).toBe(0)
    expect(resolveTarget('nope.ts:42', dir)).toEqual({
      col: null,
      line: 41,
      openFile: join(dir, 'nope.ts'),
      rootDir: dir,
    })
    expect(resolveTarget('nope.ts:42:7', dir)).toMatchObject({
      col: 6,
      line: 41,
      openFile: join(dir, 'nope.ts'),
      rootDir: dir,
    })
  })

  test('a real file literally named with a colon wins over the line reading', () => {
    const dir = fixture({ ...PROJECT, 'odd.ts:1': 'colon named\n' })
    expect(resolveTarget('odd.ts:1', dir)).toEqual({
      col: null,
      line: null,
      openFile: join(dir, 'odd.ts:1'),
      rootDir: dir,
    })
  })
})

test('opening at a line puts the cursor there', async () => {
  const lines = Array.from({ length: 60 }, (_, i) => `const v${i} = ${i}`).join(
    '\n'
  )
  const dir = fixture({ 'big.ts': `${lines}\n` })
  const t = await launch(
    dir,
    {},
    {},
    { openFile: join(dir, 'big.ts'), openLine: 41 }
  )

  expect(t.captureCharFrame()).toContain('Ln 42, Col 1')
})

test('opening at a line and column puts the cursor on both', async () => {
  const lines = Array.from({ length: 60 }, (_, i) => `const v${i} = ${i}`).join(
    '\n'
  )
  const dir = fixture({ 'big.ts': `${lines}\n` })
  const t = await launch(
    dir,
    {},
    {},
    { openCol: 6, openFile: join(dir, 'big.ts'), openLine: 41 }
  )

  expect(t.captureCharFrame()).toContain('Ln 42, Col 7')
})

test('a column past the end of the line stops at the end', async () => {
  const dir = fixture({ 'a.ts': 'const a = 1\n' })
  const t = await launch(
    dir,
    {},
    {},
    { openCol: 999, openFile: join(dir, 'a.ts'), openLine: 0 }
  )

  expect(t.captureCharFrame()).toContain('Ln 1, Col 12')
})
