import { expect, test } from 'bun:test'

import { HELP } from '../src/core/cli'
import { runUpgrade, UPGRADE_COMMAND } from '../src/core/upgrade'

async function upgrade(command: string, execPath = '/opt/tools/luoicode') {
  const written: string[] = []
  const code = await runUpgrade((text) => written.push(text), {
    command,
    execPath,
  })
  return { code, output: written.join('') }
}

test('the upgrade reruns the installer from the repository', () => {
  expect(UPGRADE_COMMAND).toContain(
    'raw.githubusercontent.com/ducan-ne/luoicode/main/install'
  )
})

test('the installer is pointed at the folder the binary runs from', async () => {
  const { code } = await upgrade('test "$LUOICODE_INSTALL_DIR" = /opt/tools')
  expect(code).toBe(0)
})

test('a failed download is a failed upgrade, not the success of the pipe', async () => {
  const { code, output } = await upgrade('false | cat')
  expect(code).toBe(1)
  expect(output).toContain('upgrade failed')
})

test('the help lists the command', () => {
  expect(HELP).toContain('luoicode upgrade')
})
