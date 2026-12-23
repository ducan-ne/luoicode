# luoicode

An opinionated code editor for the terminal. File tree, tabs, search, git, review notes and
language servers — keyboard and mouse.

![luoicode editing a TypeScript file](./screenshot.png)

## Install

macOS on Apple silicon. One executable, no Node or Bun needed.

```bash
curl -fsSL https://raw.githubusercontent.com/ducan-ne/luoicode/main/install | bash
```

This puts `luoicode` and its short name `lc` in `~/.local/bin`.

```bash
luoicode upgrade           # to the latest GitHub release
luoicode diffs [path]      # open on the uncommitted changes
luoicode git [path]        # open on the source-control panel
```

Set `LUOICODE_INSTALL_DIR` to install elsewhere. Pin a version with `| bash -s -- --version 0.1.0`,
or leave your shell config alone with `--no-modify-path`.

## Light on memory

luoicode is compiled ahead of time to machine code (`bun build --compile --aot`), so there is
no JavaScript JIT to warm up or to hold in memory. The same source, built with and without it:

| | without AOT | **luoicode (AOT)** | |
| --- | --- | --- | --- |
| Memory, one file open | 54 MB | **25 MB** | 54% less |
| First frame with code on screen | 188 ms | **83 ms** | 2.3× faster |
| Binary size | 155 MB | **104 MB** | 33% smaller |

<sub>v0.1.0 on an M1 Pro, macOS 27, Bun 1.5.0. Medians of 20 launches opening one TypeScript
file, language servers off. Memory is the physical footprint 4 s after launch. Language
servers are separate processes and come on top.</sub>

## Open a project

```bash
luoicode                  # the current directory
luoicode ./my-app         # a directory
luoicode src/main.ts      # a single file
luoicode src/main.ts:42:7 # …at line 42, column 7
```

## The basics

A **file tree** on the left, **tabs** along the top and the **editor**. The status bar —
the branch, unsaved state and cursor position — is off by default; turn it on in settings
→ Appearance → Status bar. With it off, a message floats at the bottom right for a few
seconds instead.

- `Tab` moves from the tree to the editor, `Esc` moves back. In the tree: `↑` `↓` to move,
  `→` `←` to open and close folders, `Enter` to open a file.
- Opening a file from the tree previews it: the tab is *italic* and the next file you open
  takes its place. Double-click it, or start editing, and it stays.
- `F1` opens the command palette — every feature is in there, so no shortcut has to be
  remembered. `Ctrl+K` lists every key that works right now.
- The mouse works throughout. Selecting code copies it — including to the clipboard of the
  machine you are SSH'd from.

## Shortcuts

| Key | Does |
| --- | --- |
| `F1` or `Ctrl+Shift+P` | Command palette |
| `Ctrl+P` or `Ctrl+O` | Open any file in the project (fuzzy) |
| `Ctrl+K` | Peek at every key for the pane you are in |
| `Ctrl+T` | Switch between open tabs |
| `Ctrl+S` | Save |
| `Ctrl+F` | Find in this file (`Tab` adds replace) |
| `Ctrl+Shift+F` | Find in the whole project (`Ctrl+R` too, outside vim mode) |
| `Ctrl+G` | Go to line |
| `Ctrl+N` | New file |
| `Ctrl+W` | Close tab |
| `Ctrl+Shift+B` | Show / hide the sidebar |
| `Ctrl+B` / `F12` | Go to definition |
| `Opt+R` | Reveal the file in Finder (File Explorer, the file manager) |
| `Ctrl+Q` | Quit |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Copy / cut / paste (system clipboard, OSC52 over SSH) |
| `Ctrl+U` | Delete to the start of the line — what macOS terminals send for `Cmd+Delete` |
| `Ctrl+/` or `Ctrl+L` | Toggle comment |
| `Opt+↑` / `↓` | Move line or selection |
| `Opt+Shift+↑` / `↓` | Duplicate line or selection |
| `Ctrl+Shift+T` | Reopen closed tab |
| `F8` / `Shift+F8` | Next / previous problem |
| `Ctrl+Shift+[` / `]` | Previous / next tab (`Ctrl+Opt+←` / `→` without the kitty protocol) |
| `Ctrl+Shift+C` | Copy the path of this file |
| `Ctrl+Shift+G` | Source control panel |
| `Ctrl+Shift+R` | Review panel |
| `Ctrl+Shift+A` | Note this line for a review |
| `Ctrl+Shift+M` | Markdown: rendered / source |
| `Ctrl+Shift+X` | Extensions panel |
| `Ctrl+Opt+W` | Switch workspace (worktrees + recent folders) |

