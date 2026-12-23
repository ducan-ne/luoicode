import { expect, test } from 'bun:test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { launch, press, toggleSidebar, untilFrame } from './helpers'
import { git, initRepo } from './repo'
import { tempDir } from './temp'

test('`luoicode diffs` opens on the changes page with the sidebar hidden but reachable', async () => {
  const dir = tempDir('luoicode-diffs-')
  initRepo(dir)
  writeFileSync(join(dir, 'a.ts'), 'const a = 1\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'init')
  writeFileSync(join(dir, 'a.ts'), 'const a = CHANGED\n')

  const t = await launch(dir, {}, { height: 24, width: 100 }, { mode: 'diffs' })
  await untilFrame(t, 'CHANGED')
  expect(t.captureCharFrame()).not.toContain('LUOICODE-')

  await toggleSidebar(t)
  await untilFrame(t, 'LUOICODE-')
  expect(t.captureCharFrame()).toContain('CHANGED')
})

test('`luoicode git` opens on the source-control panel with the keyboard in it and no tabs', async () => {
  const dir = tempDir('luoicode-git-mode-')
  initRepo(dir)
  writeFileSync(join(dir, 'a.ts'), 'const a = 1\n')
  writeFileSync(join(dir, 'b.ts'), 'const b = 1\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'init')
  writeFileSync(join(dir, 'a.ts'), 'const a = CHANGED\n')

  const t = await launch(dir, {}, { height: 24, width: 100 }, { mode: 'git' })
  await untilFrame(t, '▾ Changes')
  const strip = t.captureCharFrame().split('\n')[0]!
  expect(strip).not.toContain('b.ts')

  await press(t, (i) => i.pressArrow('down'))
  await untilFrame(t, 'CHANGED')
})
