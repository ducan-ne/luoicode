import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'

const PREFIX = 'Untitled-'

// Read per call: the tests point XDG_STATE_HOME elsewhere after this module loads.
export const scratchDir = () =>
  join(
    process.env.XDG_STATE_HOME ?? join(os.homedir(), '.local', 'state'),
    'luoicode',
    'scratch'
  )

export const isScratchPath = (path: string) => dirname(path) === scratchDir()

// The lowest free number, as VS Code names its untitled tabs.
export function createScratch(): string {
  const dir = scratchDir()
  mkdirSync(dir, { recursive: true })
  let n = 1
  while (existsSync(join(dir, `${PREFIX}${n}`))) {
    n += 1
  }
  const path = join(dir, `${PREFIX}${n}`)
  writeFileSync(path, '')
  return path
}
