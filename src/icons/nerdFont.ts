import { readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// These ship the symbol glyphs themselves, whatever font is picked.
const BUNDLING_TERMS = /^(?:xterm-ghostty|xterm-kitty|wezterm)$/u
const BUNDLING_PROGRAMS = /^(?:ghostty|WezTerm)$/u
const NERD_FONT = /nerd.?font|NF[MP]?-/iu

function fontDirs(env: NodeJS.ProcessEnv): string[] {
  const home = homedir()
  if (process.platform === 'darwin') {
    return [join(home, 'Library/Fonts'), '/Library/Fonts']
  }
  if (process.platform === 'win32') {
    return [
      join(env.LOCALAPPDATA ?? home, 'Microsoft/Windows/Fonts'),
      join(env.WINDIR ?? 'C:/Windows', 'Fonts'),
    ]
  }
  return [
    join(home, '.local/share/fonts'),
    join(home, '.fonts'),
    '/usr/local/share/fonts',
    '/usr/share/fonts',
  ]
}

function holdsNerdFont(dir: string): boolean {
  try {
    return readdirSync(dir, { recursive: true }).some((file) =>
      NERD_FONT.test(String(file))
    )
  } catch {
    return false
  }
}

// No terminal can be asked what it draws, so this reads the signs: a terminal that brings the
// glyphs, else a patched font installed on the machine the terminal runs on.
export function hasNerdFont(
  env: NodeJS.ProcessEnv = process.env,
  dirs: string[] = fontDirs(env)
): boolean {
  if (
    BUNDLING_TERMS.test(env.TERM ?? '') ||
    BUNDLING_PROGRAMS.test(env.TERM_PROGRAM ?? '') ||
    env.KITTY_WINDOW_ID
  ) {
    return true
  }
  // Over SSH the fonts that matter are on the other machine.
  return !env.SSH_CONNECTION && dirs.some(holdsNerdFont)
}
