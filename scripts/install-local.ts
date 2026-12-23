import { chmod, copyFile, mkdir, rename } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { binaryName, buildTarget, hostTarget } from '../build'

const target = hostTarget()
const { version } = await Bun.file('./package.json').json()
const built = await buildTarget(target, version)

const dir = process.env.DRUK_INSTALL_DIR ?? join(homedir(), '.local', 'bin')
await mkdir(dir, { recursive: true })
const dest = join(dir, binaryName(target))
const staged = `${dest}.${process.pid}.tmp`
await copyFile(built, staged)
await chmod(staged, 0o755)
// Rename, not overwrite: macOS kills a running druk whose signed binary is rewritten in place.
await rename(staged, dest)

process.stdout.write(`installed ${built} -> ${dest}\n`)
