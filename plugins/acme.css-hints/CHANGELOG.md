# Changelog

All notable changes to this plugin are documented in this file.

## 1.0.0 — 2026-12-22

- Integrate `vscode-css-language-server` (from `vscode-langservers-extracted@4.10.0`) for CSS, SCSS and LESS: completion, hover documentation, diagnostics, document symbols, definition / references / document highlight and rename.
- Add snippets: 23 shared (CSS / SCSS / LESS), 11 SCSS-only and 6 LESS-only.
- Add a missing-server notice with a confirmed npm global install command (`install-server`); on Windows the entry can be switched between `.cmd` and `.exe`.
- Provide English and Simplified Chinese localization and bilingual README.
- Note: QuickFix is not usable with this server version. `textDocument/codeAction` returns only `Command`-type actions (`_css.applyCodeAction`, rename suggestions for unknown properties), while the server declares no `executeCommandProvider` and does not handle `workspace/executeCommand`. The server also does not implement `textDocument/prepareRename`; `textDocument/rename` itself works.
- Known requirement (upstream behavior): Winc answers `workspace/configuration` with `null` until `lsp.servers.vscode-css-language-server.settings` exists, and `vscode-css-language-server@4.10.0` then fails validation silently, so **no diagnostics are reported** (completion, hover and navigation still work). Declarative manifests cannot inject server defaults; add `{"css":{},"scss":{},"less":{}}` under `settings` once to enable diagnostics. Deleting the entry or its language sections makes the server throw on `workspace/didChangeConfiguration` (`settings: null`); see the README.
