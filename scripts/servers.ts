// The language servers written in JavaScript, AOT-compiled to ship beside the editor.
import { dirname, join } from 'node:path'

import type { BunPlugin } from 'bun'

const resolve = (id: string, from: string) =>
  dirname(Bun.resolveSync(`${id}/package.json`, from))

const exactly = (path: string) =>
  new RegExp(`${path.replaceAll(/[$()*+.?[\\\]^{|}]/gu, '\\$&')}$`, 'u')

// bash-language-server and editorconfig read .wasm files beside `__dirname`, which in a compiled
// binary is a path on the build machine. Each load becomes an embedded file instead.
function embedWasm(bls: string): BunPlugin {
  const treeSitter = dirname(Bun.resolveSync('web-tree-sitter', bls))
  const oneIni = Bun.resolveSync(
    '@one-ini/wasm',
    dirname(Bun.resolveSync('editorconfig', bls))
  )
  const loads = [
    {
      file: join(bls, 'out', 'parser.js'),
      // oxlint-disable-next-line no-template-curly-in-string -- the source text being replaced
      from: '`${__dirname}/../tree-sitter-bash.wasm`',
      wasm: join(bls, 'tree-sitter-bash.wasm'),
    },
    {
      file: oneIni,
      // oxlint-disable-next-line no-template-curly-in-string -- the source text being replaced
      from: '`${__dirname}/one_ini_bg.wasm`',
      wasm: join(dirname(oneIni), 'one_ini_bg.wasm'),
    },
    {
      file: join(treeSitter, 'web-tree-sitter.cjs'),
      from: 'locateFile("web-tree-sitter.wasm")',
      wasm: join(treeSitter, 'web-tree-sitter.wasm'),
    },
  ]
  return {
    name: 'embed-wasm',
    setup(build) {
      for (const { file, from, wasm } of loads) {
        build.onLoad({ filter: exactly(file) }, async () => {
          const source = await Bun.file(file).text()
          if (!source.includes(from)) {
            throw new Error(`${file} no longer loads ${from}`)
          }
          const embedded = `require(${JSON.stringify(wasm)}, { with: { type: "file" } })`
          return {
            contents: source.replace(from, () => embedded),
            loader: 'js',
          }
        })
      }
    },
  }
}

export async function buildServers(outdir: string): Promise<void> {
  const root = join(import.meta.dirname, '..')
  const json = resolve('vscode-langservers-extracted', root)
  const bash = resolve('bash-language-server', root)
  const servers = [
    {
      entry: join(json, 'bin', 'vscode-json-language-server'),
      name: 'vscode-json-language-server',
      plugins: [],
    },
    {
      entry: join(bash, 'out', 'cli.js'),
      name: 'bash-language-server',
      plugins: [embedWasm(bash)],
    },
  ]
  for (const { entry, name, plugins } of servers) {
    const result = await Bun.build({
      compile: { aot: true, outfile: `${outdir}/${name}` },
      entrypoints: [entry],
      plugins,
    })
    if (!result.success) {
      throw new AggregateError(result.logs, `build failed for ${name}`)
    }
  }
}