In the tree: `a` new file, `A` new folder, `r` rename, `d` delete, `x` cut, `c` copy,
`p` paste here, `Shift+↑`/`↓` select several rows, `[` / `]` resize the sidebar.

`Ctrl+C` copies when text is selected and quits when nothing is. A second modifier is
`Ctrl+Shift`, which needs a terminal speaking the kitty keyboard protocol (Ghostty, kitty,
WezTerm, iTerm2 with it turned on). Elsewhere `Ctrl+Shift` arrives as plain `Ctrl`, so each
of those chords also answers to `Ctrl+Opt` — `Ctrl+Opt+F` is find in project everywhere.
`Opt` is Option (⌥) on macOS, `Alt` everywhere else.

Non-English layouts, dead keys and IMEs work: shortcuts follow the physical key, typing
follows the text your layout produces. On macOS, configuring Option solely as a Meta key
prevents character entry.

## Search

`Ctrl+F` searches the open file, `Ctrl+Shift+F` the project. Whatever you had selected is
already in the box, and the panel reopens with the query and position you left it on.
Results are grouped by file with the hit previewed in context; `Tab` folds a file.

`Tab` in file search opens the replace field (*Find → Replace in project* for the
project): `Enter` replaces the selected match, `Ctrl+A` every match. `Ctrl+C`, `Ctrl+W`
and `Ctrl+R` toggle case-sensitive, whole-word and regex matching.

## Files

`x` picks a file or folder up, `c` copies, `p` drops it in the folder you are on — paste
onto a *file* and it lands beside it. Nothing is overwritten: a taken name gets a `copy`
suffix. Open tabs, unsaved edits and expanded folders follow whatever you move or rename,
and bulk operations run in the background.

## Git

Changed lines are marked in the gutter and beside the scrollbar; files in the tree carry
`M` `A` `U` `D` marks, and the status bar shows the branch and its distance from upstream
(`⎇ main ↑2 ↓1 ~3`). Work done in another terminal shows up without a restart.

`Ctrl+Shift+G` swaps the sidebar for a source-control panel: `↑↓` walks the changes and
opens the diff beside it, `a` stacks every file in one scrollable page, `c` commits,
`d` discards, `p` pushes, `b` switches branch, `s` syncs, `g` opens the commit graph.
Pull, fetch, stash, undo-commit, branch comparison, worktrees and conflict resolution are
in the palette.

