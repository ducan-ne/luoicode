import type { CliRendererConfig } from '@opentui/core'

export const RENDERER_OPTIONS: CliRendererConfig = {
  // Without it the terminal never hands drags over, and paints its own selection.
  enableMouseMovement: true,
  // App handles Ctrl+C: OpenTUI's own exit would bypass the unsaved-buffer prompt.
  exitOnCtrlC: false,
  targetFps: 30,
  // events + allKeysAsEscapes make a held Ctrl visible to the peek; reportText carries IME.
  useKittyKeyboard: {
    allKeysAsEscapes: true,
    alternateKeys: true,
    disambiguate: true,
    events: true,
    reportText: true,
  },
  useMouse: true,
}
