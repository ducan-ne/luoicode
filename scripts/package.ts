// Builds and archives this machine's platform; the release workflow runs it once per platform.
import { copyFile, mkdir, rm } from 'node:fs/promises'

import { binaryName, buildHost, hostTarget } from '../build'
import { buildServers } from './servers'

const OUT = './dist/release'

const { version } = await Bun.file('./package.json').json()
const binary = await buildHost(version)
const reported = await Bun.$`${binary} --version`.text()
if (reported.trim() !== version) {
  throw new Error(`the binary reports ${reported}, expected ${version}`)
}

const stage = `./dist/${hostTarget()}`
await buildServers(`${stage}/servers`)
for (const notice of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
  await copyFile(notice, `${stage}/${notice}`)
}
await rm(OUT, { force: true, recursive: true })
await mkdir(OUT, { recursive: true })
const name = `luoicode-${hostTarget()}.tar.gz`
await Bun.$`tar -czf ${`${OUT}/${name}`} -C ${stage} ${binaryName()} servers LICENSE THIRD_PARTY_NOTICES.md`
const hash = new Bun.CryptoHasher('sha256')
hash.update(await Bun.file(`${OUT}/${name}`).arrayBuffer())
await Bun.write(`${OUT}/${name}.sha256`, `${hash.digest('hex')}  ${name}\n`)
process.stdout.write(`packaged ${OUT}/${name}\n`)