`P` opens the branch's GitHub pull request on the same diff page, with GitHub's own
*viewed* checkboxes: `Space` on a file marks it viewed on github.com and folds it, as the
web does, and `o` opens the pull request in the browser. It goes through the
[GitHub CLI](https://cli.github.com) — `gh auth login` once and there is nothing to configure.

## Review

`Ctrl+Shift+A` notes the line or selection under the cursor as an **issue**, **suggestion**,
**question** or **note**, shown as `◆` in the gutter and after the line. `Ctrl+Shift+R`
opens the panel: `↑↓` pages the file beside the list and opens the remark as a card under
its line, `r` answers one (making a thread), `Backspace` drops one.

Notes live in `review.json` beside the config, keyed by project — **an agent can read and
answer them while luoicode is open**, and the panel updates as it writes. Nothing goes over a
network: there is no forge to configure and no token to set.

## Settings

`F1` → `Settings`: one row per option, `←→` steps the value, `Enter` opens a filterable
list. Changes apply immediately and persist. Or edit `~/.config/luoicode/config.json`, which a
project can override in `<project>/.luoicode/settings.json`.

| Setting | Default | |
| --- | --- | --- |
| `theme` | `"dark"` | `dark` and `light` ship with luoicode; ayu, catppuccin, dracula, everforest, gruvbox, kanagawa, nord, one-dark, rosé pine, solarized, tokyo night and more are one install away in the [market](#extensions) |
| `transparent` | `false` | leave the editor, tab strip and sidebar unpainted, for a translucent terminal |
| `iconTheme` | `"none"` | file icons: `unicode`, or a set from the market — `nerd-icons` needs a patched font |
| `tabSize` | `2` | 1–16 |
| `cursorStyle` | `"block"` | `block`, `line` or `underline` (vim mode overrides it) |
| `wrap` | `true` | `false` keeps each line on one row |
| `scrollPastEnd` | `true` | scroll on past the last line |
| `vim` | `false` | normal / insert / visual modes, `hjkl w b 0 $ gg G`, `f t F T`, counts, `i a o`, `x dd dw cw`, `v` + `d y c`, `yy p P`, `u` / `Ctrl+R` |
| `sidebarWidth` | `"auto"` | a quarter of the window, or pin 15–80 columns |
| `sidebarPosition` | `"left"` | which side the sidebar sits on |
| `trimOnSave` | `false` | strip trailing spaces, end the file with one newline |
| `autoSaveOnBlur` | `true` | save unsaved tabs on tab switch or window blur |
| `showDotfiles` | `true` | `false` hides dotfiles in the tree |
| `respectGitignore` | `false` | `true` hides git-ignored files in the tree |
| `diffView` | `"inline"` | `inline` or `split` |
| `reviewInline` | `true` | `false` keeps review notes out of the text |
| `extensionUpdates` | `true` | check the market at startup; `false` never contacts it |
| `checkUpdates` | `true` | check GitHub for a newer luoicode at startup; `false` never does, and `luoicode upgrade` still works |
| `extensionRegistry` | luoicode's own | point it at a fork if you keep your own market |

luoicode remembers each project's open tabs, active file and expanded folders. `Ctrl+Opt+W`
switches to another folder — every worktree of the open repositories, then every folder
luoicode has been opened on.

## Languages

luoicode highlights `.ts`, `.tsx`, `.js`, `.jsx`, `.json`, `.md`, `.rs` and shell scripts (`.sh`, `.bash`, `.zsh`, `.zshrc`, …), and opens everything
else as plain text. The colours come from [`@pierre/highlights`](https://diffs.com/highlights),
a set of fast hand-written lexers, so a multi-megabyte file colours in milliseconds.

Language servers, when they are installed: **typescript-language-server** (or `tsc --lsp`
for a TypeScript 7 project; [tsrs](https://github.com/oxc-project/tsrs) instead of either whenever the project or your `PATH` has it), **oxlint**, **vscode-json-language-server**,
**bash-language-server** and **rust-analyzer**. A release ships the JSON and Bash servers compiled; luoicode offers to install the other npm ones the first time a file needs them.
A file can have several servers, and luoicode runs all of them, so oxlint reports beside the
TypeScript server.

## Extensions

Extensions are themes and file-icon sets. The market is a folder in this repository that
luoicode reads directly, so a new theme reaches you when its pull request merges, not when
luoicode next releases.

`Ctrl+Shift+X` opens the extensions panel: `/` searches what you have and what the market
offers alike, `Enter` installs (or toggles an installed one), `Backspace` uninstalls, `u`
updates everything.

An extension is a JSON manifest — installing one runs nothing. Write your own into
`~/.config/luoicode/extensions/<name>.json`, or a project's `<project>/.luoicode/extensions/`, and
press `r` in the panel. An `id` matching a theme already registered replaces it — that is
how to repaint `dark`.

[`extensions/README.md`](https://github.com/ducan-ne/luoicode/tree/main/extensions) has the full
shape, and contributing one is a JSON file and a pull request.

## Credits

luoicode is a fork of [druk](https://github.com/letstri/druk) by
[Valerii Strilets](https://github.com/letstri), MIT licensed. The editor is their work; this
repository is an opinionated take on it.
