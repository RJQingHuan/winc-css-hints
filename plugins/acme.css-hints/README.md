# CSS / SCSS / LESS Hints (`acme.css-hints`)

Completion, hover documentation, diagnostics, symbols, navigation, rename and common snippets for CSS, SCSS and LESS files in Winc.

- Language server: [`vscode-css-language-server`](https://github.com/hrsh7th/vscode-langservers-extracted), from the npm package `vscode-langservers-extracted@4.10.0` (MIT, not bundled with the plugin).
- The plugin is a declarative manifest only: no executable scripts. It declares language server entries, snippets, a missing-server notice and an install command.

## Features

| Capability | Status | Notes |
| --- | --- | --- |
| Completion (properties, values, at-rules) | Available | Trigger characters `/`, `-`, `:`; merged with plugin snippets |
| Hover documentation | Available | Property/value docs and reference links |
| Diagnostics (lint) | Available (needs config) | Requires minimal `settings` first, see "Adjusting diagnostics"; unknown properties/at-rules, hex color length and more |
| Document symbols (outline) | Available | Rules, at-rules, variables |
| Go to definition / find references / document highlight | Available | Includes SCSS `$variables`, LESS `@variables` and `@use`/`@import` targets |
| Rename | Available | Renames variables and their references (the server only advertises `renameProvider`; there is no `prepareRename`) |
| QuickFix (code action) | Not available | The server returns only `Command`-type actions (`_css.applyCodeAction`, rename suggestions for unknown properties) without declaring `executeCommandProvider` or handling `workspace/executeCommand`, so they cannot be applied |
| Snippets | Available | Provided by Winc's snippet engine, see the tables below |
| Color preview / color picker | Not available | Supported by the server, but the Winc client does not send color requests |
| Folding, selection range, document links | Not available | Supported by the server, but the Winc client does not send these requests |
| Formatting | Not available | The server enables it only when `initializationOptions.provideFormatter` is `true`; this plugin does not enable it |
| Signature help, semantic tokens, inlay hints | Not available | Not provided by the server |

## Supported languages

| Language (Winc language id) | Language server | Snippets |
| --- | --- | --- |
| `css` | Yes | `shared.json` (23) |
| `scss` | Yes | `shared.json` + `scss.json` (11) |
| `less` | Yes | `shared.json` + `less.json` (6) |
| `sass` (indented syntax) | **No** | None |

> Why `sass` is excluded: `vscode-css-language-server` does not know the `sass` language id and falls back to parsing as CSS, which reports false positives for the whole file; `vscode-langservers-extracted` ships no server for the indented Sass syntax either. `.sass` files keep Winc's built-in syntax highlighting.

## Installation

1. Install the plugin in one of these ways:
   - Search for `acme.css-hints` in the Winc plugin marketplace;
   - Or download `acme.css-hints-1.0.0.zip` from a Release and use "Settings → Plugins → Add plugin" with that ZIP (**not** GitHub's Source code archive);
   - Or install from a Git URL;
   - For development, register the local folder in `%APPDATA%\winc\config.json`:
     ```jsonc
     {
       "plugins": {
         "dev": ["D:\\winc-css-hints\\plugins\\acme.css-hints"]
       }
     }
     ```
     (absolute path; do not load it at the same time as an installed copy).
2. Enable the plugin and approve the process permissions it declares:
   - Language server: `vscode-css-language-server` (Windows `.exe` entry) and `vscode-css-language-server.cmd` (Windows `.cmd` entry);
   - One-click install when missing: `npm` / `npm.cmd` with the fixed arguments `install --global --ignore-scripts --no-audit --no-fund vscode-langservers-extracted@4.10.0`.
3. Make sure the "Plugins" and "Language servers" modules are enabled in Winc (`plugins.enabled` and `lsp.enabled` are treated as off when unset).

## Language server

The plugin looks up the server in this order:

1. `node_modules/.bin`, walking upward from the language server root (project-local installs win);
2. The system `PATH`.

### With Node.js / npm (recommended)

When the server is missing, Winc shows a missing-program notice. Clicking Install in the notice (after confirming) runs the same pinned command as `cle2ment.json-lsp` in the background; Winc re-probes and starts the server after the install succeeds (reopen the file or restart Winc if needed).

You can also run it manually (PowerShell / CMD / Git Bash):

```powershell
npm install --global --ignore-scripts --no-audit --no-fund vscode-langservers-extracted@4.10.0
```

Notes:

- The npm package also contains the JSON, HTML and ESLint language servers; if another version is installed globally, it is replaced.
- Remote (SSH) projects do not show the one-click install button; run the same command on the remote host.
- On Windows, npm creates `vscode-css-language-server.cmd` in its global prefix folder (the output of `npm config get prefix`, `%APPDATA%\npm\` by default); that folder must be on `PATH` for Winc to find it.

### With a standalone `.exe` only

If a standalone `vscode-css-language-server.exe` is already on `PATH` (no npm needed), switch the plugin setting `windowsServer` to `Windows (.exe)`; the install entry is then hidden.

## Settings

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `windowsServer` | choice | `""` (npm `.cmd`) | Windows only. `npm (.cmd)` runs `vscode-css-language-server.cmd --stdio`; `Windows (.exe)` runs `vscode-css-language-server.exe --stdio` |

## Adjusting diagnostics (lint)

### Configure the language sections first (required for diagnostics)

Winc answers the server's `workspace/configuration` requests from `lsp.servers.<program name>.settings`. The program name is the file name without extension, so the key is `vscode-css-language-server`; its `css`, `scss` and `less` sections map to the per-language server settings.

**Until `lsp.servers.vscode-css-language-server` settings exist, Winc answers those requests with `null`.** With the upstream `vscode-css-language-server@4.10.0`, validation then throws `Cannot read properties of null (reading 'validProperties')`; the server swallows the error, so **completion, hover and navigation keep working, but no diagnostics are reported**. Winc's declarative plugin manifest cannot inject default server settings, so add this minimal configuration once before first use (empty objects per language keep the default rules):

```jsonc
{
  "lsp": {
    "servers": {
      "vscode-css-language-server": {
        "settings": {
          "css": {},
          "scss": {},
          "less": {}
        }
      }
    }
  }
}
```

Config file locations:

- User: Windows `%APPDATA%\winc\config.json`; macOS `~/Library/Application Support/winc/config.json`; Linux `$XDG_CONFIG_HOME/winc/config.json` (or `~/.config/winc/config.json` when unset)
- Project: `<project root>/.winc/config.json`

### Customizing rules

Example (silence noise from modern CSS syntax):

```jsonc
{
  "lsp": {
    "servers": {
      "vscode-css-language-server": {
        "settings": {
          "css": {
            "lint": { "unknownAtRules": "ignore", "unknownProperties": "ignore" }
          },
          "scss": {
            "lint": { "unknownAtRules": "ignore" }
          },
          "less": {
            "lint": { "unknownAtRules": "ignore" }
          }
        }
      }
    }
  }
}
```

Lint keys (levels `ignore` / `warning` / `error`) and defaults (`vscode-langservers-extracted@4.10.0` resolves to `vscode-css-languageservice` 6.3.10; the defaults below were verified against it):

| Rule key | Default | Rule key | Default |
| --- | --- | --- | --- |
| `unknownProperties` | warning | `vendorPrefix` | warning |
| `unknownAtRules` | warning | `emptyRules` | warning |
| `fontFaceProperties` | warning | `propertyIgnoredDueToDisplay` | warning |
| `hexColorLength` | error | `argumentsInColorFunction` | error |
| `compatibleVendorPrefixes` | ignore | `duplicateProperties` | ignore |
| `importStatement` | ignore | `boxModel` | ignore |
| `universalSelector` | ignore | `zeroUnits` | ignore |
| `ieHack` | ignore | `unknownVendorSpecificProperties` | ignore |
| `important` | ignore | `float` | ignore |
| `idSelector` | ignore | | |

Other settings (inside the `css` / `scss` / `less` sections):

- `lint.validProperties`: extra property names that are not reported by `unknownProperties`;
- `completion.triggerPropertyValueCompletion`, `completion.completePropertyWithSemicolon`;
- `hover.documentation`, `hover.references`.

> **Do not delete the `vscode-css-language-server` entry or its `css` / `scss` / `less` sections.** Without them Winc answers `null` and diagnostics stop; when the entry is removed at runtime, Winc also sends `workspace/didChangeConfiguration` with `settings: null`, and `cssServer.ts`'s `updateConfiguration` does not guard against `null` (it throws when reading `settings[languageId]`), which can leave the language server misbehaving (see `CHANGELOG.md`). To go back to the default rules, keep the language sections and set them to `{"css":{},"scss":{},"less":{}}`.

## Overriding or disabling the server command

Precedence in Winc: user `lsp.commands.<language>` > plugin `languageServers`.

```jsonc
{
  "lsp": {
    // Override the CSS server command (example)
    "commands": {
      "css": ["vscode-css-language-server", "--stdio"]
    }
  }
}
```

- Disable the server for a language with `"css": false` (or an empty array).
- Disable the whole plugin in the plugin settings (no completion, diagnostics or snippets remain; built-in syntax highlighting is unaffected).

## Snippets

Snippets appear in the completion list as you type their prefix, merged with LSP completion; you can also insert them by name from Winc's snippet picker.

- User snippets (the `snippets/` folder in the config directory, `%APPDATA%\winc\snippets\` on Windows, e.g. `scss.json`) and project snippets (`<project root>/.winc/snippets/`) override plugin snippets of the **same name**; set a name to `null` to hide it.
- Bodies use tab indentation; `$1`, `${1:placeholder}` and `$0` are tab stops. Literal `$` in SCSS snippets is escaped as `\$` for Winc's snippet parser and is inserted as a normal `$`.

### Shared snippets (`css`, `scss`, `less`; 23 entries)

| Name | Prefix | Description |
| --- | --- | --- |
| Flex container | `df` | `display: flex;` |
| Flex centered container | `dfc` | Flex container centered on both axes |
| Flex column container | `dfcol` | Vertical flex container |
| Grid container | `dg` | Grid with equal columns and a gap |
| Grid centered container | `dgc` | Grid centered with `place-items: center` |
| Absolute fill | `abs0` | Absolutely positioned box filling all edges (`inset: 0`) |
| Absolute centered | `abscenter` | Absolutely positioned box centered with translate |
| Ellipsis | `ell`, `ellipsis` | Single-line text ellipsis |
| Line clamp | `ell2` | Multi-line clamp (`-webkit-line-clamp`) |
| Media query min-width | `media`, `mq` | `min-width` media query |
| Media query max-width | `mediamax` | `max-width` media query |
| Keyframes | `kf` | Fade-in `@keyframes` |
| Transition | `trans` | Transition shorthand |
| Box shadow | `shadow` | Soft drop shadow |
| Linear gradient | `gradient` | Linear gradient background |
| Clearfix | `clearfix` | `&::after` clearfix |
| Visually hidden | `sr-only` | Screen-reader-only hiding pattern |
| Font face | `fontface` | `@font-face` declaration |
| Supports block | `supports` | `@supports` block |
| Container query | `container` | `@container` block |
| Layer block | `layer` | `@layer` block |
| CSS variable value | `var` | `var(--name, fallback)` with a fallback |
| Aspect ratio | `aspect` | Preferred aspect ratio |

### SCSS-only snippets (`scss`; 11 entries)

| Name | Prefix | Description |
| --- | --- | --- |
| Scss mixin | `mixin`, `@mixin` | Declare a `@mixin` |
| Scss include | `include`, `@include` | `@include` a mixin |
| Scss function | `function`, `@function` | Declare a `@function` returning its argument |
| Scss use | `use`, `@use` | `@use` a module with a namespace |
| Scss forward | `forward`, `@forward` | `@forward` a module |
| Scss each loop | `each`, `@each` | `@each` loop over a list or map |
| Scss for loop | `for`, `@for` | `@for` numeric loop |
| Scss if else | `if`, `@if` | `@if` / `@else` branch |
| Scss extend | `extend`, `@extend` | Extend a placeholder selector |
| Scss placeholder | `placeholder` | Declare a `%name` placeholder |
| Scss map variable | `map` | Declare a map variable |

### LESS-only snippets (`less`; 6 entries)

| Name | Prefix | Description |
| --- | --- | --- |
| Less variable | `@var`, `lvar` | Declare `@name: value;` |
| Less mixin | `mixin` | Declare a mixin |
| Less mixin call | `call`, `mcall` | Call a mixin |
| Less guarded mixin | `when` | Mixin with a `when` guard |
| Less each | `each` | Iterate a list with `each()` |
| Less import reference | `import-ref` | `@import (reference)` |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No completion, diagnostics or snippets at all | Make sure the "Plugins" and "Language servers" modules are enabled, the plugin is enabled and its 4 process permissions are approved |
| `vscode-css-language-server` not found | Install Node.js and npm, click Install in the notice, or run `npm install --global --ignore-scripts --no-audit --no-fund vscode-langservers-extracted@4.10.0`; check `where vscode-css-language-server` and that the folder from `npm config get prefix` is on `PATH` |
| Installed but still reported missing | Reopen the file or restart Winc (the server is re-probed when a file is opened); make sure `npm prefix -g`'s bin folder is on `PATH` |
| Completion works but there are no diagnostics | First make sure `lsp.servers.vscode-css-language-server.settings` exists with `css` / `scss` / `less` sections (see "Adjusting diagnostics"); then check that the language servers module is on, `lsp.commands.<lang>` is not `false`, and the project does not disable/restrict LSP; confirm the lint rule is not set to `ignore` |
| Modern CSS reported as `unknownAtRules` / `unknownProperties` | Set those rules to `ignore` as shown in "Adjusting diagnostics" |
| Server misbehaves or diagnostics vanish after editing `lsp.servers` | Do not delete `settings` or its language sections; set them to `{"css":{},"scss":{},"less":{}}` and restart Winc to recover |
| `.cmd` fails to start (blocked by antivirus or execution policy) | Use a standalone `vscode-css-language-server.exe` on `PATH` and select `Windows (.exe)`; install to a path without spaces or non-ASCII characters |
| Remote project missing the server | One-click install is not offered for remote projects; run the same npm command on the remote host |
| Using a JSON plugin (e.g. `cle2ment.json-lsp`) alongside | Both share the same npm package pinned to `4.10.0`; server processes are separate and permissions are approved separately, so they do not interfere |

## Verification sample

`demo.scss`:

```scss
$primary: #3366ff;

.button {
  color: $primary;
  colr: red;
}
```

0. Add the minimal `{"css":{},"scss":{},"less":{}}` settings described in "Adjusting diagnostics"; otherwise steps 3 and 6 show no diagnostics.
1. Inside `.button`, type `disp`: `display` is suggested; type `display: fl`: values such as `flex` are suggested.
2. Hover over `color`: documentation is shown.
3. `colr: red;` gets an `unknownProperties` diagnostic.
4. With the cursor on `$primary`: go to definition, find references, document highlight and rename all work; renaming updates both occurrences.
5. Type `ell` on an empty line: the `Ellipsis` snippet appears and inserts the three-line ellipsis pattern with the cursor at the end.
6. In a `demo.css` file, `color: #12;` reports a `hexColorLength` error; after setting `css.lint.unknownProperties` to `ignore`, the `colr: red;` diagnostic disappears while `#12` is still reported.

## License and credits

- Released under the [MIT License](LICENSE).
- The [`vscode-langservers-extracted`](https://github.com/hrsh7th/vscode-langservers-extracted) and [`vscode-css-languageservice`](https://github.com/microsoft/vscode-css-languageservice) dependencies are MIT-licensed; users install them locally via npm and they are not redistributed with this plugin.
- The manifest structure and install guidance follow the community plugin [`cle2ment.json-lsp`](https://github.com/Cle2ment/winc-json-lsp).
