# The luoicode extension market

Every folder here is an extension. luoicode fetches `index.json` from this directory on
`main` and installs an extension by fetching `<id>/extension.json` — so **a merged pull
request is live for everyone**, without waiting for a luoicode release.

An extension is JSON and nothing else. Installing one runs no code, and luoicode validates
a manifest before it writes it.

## Themes and icon sets only

An extension carries `themes`, `icons` or both. Languages and language servers are not
extensions: luoicode serves a fixed set of file types (TypeScript, JavaScript, JSON,
Markdown, Rust) and their servers, compiled in. A manifest that brings neither themes
nor icons is refused.

An extension's categories — `theme`, `icons` — are **derived from what it contributes**,
never declared. They are what the extensions panel's search matches beside the name,
and `bun run extensions` writes them into `index.json`.

## An appearance extension

`themes` needs every `ui` key `src/themes/types.ts` declares, all `#rrggbb`; copy a
published palette verbatim and cite it in `description`, as the shipped ones do.
`icons` maps names, extensions and folders to a **single-cell** glyph — a two-cell
one is dropped rather than drawn, since the tree gives an icon the arrow's column.
A Nerd Font glyph counts as one cell wherever it sits, including the Material
Design Icons range above U+F0000; set `"patchedFont": true` on a theme that uses
one, which is what makes luoicode say so when the theme is picked.

A map's value is a glyph, `{ "glyph": "…", "color": "#rrggbb" }`, or the name of
an entry in `definitions` — which is how a set that gives four thousand names an
icon spells each icon out once:

```json
"icons": [{
  "id": "material",
  "patchedFont": true,
  "definitions": {
    "typescript": { "glyph": "󰛦", "color": "#0288d1" },
    "folder-src": { "glyph": "󰅩", "color": "#4caf50", "open": "󰝰" }
  },
  "extensions": { "ts": "typescript" },
  "folders": { "src": "folder-src" }
}]
```

`open` is the form a folder takes while it is expanded — a named folder needs one
or expansion stops being readable, the icon having taken the arrow's column.
`names` and `folders` are matched whole, `.gitignore` dot and all, while an
extension is written either way (`ts` and `.ts` are one key). A folder is looked
up under the plain name too, so `github` covers `.github`, `_github` and
`__github__` and a manifest lists it once.

## Adding one

1. Make a folder named after the extension id — lowercase, `[\w.-]+`, and the same as
   the manifest's `id`. It is the URL luoicode fetches and the folder it installs into.
2. Write `extension.json`. Start at `"version": "1.0.0"`.
3. Run `bun run extensions` to regenerate `index.json`, and `bun run check`.
4. Open a pull request.

To change an extension, edit its manifest and **bump `version`** — that is the only
thing that makes installed copies notice. luoicode compares semver, so `1.0.1` is an
update and `1.0.0` re-published is not. An installed copy applies the update by
itself the next time its startup check sees the new catalog — nobody is asked, so
a bumped version reaches users on their next launch.

## Testing yours before it is merged

Drop the folder straight into `$XDG_CONFIG_HOME/luoicode/extensions/` (usually
`~/.config/luoicode/extensions/`) and press `r` in the extensions panel.
That path needs no registry at all, which is why `extensionRegistry` is only worth
changing when you are serving a whole fork.

## What the tests enforce

`test/extensions-repo.test.ts` fails the build if a manifest is one luoicode would reject,
if `index.json` is stale, if two extensions claim the same theme or icon id — and, for themes, if `currentLine` or
`indentGuide` sit far enough from `bg` to read as a block rather than a hint.

Note for palette families: luoicode's palette matches a query in order, so a flavor
whose name is a prefix of another's search hits comes first in `themes`. Catppuccin
lists Mocha before Macchiato for that reason.
