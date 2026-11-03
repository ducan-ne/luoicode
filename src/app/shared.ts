import type { Lsp } from './lsp'
import type { Market } from './market'
import type { ProjectBuffers } from './projectBuffers'
import type { PromptSlot } from './prompts'
import type { RexPanes } from './rexPanes'
import type { SettingsStores } from './settings'
import type { Status } from './status'

// What the main view builds once and every Rex side pane draws from.
export interface SharedProject {
  buffers: ProjectBuffers
  settings: SettingsStores
  lsp: Lsp
  market: Market
  rexPanes: RexPanes
}

// The Rex splits as one view asks for them: beside itself.
export interface ViewPanes {
  openToSide: (path: string | null) => Promise<void>
  openTerminal: () => Promise<void>
}

// A side pane: the Rex block it is drawn in, and how it goes away.
export interface PaneHost {
  id: string
  block: string | null
  close: () => void
}

// A project-wide controller speaks to whichever view was last used.
export function routedStatus(project: ProjectBuffers, own: Status): Status {
  const target = () => project.active()?.status ?? own
  return {
    busy: () => target().busy(),
    claimBusy: (next) => target().claimBusy(next),
    say: (msg, tone) => target().say(msg, tone),
    setBusy: (next) => target().setBusy(next),
    status: () => target().status(),
    whileFree: (run) => target().whileFree(run),
  }
}

export function routedPrompts(
  project: ProjectBuffers,
  own: PromptSlot
): PromptSlot {
  const target = () => project.active()?.prompts ?? own
  return {
    prompt: () => target().prompt(),
    setPrompt: (prompt) => target().setPrompt(prompt),
  }
}
