import { render } from '@opentui/solid'

import { RENDERER_OPTIONS } from './app/rendererOptions'
import { Root } from './app/Root'
import { releaseAssetRoot } from './core/assets'
import type { LaunchMode, Target } from './core/cli'
import {
  loadConfig,
  loadProjectConfig,
  readDisabledExtensions,
  resolveConfig,
} from './core/config'
import { divertWarnings } from './core/warnings'
import { loadExtensions } from './extensions'
import { setTheme } from './themes'

export async function main(target: Target, mode?: LaunchMode): Promise<void> {
  // The staged root existed only for @opentui/core's own import; later lookups use the bundle.
  releaseAssetRoot()

  // Before the renderer takes the screen: from here on stderr is the editor.
  divertWarnings()

  const { rootDir, openFile } = target

  // Before the config: a validator drops a theme whose extension has not registered it yet.
  loadExtensions(rootDir, readDisabledExtensions(rootDir))

  // Before the first render, or it paints in the user's theme and then repaints.
  const config = loadConfig()
  const project = loadProjectConfig(rootDir)
  setTheme(resolveConfig(config, project).theme)

  await render(
    () => (
      <Root
        rootDir={rootDir}
        openFile={openFile}
        openLine={target.line}
        openCol={target.col}
        mode={mode}
        initialConfig={config}
        initialProject={project}
        reloadConfig={loadConfig}
      />
    ),
    RENDERER_OPTIONS
  )
}
