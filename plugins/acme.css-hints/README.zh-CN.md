# CSS / SCSS / LESS 提示（`acme.css-hints`）

为 Winc 中的 CSS、SCSS、LESS 文件提供补全、悬停文档、诊断、符号、导航、重命名与常用代码片段。

- 语言服务器：[`vscode-css-language-server`](https://github.com/hrsh7th/vscode-langservers-extracted)，来自 npm 包 `vscode-langservers-extracted@4.10.0`（MIT，不随插件分发）。
- 插件本身是纯声明式清单：不含可执行脚本，只声明语言服务器入口、代码片段、缺失提示与安装命令。

## 功能

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 补全（属性、属性值、at 规则） | 可用 | 触发字符 `/`、`-`、`:`；与插件代码片段合并展示 |
| 悬停文档 | 可用 | 属性/值说明与参考链接 |
| 诊断（lint） | 可用（需先配置） | 需先写入最小 `settings`，见「调整诊断规则」；未知属性、未知 at 规则、颜色长度等 |
| 文档符号（大纲） | 可用 | 样式规则、at 规则、变量等 |
| 转到定义 / 查找引用 / 文档高亮 | 可用 | 包括 SCSS `$变量`、LESS `@变量`、`@use`/`@import` 目标 |
| 重命名 | 可用 | 重命名变量及其引用（服务器只声明 `renameProvider`，未提供 `prepareRename`） |
| QuickFix（code action） | 不可用 | 服务器只返回 `Command` 型操作（`_css.applyCodeAction`，未知属性的更名建议），但未声明 `executeCommandProvider` 也不处理 `workspace/executeCommand`，选中后无法应用 |
| 代码片段 | 可用 | 由 Winc 片段引擎提供，见下文对照表 |
| 颜色预览 / 取色器 | 不可用 | 语言服务器支持，但 Winc 客户端未接入颜色请求 |
| 代码折叠、扩展选区、文档链接 | 不可用 | 语言服务器支持，但 Winc 客户端未接入对应请求 |
| 格式化 | 不可用 | 语言服务器仅在 `initializationOptions.provideFormatter` 为 `true` 时启用，本插件不启用 |
| 签名帮助、语义高亮、内联提示 | 不可用 | 语言服务器不提供 |

## 支持的语言

| 语言（Winc 语言 id） | 语言服务器 | 代码片段 |
| --- | --- | --- |
| `css` | 接入 | `shared.json`（23 条） |
| `scss` | 接入 | `shared.json` + `scss.json`（11 条） |
| `less` | 接入 | `shared.json` + `less.json`（6 条） |
| `sass`（缩进语法） | **不接入** | 无 |

> `sass` 不接入的原因：`vscode-css-language-server` 不认识 `sass` 语言 id，会回退按 CSS 解析，导致整篇误报；`vscode-langservers-extracted` 也没有 Sass 缩进语法的服务器。`.sass` 文件仍保留 Winc 内置语法高亮。

## 安装

1. 任选一种方式安装插件：
   - 在 Winc 插件市场搜索 `acme.css-hints`；
   - 或下载 Release 中的 `acme.css-hints-1.0.0.zip`，在「设置 → 插件 → 添加插件」中选择该 ZIP（**不要**选择 GitHub 的 Source code 压缩包）；
   - 或通过 Git 仓库地址安装；
   - 开发调试时也可在用户配置 `%APPDATA%\winc\config.json` 中登记本地目录：
     ```jsonc
     {
       "plugins": {
         "dev": ["D:\\winc-css-hints\\plugins\\acme.css-hints"]
       }
     }
     ```
     （绝对路径；不要与已安装版同时加载。）
2. 启用插件，并按提示批准它声明的程序权限：
   - 启动语言服务器：`vscode-css-language-server`（Windows `.exe` 入口）与 `vscode-css-language-server.cmd`（Windows `.cmd` 入口）；
   - 缺失时一键安装：`npm` / `npm.cmd`，参数固定为 `install --global --ignore-scripts --no-audit --no-fund vscode-langservers-extracted@4.10.0`。
3. 确认 Winc 已启用「插件」与「语言服务器」模块（配置中 `plugins.enabled`、`lsp.enabled` 未设置时视为关闭）。

## 语言服务器

插件按以下顺序查找服务器：

1. 从语言服务器根目录逐级向上的 `node_modules/.bin`（项目本地安装优先）；
2. 系统 `PATH`。

### 已有 Node.js / npm（推荐）

服务器缺失时，Winc 会显示缺失提示。点击提示中的「安装」并确认后，插件在后台执行与 `cle2ment.json-lsp` 相同的固定命令；安装成功后重新探测并启动服务器（必要时重新打开文件或重启 Winc）。

也可以在终端手动执行（PowerShell / CMD / Git Bash 均可）：

```powershell
npm install --global --ignore-scripts --no-audit --no-fund vscode-langservers-extracted@4.10.0
```

说明：

- 该 npm 包同时包含 JSON、CSS、HTML、ESLint 等语言服务器；若全局已有其他版本，本次安装会替换它。
- 远程（SSH）项目不显示一键安装按钮，请在远端主机手动执行上面的命令。
- Windows 下 npm 全局安装生成的是 `vscode-css-language-server.cmd`，位于 npm 的全局前缀目录（`npm config get prefix` 的输出，默认 `%APPDATA%\npm\`）；只要该目录在 `PATH` 中即可被找到。

### 只有独立 `.exe`

若 `PATH` 中已有独立的 `vscode-css-language-server.exe`（无需 npm），把插件设置 `windowsServer` 切换为 `Windows (.exe)` 即可；此时不显示安装入口。

## 设置

| 设置键 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `windowsServer` | 选项 | `""`（npm `.cmd`） | 仅 Windows 生效。`npm (.cmd)` 使用 `vscode-css-language-server.cmd --stdio`；`Windows (.exe)` 使用 `vscode-css-language-server.exe --stdio` |

## 调整诊断规则（lint）

### 先配置语言节（启用诊断的必要条件）

Winc 会把 `lsp.servers.<程序名>.settings` 原样回答给语言服务器的 `workspace/configuration` 请求。程序名取程序文件名去掉扩展名，因此键名为 `vscode-css-language-server`；其下的 `css`、`scss`、`less` 分别对应各语言的服务设置。

**尚未配置 `lsp.servers.vscode-css-language-server` 的设置时，Winc 对配置请求回答 `null`。** 实测上游 `vscode-css-language-server@4.10.0` 在该情况下执行校验会抛出 `Cannot read properties of null (reading 'validProperties')`，错误被服务器内部吞掉，结果是**补全、悬停、导航仍可用，但没有任何诊断**。Winc 声明式插件清单不支持为语言服务器注入默认设置，因此首次使用前请手动写入下面的最小配置（各语言写空对象即沿用默认规则）：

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

配置文件位置：

- 用户级：Windows `%APPDATA%\winc\config.json`；macOS `~/Library/Application Support/winc/config.json`；Linux `$XDG_CONFIG_HOME/winc/config.json`（未设置时为 `~/.config/winc/config.json`）
- 项目级：`<项目根>/.winc/config.json`

### 自定义规则

示例（把现代 CSS 语法造成的噪声降为忽略）：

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

可配置的 lint 键（级别 `ignore` / `warning` / `error`）及默认值（`vscode-langservers-extracted@4.10.0` 实际解析到 `vscode-css-languageservice` 6.3.10，以下默认值经实测一致）：

| 规则键 | 默认 | 规则键 | 默认 |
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

其他可用设置（同样写在 `css` / `scss` / `less` 节内）：

- `lint.validProperties`：额外的合法属性名列表，不按 `unknownProperties` 报告；
- `completion.triggerPropertyValueCompletion`、`completion.completePropertyWithSemicolon`；
- `hover.documentation`、`hover.references`。

> **不要删除 `vscode-css-language-server` 条目或其中的 `css` / `scss` / `less` 节。** 删除后 Winc 会向服务器回答 `null`，诊断随之失效；运行中删除时 Winc 还会发送 `settings: null` 的 `workspace/didChangeConfiguration`，上游 `cssServer.ts` 的 `updateConfiguration` 未对 `null` 做防护（读取 `settings[languageId]` 时抛出异常），可能导致语言服务器异常（详见 `CHANGELOG.md`）。想恢复默认规则时保留语言节并写成 `{"css":{},"scss":{},"less":{}}` 即可。

## 自定义或停用服务器命令

Winc 的优先级为：用户 `lsp.commands.<language>` > 插件 `languageServers`。

```jsonc
{
  "lsp": {
    // 覆盖 css 语言的服务器命令（示例）
    "commands": {
      "css": ["vscode-css-language-server", "--stdio"]
    }
  }
}
```

- 停用某语言的服务器：写 `"css": false`（或空数组）。
- 停用整个插件：在插件设置中禁用本插件（停用后无补全、诊断与片段，内置语法高亮不受影响）。

## 代码片段

片段在输入前缀时进入补全列表，与 LSP 补全合并展示；也可通过 Winc 的片段选择器按名称插入。

- 用户片段（配置目录下的 `snippets/`，Windows 为 `%APPDATA%\winc\snippets\`，例如 `scss.json`）与项目片段（`<项目根>/.winc/snippets/`）按**片段名称**覆盖插件同名片段；值为 `null` 可隐藏该片段。
- 片段正文使用 Tab 缩进，`$1`、`${1:占位}`、`$0` 为制表位；SCSS 片段中的字面 `$` 已按 Winc 片段语法转义（写作 `\$`），插入时显示为正常的 `$`。

### 共用片段（`css`、`scss`、`less`，23 条）

| 名称 | 前缀 | 说明 |
| --- | --- | --- |
| Flex container | `df` | `display: flex;` 弹性容器 |
| Flex centered container | `dfc` | 水平垂直居中的弹性容器 |
| Flex column container | `dfcol` | 纵向弹性容器 |
| Grid container | `dg` | 等宽列网格 + 间距 |
| Grid centered container | `dgc` | 网格居中（`place-items: center`） |
| Absolute fill | `abs0` | 绝对定位铺满（`inset: 0`） |
| Absolute centered | `abscenter` | 绝对定位居中 |
| Ellipsis | `ell`、`ellipsis` | 单行文本省略号 |
| Line clamp | `ell2` | 多行文本截断（`-webkit-line-clamp`） |
| Media query min-width | `media`、`mq` | 最小宽度媒体查询 |
| Media query max-width | `mediamax` | 最大宽度媒体查询 |
| Keyframes | `kf` | 淡入关键帧动画 |
| Transition | `trans` | 过渡动画 |
| Box shadow | `shadow` | 柔和投影 |
| Linear gradient | `gradient` | 线性渐变背景 |
| Clearfix | `clearfix` | `&::after` 清除浮动 |
| Visually hidden | `sr-only` | 仅屏幕阅读器可见的隐藏样式 |
| Font face | `fontface` | `@font-face` 声明 |
| Supports block | `supports` | `@supports` 特性检测块 |
| Container query | `container` | `@container` 容器查询块 |
| Layer block | `layer` | `@layer` 级联层块 |
| CSS variable value | `var` | 带默认值的 `var(--name, fallback)` |
| Aspect ratio | `aspect` | 宽高比 |

### SCSS 专属片段（仅 `scss`，11 条）

| 名称 | 前缀 | 说明 |
| --- | --- | --- |
| Scss mixin | `mixin`、`@mixin` | 声明 `@mixin` |
| Scss include | `include`、`@include` | `@include` 调用混入 |
| Scss function | `function`、`@function` | 声明 `@function` 并返回参数 |
| Scss use | `use`、`@use` | `@use` 加载模块并指定命名空间 |
| Scss forward | `forward`、`@forward` | `@forward` 转发模块 |
| Scss each loop | `each`、`@each` | `@each` 遍历列表或 map |
| Scss for loop | `for`、`@for` | `@for` 数值循环 |
| Scss if else | `if`、`@if` | `@if` / `@else` 分支 |
| Scss extend | `extend`、`@extend` | 继承占位符选择器 |
| Scss placeholder | `placeholder` | 声明占位符选择器 `%name` |
| Scss map variable | `map` | 声明 map 变量 |

### LESS 专属片段（仅 `less`，6 条）

| 名称 | 前缀 | 说明 |
| --- | --- | --- |
| Less variable | `@var`、`lvar` | 声明变量 `@name: value;` |
| Less mixin | `mixin` | 声明混入 |
| Less mixin call | `call`、`mcall` | 调用混入 |
| Less guarded mixin | `when` | 带 `when` 守卫的混入 |
| Less each | `each` | `each()` 遍历列表 |
| Less import reference | `import-ref` | `@import (reference)` 引入但不输出 |

## 故障排查

| 现象 | 排查 |
| --- | --- |
| 完全没有补全、诊断与片段 | 确认已启用「插件」与「语言服务器」模块，插件已启用且 4 项程序权限已批准 |
| 提示找不到 `vscode-css-language-server` | 安装 Node.js 与 npm 后点击提示中的安装，或手动执行 `npm install --global --ignore-scripts --no-audit --no-fund vscode-langservers-extracted@4.10.0`；用 `where vscode-css-language-server` 检查 `npm config get prefix` 对应的目录是否在 `PATH` 中 |
| 已安装但仍提示缺失 | 重新打开文件或重启 Winc（服务器在打开文件时重新探测）；确认 `npm prefix -g` 对应的 bin 目录在 `PATH` 中 |
| 有补全但没有诊断 | 先确认已写入 `lsp.servers.vscode-css-language-server.settings` 且包含 `css` / `scss` / `less` 节（见「调整诊断规则」）；再检查语言服务器模块是否启用、是否被 `lsp.commands.<lang>: false` 停用、项目是否禁用/限制了 LSP；确认对应 lint 规则未被设为 `ignore` |
| 现代 CSS 写法被报 `unknownAtRules` / `unknownProperties` | 按「调整诊断规则」把对应规则设为 `ignore` |
| 修改 `lsp.servers` 后服务器异常或诊断消失 | 不要把 `settings` 或语言节删除为不存在，改写为 `{"css":{},"scss":{},"less":{}}`；重启 Winc 恢复 |
| `.cmd` 无法启动（被杀毒软件或执行策略拦截） | 改装独立的 `vscode-css-language-server.exe` 并将目录加入 `PATH`，设置切为 `Windows (.exe)`；或安装到不含空格/中文的路径 |
| 远程项目缺服务器 | 远程场景不提供一键安装，请在远端主机手动执行同一 npm 命令 |
| 同时使用 JSON 插件（如 `cle2ment.json-lsp`） | 两者共用同一个 npm 包且固定同一版本 `4.10.0`，服务器进程独立、权限分别审批，互不影响 |

## 验证示例

`demo.scss`：

```scss
$primary: #3366ff;

.button {
  color: $primary;
  colr: red;
}
```

0. 按「调整诊断规则」写入最小配置 `{"css":{},"scss":{},"less":{}}`，否则第 3、6 步不会出现诊断。
1. 在 `.button` 内键入 `disp`：出现 `display` 补全；键入 `display: fl`：出现 `flex` 等值补全。
2. 光标停在 `color` 上悬停：显示属性文档。
3. `colr: red;` 出现 `unknownProperties` 诊断（`colr` 拼写错误）。
4. 光标停在 `$primary` 上：转到定义、查找引用、文档高亮、重命名均可用；重命名后两处同步变化。
5. 在空行键入 `ell`：出现 `Ellipsis` 片段，插入为三行省略样式并把光标停在末尾。
6. 在 `demo.css` 里写 `color: #12;`：出现 `hexColorLength` 错误诊断；在配置中把 `css.lint.unknownProperties` 设为 `ignore` 后，`colr: red;` 的诊断消失而 `#12` 仍报错。

## 许可证与致谢

- 本插件以 [MIT 许可证](LICENSE) 发布。
- 依赖的 [`vscode-langservers-extracted`](https://github.com/hrsh7th/vscode-langservers-extracted) 与 [`vscode-css-languageservice`](https://github.com/microsoft/vscode-css-languageservice) 为 MIT 许可证，由用户本机通过 npm 安装，不随插件分发。
- 清单结构与安装引导写法参考了社区插件 [`cle2ment.json-lsp`](https://github.com/Cle2ment/winc-json-lsp)。
