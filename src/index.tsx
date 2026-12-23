#!/usr/bin/env bun
import './core/assets'
import { flagOutput, LAUNCH_MODES, resolveTarget } from './core/cli'
import type { LaunchMode } from './core/cli'
import { runUpgrade } from './core/upgrade'

// Dynamic import: bundled statically, @opentui/core runs before ./core/assets sets OTUI_ASSET_ROOT.

const flag = flagOutput(process.argv[2])
if (flag !== null) {
  process.stdout.write(flag)
  process.exit(0)
}

// Before the path handling: `upgrade` is a command, not a directory to open.
if (process.argv[2] === 'upgrade') {
  process.exit(await runUpgrade())
}

if (process.argv[2] === 'pane' && process.argv[3] && process.argv[4]) {
  const { runPaneClient } = await import('./rex/paneClient')
  process.exit(await runPaneClient(process.argv[3], process.argv[4]))
}

const mode = LAUNCH_MODES.includes(process.argv[2] ?? '')
  ? (process.argv[2] as LaunchMode)
  : undefined
const arg = process.argv[mode ? 3 : 2]
const target = resolveTarget(arg, process.cwd())
if (!target) {
  process.stderr.write(`luoicode: no such file or directory: ${arg}\n`)
  process.exit(1)
}

const { main } = await import('./main')
await main(
  mode ? { ...target, col: null, line: null, openFile: null } : target,
  mode
)
