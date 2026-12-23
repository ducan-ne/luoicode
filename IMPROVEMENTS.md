# Improvements & roadmap

What is worth building, fixing or removing next. Items are ticked off in the change that
ships them (see AGENTS.md § "Keep this file current").

**Last reviewed:** 2026-09-21 against `main` @ `f2a6e34`. Baseline: **v1.31.1**.

---

## 1. Open debt

| Area | Problem |
| --- | --- |
| `ui/EditorPane.tsx` (3430 lines) | The one grab bag left: highlighting, scrollbar and tracks, folds, the problem card, the completion menu, selection and the OpenTUI overrides all live here. Split along those lines, not by line count |
| `core/git.ts` (1996 lines) | Queries, mutations, remote/forge URLs, the graph and the error table in one module. The error table and `forgeCommitUrl` are the easy lifts |
| Git queries are still `spawnSync` | Four of them, on the render loop. Fine on this repository, felt on a large monorepo |
| Project search walks synchronously | `searchProject` / `planProjectReplace` traverse and read every file inside a memo. Bounded by `DEFAULT_LIMIT` and a 140 ms debounce, so it has not bitten — a background walk with progressive results is the fix when it does |
| Windows is shipped but unexercised | No Windows job in CI beyond the release build, and path separators are easy to get wrong (`sep`, not `/`) |
| Keymap has three sources | `keys.ts` + `keyboard.ts` + `commands.ts` must agree by hand; a binding added to one and not the others simply does nothing |
| One LSP client per server id | The command is resolved from the *first* file opened for that id (`spawnFor`), so a monorepo mixing TypeScript 5 and 7 keeps whichever server that file wanted. The fix is a client per workspace package — a lifecycle change, not a guard |
| An abandoned LSP request is dropped, not cancelled | `request` carries a 30s deadline, so nothing hangs, but closing the completion menu sends no `$/cancelRequest` and the server keeps working on it |
| `workspace/configuration` ignores `section` | Every item is answered with the same settings object. Right for oxlint, wrong for a server asking about two sections at once |
| `review.json` is read-modify-written | `saveNotes` re-reads and keeps ids it did not know about, so an agent's note survives; nothing locks the file between that read and the `writeAtomic`, so two saves in the same instant leave the later one's view |

## 2. Missing features, roughly in order of how often they are wanted

### Language intelligence
Definition, references, implementation, type definition, document and workspace symbols,
the calls of a symbol, completion, diagnostics and format-on-save all ship. What the protocol still offers and luoicode
does not ask for:

| Item | Effort |
| --- | --- |
| Hover — a symbol's type and doc under the caret, in the problem card's box | M |
| Rename symbol across the project (`textDocument/rename` + `prepareRename`) | M |
| Signature help while typing a call | M |
| Code actions / quick fixes on a diagnostic | L |

### Editing
| Item | Effort |
| --- | --- |
| Bracket match and jump | M |
| Expand / shrink selection (needs a syntax tree; highlighting is lexers, so it would bring one) | L |
| Select all matches in the file (the multi-cursor half worth having) | L |
| Spaces vs tabs, detect indent, EditorConfig — only `tabSize` exists today | M |
| Join / sort / trim a selection | S |
| Block comments for HTML and CSS (line comments only today) | S |

### Git
| Item | Effort |
| --- | --- |
| Stage / discard a **hunk** from the diff — whole files only today | L |
| Blame on demand | M |
| Async status for large repositories | M |

### Search
| Item | Effort |
| --- | --- |
| User exclude globs | M |
| Search history beyond the one remembered query per scope | S |
| Progressive project search (see §1) | M |

### Navigation
| Item | Effort |
| --- | --- |
| Recent files picker | M |
| Split panes — after `EditorPane` is split | XL |
| Zen mode | S |

### Vim
`%`, `*`/`#`, `/` `?` `n` `N`, `.`, marks, the jump list, visual block, macros and `:`.
Registers, operators, text objects and `Ctrl-d/u` are in.

### Product
| Item | Effort |
| --- | --- |
| JSON Schema for `config.json` and `.luoicode/settings.json` | M |
| Windows terminal matrix in CI | M |
| Perf budgets in CI (startup, first frame, a large-file open) | M |
| Telemetry: none, deliberately, and documented as such | — |

## 2b. Rex-native luoicode, in layers

The goal is neorex's arrangement (github.com/alexrlocke/neorex) for luoicode: one luoicode process
behind every Rex pane it opens, so an editor split, the palette and the pickers are real
Rex panes and floating layers sharing buffers, undo and language servers. Rex is driven
through its control API — JSON over a WebSocket on the Unix socket `REX_SERVER` names,
protocol `rex.control.v1`; `rex api list` / `rex api describe <method>` are the reference.

| Layer | What | State |
| --- | --- | --- |
| 0 | `src/rex/` client (`connectRex`, its own WebSocket framing — Bun's client ignores `unix`) and `createRexSession` (`src/app/rex.ts`): focus leaving luoicode's block is a blur for auto-save | done |
| 1 | Pane transport: `luoicode pane <socket> <id>` relays its raw tty to the main process (`src/rex/paneClient.ts`, `paneServer.ts`), which gives each pane a renderer whose `NativeSession` shares the main one's Context, so the one syntax style serves both | done |
| 2 | "Open file to the side" (`Ctrl+\\`) as a Rex split; a pane closed in Rex or with Ctrl+Q closes its view and its block; "Open terminal below" | done |
| 3 | The side pane as a whole luoicode: `<App shared pane/>` over the shared buffer store, config stores, language servers and market, with its own tabs, tree, git panel and overlays | done |
| 4 | Palette and pickers in a Rex floating layer (`session.new_layer`), closed with `session.close_layer` | not started |
| 5 | Shared undo across views (the textarea's history is per renderable), and light/dark from Rex's mode 2031 | not started |

What made layers 1 and 3 cheap: `new NativeSession(sink, {}, owner)` shares the owner's
`ResourceContext`, and a side pane is a second Solid root reading the first one's signals,
so no controller had to move out of `<App/>` — the project-wide ones are handed in instead.

## 3. Not now

- Interactive rebase, mergetool, a full git client. luoicode is git-lite on purpose.
- Replacing Neovim. Vim mode is a power option, not the product.
- A plugin API that runs code. Extensions are JSON manifests, which is what lets the
  compiled binary need no loader.
- Remote / SSH editing, a debugger, an integrated terminal.
