import { basename, dirname } from 'node:path'

const INSTALL_URL =
  'https://raw.githubusercontent.com/ducan-ne/luoicode/main/install'

const windows = process.platform === 'win32'

export const UPGRADE_COMMAND = windows
  ? `irm ${INSTALL_URL}.ps1 | iex`
  : `curl -fsSL ${INSTALL_URL} | bash -s -- --no-modify-path`

// pipefail: a failed curl must not pass as the success of the bash it feeds.
const shell = (command: string) =>
  windows
    ? [
        'powershell',
        '-NoProfile',
        '-Command',
        `$ErrorActionPreference = 'Stop'; ${command}`,
      ]
    : ['bash', '-c', `set -o pipefail; ${command}`]

const SPINNER = [...'⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏']

// The install script reports a no-op on stdout, not through its exit code.
export const changedNothing = (output: string) =>
  /already (?:installed|up-to-date)/iu.test(output)

export async function withSpinner<T>(
  write: (text: string) => void,
  label: string,
  run: () => Promise<T>
): Promise<T> {
  const started = Date.now()
  let frame = 0
  const draw = () => {
    const seconds = Math.round((Date.now() - started) / 1000)
    write(`\r\u001B[2K${SPINNER[frame % SPINNER.length]} ${label}  ${seconds}s`)
    frame += 1
  }
  write('\u001B[?25l')
  draw()
  const tick = setInterval(draw, 80)
  try {
    return await run()
  } finally {
    clearInterval(tick)
    write('\r\u001B[2K\u001B[?25h')
  }
}

export async function runUpgrade(
  write: (text: string) => void = (text) => process.stdout.write(text),
  options: { execPath?: string; command?: string } = {}
): Promise<number> {
  const execPath = options.execPath ?? process.execPath
  const command = options.command ?? UPGRADE_COMMAND
  const live = process.stdout.isTTY === true
  // Replace the binary that is running, wherever it was put; from source, the default.
  const env = { ...process.env }
  if (!/^bun(?:\.exe)?$/u.test(basename(execPath))) {
    env.LUOICODE_INSTALL_DIR = dirname(execPath)
  }

  write(`$ ${command}\n${live ? '' : '\n'}`)
  try {
    const child = Bun.spawn(shell(command), {
      env,
      stderr: live ? 'pipe' : 'inherit',
      stdout: live ? 'pipe' : 'inherit',
    })
    // Both pipes drained together: a child filling one while we read the other blocks forever.
    const run = async () => {
      const [out, err] = child.stdout
        ? await Promise.all([
            new Response(child.stdout).text(),
            new Response(child.stderr).text(),
          ])
        : ['', '']
      return { code: await child.exited, output: `${out}${err}` }
    }
    const { code, output } = live
      ? await withSpinner(write, 'Upgrading', run)
      : await run()
    if (code === 0) {
      if (live) {
        write(
          changedNothing(output) ? '✓ Already up to date.\n' : '✓ Upgraded.\n'
        )
      }
    } else {
      if (output.trim()) {
        write(`${output.trimEnd()}\n`)
      }
      write(`\nluoicode: upgrade failed (exit ${code})\n`)
    }
    return code
  } catch (error) {
    write(
      `\nluoicode: could not run the upgrade — ${(error as Error).message}\n`
    )
    return 1
  }
}
