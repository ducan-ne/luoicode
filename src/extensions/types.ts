import type { IconTheme } from '../icons'
import type { Theme } from '../themes'

export type ExtensionCategory = 'theme' | 'icons'

export const CATEGORIES: ExtensionCategory[] = ['theme', 'icons']

export interface Extension {
  id: string
  name: string
  version: string
  description: string
  source: string
  disabled: boolean
  themes: { id: string; theme: Theme }[]
  icons: IconTheme[]
  categories: ExtensionCategory[]
}

export interface ExtensionProblem {
  source: string
  reason: string
}

export interface ExtensionLoad {
  extensions: Extension[]
  problems: ExtensionProblem[]
}
