import { dirname } from 'node:path'

import { run } from './process'

const OPENER: Record<string, [string, string[]]> = {
  darwin: ['open', []],
  win32: ['cmd', ['/c', 'start', '']],
}

// Over SSH the opener runs on the machine luoicode is on, not the one being looked at.
const ENV = 'LUOICODE_BROWSER'

const disabled = () => process.env[ENV] === 'off' || process.env[ENV] === '0'

// A browser of one's own: the desktop's handler decides which, as every other tool does.
export async function openInBrowser(url: string): Promise<boolean> {
  if (disabled()) {
    return false
  }
  const [bin, args] = OPENER[process.platform] ?? ['xdg-open', []]
  if (!Bun.which(bin)) {
    return false
  }
  const opened = await run(bin, [...args, url], { timeout: 5000 })
  return opened.error === null && opened.status === 0
}

// xdg-open has no way to select a file, so Linux gets the folder that holds it.
const REVEAL: Record<string, (path: string) => [string, string[]]> = {
  darwin: (path) => ['open', ['-R', path]],
  win32: (path) => ['explorer', [`/select,${path}`]],
}

export const FILE_MANAGER =
  process.platform === 'darwin'
    ? 'Finder'
    : process.platform === 'win32'
      ? 'File Explorer'
      : 'file manager'

export async function revealInFileManager(path: string): Promise<boolean> {
  if (disabled()) {
    return false
  }
  const [bin, args] = REVEAL[process.platform]?.(path) ?? [
    'xdg-open',
    [dirname(path)],
  ]
  if (!Bun.which(bin)) {
    return false
  }
  const opened = await run(bin, args, { timeout: 5000 })
  // explorer.exe exits 1 even when it opened the window.
  return (
    opened.error === null &&
    (opened.status === 0 || process.platform === 'win32')
  )
}
