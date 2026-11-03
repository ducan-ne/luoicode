import { expect, test } from 'bun:test'

import { fixture, launch, openFile, press, untilFrame } from './helpers'

// kitty: key r (114), Alt (mods 1+2), and the ® a Mac's Option layer composes from it.
const OPTION_R_COMPOSED = '\u001B[114;3;174u'

test('Option+R reveals the file even where the terminal composes it into ®', async () => {
  const t = await launch(
    fixture({ 'a.ts': 'const a = 1\n' }),
    {},
    {},
    { kittyKeyboard: true }
  )
  await openFile(t, 'a.ts')
  await press(t, (input) => input.pressKeys([OPTION_R_COMPOSED]))
  await untilFrame(t, 'Could not open the')
  expect(t.captureCharFrame()).not.toContain('®')
})

test('Option+R sent as Alt reveals the file', async () => {
  const t = await launch(fixture({ 'a.ts': 'const a = 1\n' }))
  await openFile(t, 'a.ts')
  await press(t, (input) => input.pressKeys(['\u001Br']))
  await untilFrame(t, 'Could not open the')
})
