# winc-css-hints

为 [Winc](https://winc.si) 编辑器提供 CSS / SCSS / LESS 语言提示：补全、悬停文档、诊断、符号、导航、重命名与代码片段，由 `vscode-css-language-server`（`vscode-langservers-extracted@4.10.0`）驱动。

- 中文使用指南：[plugins/acme.css-hints/README.zh-CN.md](plugins/acme.css-hints/README.zh-CN.md)
- 英文使用指南：[plugins/acme.css-hints/README.md](plugins/acme.css-hints/README.md)
- 变更日志：[plugins/acme.css-hints/CHANGELOG.md](plugins/acme.css-hints/CHANGELOG.md)

## 目录结构

```text
plugins/acme.css-hints/   插件包（清单、本地化、片段、文档）
tools/check.mjs           清单 / 本地化 / 片段一致性校验（Node ≥ 18，无第三方依赖）
tests/smoke.mjs           可选的 stdio 冒烟测试（需本机有 vscode-css-language-server）
```

## 安装

- 插件市场：在 Winc 中搜索 `acme.css-hints`。
- ZIP：从 Release 下载 `acme.css-hints-1.0.0.zip`，在「设置 → 插件 → 添加插件」中选择该 ZIP（不要选择 GitHub 的 Source code 压缩包）。
- 诊断需要先在 Winc 配置中写入 `lsp.servers.vscode-css-language-server.settings`（写 `{"css":{},"scss":{},"less":{}}` 即可沿用默认规则），否则只有补全/悬停/导航而没有诊断；详见[使用指南](plugins/acme.css-hints/README.zh-CN.md#调整诊断规则lint)。

## 开发

```powershell
# 打包前校验
node tools\check.mjs

# 已安装 Winc 且 winc 在 PATH 中时
winc plugin check plugins\acme.css-hints
winc plugin pack  plugins\acme.css-hints -o dist\acme.css-hints-1.0.0.zip
```

## 许可证

[MIT](LICENSE)
