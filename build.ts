import { mkdir, rm } from 'node:fs/promises'

import solidPlugin from '@opentui/solid/bun-plugin'

// AOT cannot cross-compile: each platform is built on a machine of its own.
export function hostTarget(): string {
  const os = process.platform === 'win32' ? 'windows' : process.platform
  return `${os}-${process.arch}`
}

export const binaryName = (): string =>
  process.platform === 'win32' ? 'luoicode.exe' : 'luoicode'

export async function buildHost(version: string): Promise<string> {
  const target = hostTarget()
  const outdir = `./dist/${target}`
  await rm(outdir, { force: true, recursive: true })
  await mkdir(outdir, { recursive: true })

  const outfile = `${outdir}/${binaryName()}`
  const result = await Bun.build({
    compile: {
      aot: true,
      // luoicode opens inside other people's projects, whose bunfig.toml `preload` would kill startup.
      autoloadBunfig: false,
      autoloadDotenv: false,
      outfile,
    },
    // There is no package.json to read the version from once this is one file.
    define: { __LUOICODE_VERSION__: JSON.stringify(version) },
    entrypoints: ['./src/index.tsx'],
    plugins: [solidPlugin],
    target: 'bun',
  })

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log)
    }
    throw new Error(`build failed for ${target}`)
  }
  return outfile
}

if (import.meta.main) {
  const { version } = await Bun.file('./package.json').json()
  process.stdout.write(`built ${await buildHost(version)}\n`)
}
