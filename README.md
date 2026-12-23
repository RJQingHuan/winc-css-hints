# winc-css-hints

CSS / SCSS / LESS hints for the [Winc](https://winc.si) editor: completion, hover documentation, diagnostics, symbols, navigation, rename and snippets, powered by `vscode-css-language-server` (`vscode-langservers-extracted@4.10.0`).

- Chinese guide: [plugins/acme.css-hints/README.zh-CN.md](plugins/acme.css-hints/README.zh-CN.md)
- English guide: [plugins/acme.css-hints/README.md](plugins/acme.css-hints/README.md)
- Changelog: [plugins/acme.css-hints/CHANGELOG.md](plugins/acme.css-hints/CHANGELOG.md)

## Layout

```text
plugins/acme.css-hints/   plugin package (manifest, locales, snippets, docs)
tools/check.mjs           consistency checks for the manifest, locales and snippets (Node >= 18, no deps)
tests/smoke.mjs           optional stdio smoke test against a local vscode-css-language-server
```

## Install

- Marketplace: search for `acme.css-hints` in Winc.
- ZIP: download `acme.css-hints-1.0.0.zip` from a Release and choose it in "Settings → Plugins → Add plugin" (do not use GitHub's Source code archive).
- Diagnostics require `lsp.servers.vscode-css-language-server.settings` in your Winc config (`{"css":{},"scss":{},"less":{}}` keeps the default rules); without it completion, hover and navigation work but no diagnostics are reported. See the [guide](plugins/acme.css-hints/README.md#adjusting-diagnostics-lint).

## Development

```powershell
# validate before packing
node tools\check.mjs

# with Winc installed on PATH
winc plugin check plugins\acme.css-hints
winc plugin pack  plugins\acme.css-hints -o dist\acme.css-hints-1.0.0.zip
```

## License

[MIT](LICENSE)
