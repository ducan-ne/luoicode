import { describe, expect, test } from 'bun:test'

import { fixture, launch, press, toggleSidebar } from './helpers'

describe('sidebar', () => {
  test('Ctrl+Shift+B hides and shows the tree', async () => {
    const t = await launch(fixture({ 'alpha.ts': 'const a = 1\n' }))
    expect(t.captureCharFrame()).toContain('LUOICODE-')

    await toggleSidebar(t)
    expect(t.captureCharFrame()).not.toContain('LUOICODE-')

    await toggleSidebar(t)
    expect(t.captureCharFrame()).toContain('LUOICODE-')
  })

  test('typing goes to the editor while the sidebar is hidden', async () => {
    const t = await launch(fixture({ 'alpha.ts': 'const a = 1\n' }))
    await press(t, (input) => input.pressArrow('down'))
    await press(t, (input) => input.pressEnter())
    await toggleSidebar(t)
    await press(t, (input) => input.typeText('X'))
    expect(t.captureCharFrame()).toContain('X')
  })
})
