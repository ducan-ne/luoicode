export type ServerInstall =
  | { kind: 'npm'; packages: string[] }
  | { kind: 'manual'; command: string }

export type FetchableInstall = Extract<ServerInstall, { kind: 'npm' }>

export interface ServerSpec {
  id: string
  command: string[]
  filetypes: string[]
  install?: ServerInstall
  // The server's own settings shape, not luoicode's.
  settings?: unknown
}

const SCRIPT = [
  'typescript',
  'typescriptreact',
  'javascript',
  'javascriptreact',
]

const SERVERS: ServerSpec[] = [
  {
    command: ['typescript-language-server', '--stdio'],
    filetypes: SCRIPT,
    id: 'typescript',
    install: {
      kind: 'npm',
      packages: ['typescript-language-server', 'typescript@5'],
    },
  },
  {
    command: ['oxlint', '--lsp'],
    filetypes: SCRIPT,
    id: 'oxlint',
    install: { kind: 'npm', packages: ['oxlint'] },
    settings: { run: 'onType' },
  },
  {
    command: ['vscode-json-language-server', '--stdio'],
    filetypes: ['json', 'jsonc'],
    id: 'json',
    install: { kind: 'npm', packages: ['vscode-langservers-extracted'] },
    settings: {
      json: {
        schemas: [
          {
            fileMatch: ['bun.lock'],
            schema: { allowComments: true, allowTrailingCommas: true },
          },
        ],
        validate: { enable: true },
      },
    },
  },
  {
    command: ['bash-language-server', 'start'],
    filetypes: ['bash'],
    id: 'bash',
    install: { kind: 'npm', packages: ['bash-language-server'] },
  },
  {
    command: ['rust-analyzer'],
    filetypes: ['rust'],
    id: 'rust',
    install: { command: 'rustup component add rust-analyzer', kind: 'manual' },
  },
]

// In order: the first server with an answer to a request is the one that serves it.
export const servers = (): readonly ServerSpec[] => SERVERS

export function installHint(install: ServerInstall): string {
  if (install.kind === 'npm') {
    return `npm i -g ${install.packages.join(' ')}`
  }
  return install.command
}

// `install` is dropped for an overridden command — it describes the default's package.
export interface ResolvedServer {
  id: string
  command: string[]
  install?: ServerInstall
  settings?: unknown
}

const resolveOne = (
  spec: ServerSpec,
  overrides: Record<string, string[]>
): ResolvedServer | null => {
  const override = overrides[spec.id]
  const command = override ?? spec.command
  if (command.length === 0) {
    return null
  }
  return {
    command,
    id: spec.id,
    install: override ? undefined : spec.install,
    settings: spec.settings,
  }
}

export function resolveServers(
  filetype: string | undefined,
  overrides: Record<string, string[]>
): ResolvedServer[] {
  if (!filetype) {
    return []
  }
  return servers()
    .filter((server) => server.filetypes.includes(filetype))
    .map((spec) => resolveOne(spec, overrides))
    .filter((resolved) => resolved !== null)
}

export function resolveServer(
  filetype: string | undefined,
  overrides: Record<string, string[]>
): ResolvedServer | null {
  return resolveServers(filetype, overrides)[0] ?? null
}
