import { copyFile, mkdir, rm } from 'node:fs/promises'

import { binaryName, buildTarget } from '../build'
import { buildServers } from './servers'

const REPO = 'ducan-ne/luoicode'
// The one platform that is released. Others wait for a pipeline with a runner each.
const TARGET = 'darwin-arm64'
const OUT = './dist/release'

const publish = process.argv.includes('--publish')
const { version } = await Bun.file('./package.json').json()
const tag = `v${version}`

const changes = await Bun.$`git status --porcelain`.text()
if (publish && changes.trim()) {
  throw new Error('commit first: the release tag must name what was built')
}

const binary = await buildTarget(TARGET, version)
const reported = await Bun.$`${binary} --version`.text()
if (reported.trim() !== version) {
  throw new Error(`the binary reports ${reported}, expected ${version}`)
}

const stage = `./dist/${TARGET}`
await buildServers(`${stage}/servers`)
for (const notice of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
  await copyFile(notice, `${stage}/${notice}`)
}
await rm(OUT, { force: true, recursive: true })
await mkdir(OUT, { recursive: true })
const name = `luoicode-${TARGET}.tar.gz`
await Bun.$`tar -czf ${`${OUT}/${name}`} -C ${stage} ${binaryName(TARGET)} servers LICENSE THIRD_PARTY_NOTICES.md`
await Bun.$`shasum -a 256 ${name} > ${`${name}.sha256`}`.cwd(OUT)
process.stdout.write(`packaged ${OUT}/${name}\n`)

if (publish) {
  const head = await Bun.$`git rev-parse HEAD`.text()
  const commit = head.trim()
  await Bun.$`gh release create ${tag} ${`${OUT}/${name}`} ${`${OUT}/${name}.sha256`} --repo ${REPO} --target ${commit} --title ${tag} --generate-notes`
}
