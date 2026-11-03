export interface Language {
  id: string
  label: string
  // The @pierre/highlights lexer that paints it.
  lexer: string
  // With the dot.
  extensions: string[]
  filenames?: string[]
  lineComment?: string
}

const LANGUAGES: Language[] = [
  {
    extensions: ['.ts', '.mts', '.cts'],
    id: 'typescript',
    label: 'ts',
    lexer: 'ts',
    lineComment: '//',
  },
  {
    extensions: ['.tsx'],
    id: 'typescriptreact',
    label: 'tsx',
    lexer: 'tsx',
    lineComment: '//',
  },
  {
    extensions: ['.js', '.mjs', '.cjs'],
    id: 'javascript',
    label: 'js',
    lexer: 'js',
    lineComment: '//',
  },
  {
    extensions: ['.jsx'],
    id: 'javascriptreact',
    label: 'jsx',
    lexer: 'jsx',
    lineComment: '//',
  },
  { extensions: ['.json'], id: 'json', label: 'json', lexer: 'json' },
  {
    extensions: ['.jsonc'],
    filenames: ['bun.lock', 'tsconfig.json', 'jsconfig.json'],
    id: 'jsonc',
    label: 'jsonc',
    lexer: 'jsonc',
    lineComment: '//',
  },
  {
    extensions: ['.md', '.markdown'],
    id: 'markdown',
    label: 'md',
    lexer: 'markdown',
  },
  {
    extensions: ['.sh', '.bash', '.zsh', '.ksh'],
    filenames: [
      '.bash_aliases',
      '.bash_logout',
      '.bash_profile',
      '.bashrc',
      '.kshrc',
      '.profile',
      '.zlogin',
      '.zlogout',
      '.zprofile',
      '.zshenv',
      '.zshrc',
    ],
    id: 'bash',
    label: 'sh',
    lexer: 'bash',
    lineComment: '#',
  },
  {
    extensions: ['.rs'],
    id: 'rust',
    label: 'rs',
    lexer: 'rust',
    lineComment: '//',
  },
]

const byId = new Map(LANGUAGES.map((language) => [language.id, language]))

export const languages = (): readonly Language[] => LANGUAGES

export const languageFor = (
  filetype: string | undefined
): Language | undefined => (filetype ? byId.get(filetype) : undefined)

export const languageLabel = (filetype: string): string =>
  languageFor(filetype)?.label ?? filetype

export const commentPrefix = (
  filetype: string | undefined
): string | undefined => languageFor(filetype)?.lineComment

// A whole name beats an extension: `tsconfig.json` is jsonc, not json.
export function filetypeForName(name: string): string | undefined {
  const lower = name.toLowerCase()
  const named = LANGUAGES.find((language) =>
    language.filenames?.includes(lower)
  )
  if (named) {
    return named.id
  }
  return LANGUAGES.find((language) =>
    language.extensions.some((ext) => lower.endsWith(ext))
  )?.id
}
