#!/usr/bin/env node
// Protocol smoke test against a real vscode-css-language-server over stdio.
// It does not need Winc; it verifies that the server answers the requests the plugin relies on.
//
// Usage:
//   node tests/smoke.mjs [--server <path-to-vscode-css-language-server[.cmd|.exe]>]
// Lookup order: --server, env CSS_LS_SERVER, <repo>/node_modules/.bin, <repo>/tests/node_modules/.bin, PATH.
//
// Note: the main session answers workspace/configuration with empty objects for css/scss/less,
// mirroring the minimal Winc config documented in README ("lsp.servers.vscode-css-language-server
// .settings": {"css": {}, "scss": {}, "less": {}}). With null sections vscode-css-languageservice
// 6.x throws while validating (settings && settings.lint is null), so diagnostics would be empty;
// the last session probes that case for information only.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IS_WINDOWS = process.platform === 'win32';
const REQUEST_TIMEOUT_MS = 15000;

const CLIENT_CAPABILITIES = {
  workspace: { configuration: true, workspaceFolders: true, applyEdit: true },
  textDocument: {
    synchronization: { didSave: true, dynamicRegistration: false },
    completion: {
      completionItem: {
        snippetSupport: true,
        documentationFormat: ['markdown', 'plaintext'],
      },
    },
    hover: { contentFormat: ['markdown', 'plaintext'] },
    documentSymbol: { hierarchicalDocumentSymbolSupport: true },
    definition: { linkSupport: true },
    references: {},
    documentHighlight: {},
    rename: { prepareSupport: true },
    diagnostic: {},
    codeAction: {},
  },
};

function findServer() {
  const args = process.argv.slice(2);
  const flag = args.indexOf('--server');
  if (flag >= 0) {
    if (!args[flag + 1]) throw new Error('--server 需要一个路径参数');
    return resolve(args[flag + 1]);
  }
  if (process.env.CSS_LS_SERVER) return resolve(process.env.CSS_LS_SERVER);
  const names = IS_WINDOWS
    ? ['vscode-css-language-server.cmd', 'vscode-css-language-server.exe', 'vscode-css-language-server']
    : ['vscode-css-language-server'];
  const dirs = [
    join(REPO, 'node_modules', '.bin'),
    join(REPO, 'tests', 'node_modules', '.bin'),
    ...(process.env.PATH ?? '').split(delimiter).filter(Boolean),
  ];
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function lookupSection(config, section) {
  if (typeof section !== 'string' || section === '') return config ?? null;
  let value = config;
  for (const part of section.split('.')) {
    if (value && typeof value === 'object' && Object.hasOwn(value, part)) value = value[part];
    else return null;
  }
  return value === undefined ? null : value;
}

function markupText(contents) {
  if (contents == null) return '';
  if (typeof contents === 'string') return contents;
  if (Array.isArray(contents)) return contents.map(markupText).join('\n');
  if (typeof contents === 'object') return markupText(contents.value ?? contents.language ?? '');
  return String(contents);
}

function completionLabels(result) {
  const items = Array.isArray(result) ? result : result?.items ?? [];
  return items.map((item) => {
    const label = item?.label;
    return typeof label === 'string' ? label : String(label?.label ?? '');
  });
}

function symbolNames(symbols) {
  const names = [];
  const walk = (list) => {
    for (const symbol of list ?? []) {
      if (typeof symbol?.name === 'string') names.push(symbol.name);
      walk(symbol?.children);
    }
  };
  if (Array.isArray(symbols)) walk(symbols);
  return names;
}

function normalizeLocations(result) {
  if (!result) return [];
  const list = Array.isArray(result) ? result : [result];
  return list
    .map((item) => (item?.targetUri ? { uri: item.targetUri, range: item.targetRange } : item))
    .filter((item) => item && typeof item.uri === 'string' && item.range);
}

function collectTextEdits(edit) {
  const edits = [];
  if (!edit || typeof edit !== 'object') return edits;
  for (const list of Object.values(edit.changes ?? {})) {
    if (Array.isArray(list)) edits.push(...list);
  }
  for (const change of edit.documentChanges ?? []) {
    if (Array.isArray(change?.edits)) edits.push(...change.edits);
  }
  return edits;
}

class LspSession {
  constructor(label, config = {}) {
    this.label = label;
    this.config = config;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.stderr = '';
    this.notifications = [];
    this.serverRequests = [];
    this.exited = false;
  }

  start(server) {
    const useCmd = IS_WINDOWS && /\.(cmd|bat)$/i.test(server);
    const options = { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true };
    if (useCmd) {
      // cmd /d /s /c strips the outer quotes, so the whole command line is wrapped once more.
      this.child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${server}" --stdio"`], {
        ...options,
        windowsVerbatimArguments: true,
      });
    } else {
      this.child = spawn(server, ['--stdio'], options);
    }
    return new Promise((resolveStart, rejectStart) => {
      this.child.once('error', (error) => rejectStart(new Error(`启动失败: ${server}: ${error.message}`)));
      this.child.once('spawn', () => resolveStart());
      this.child.stdin.on('error', () => {});
      this.child.stdout.on('data', (chunk) => this.onData(chunk));
      this.child.stderr.on('data', (chunk) => {
        this.stderr += chunk.toString('utf8');
      });
      this.child.on('exit', (code, signal) => {
        this.exited = true;
        for (const [, pending] of this.pending) {
          clearTimeout(pending.timer);
          pending.reject(new Error(`${pending.method} 中止：服务器已退出（code=${code}, signal=${signal}）`));
        }
        this.pending.clear();
      });
    });
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const header = this.buffer.subarray(0, headerEnd).toString('ascii');
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.fail(`响应缺少 Content-Length 头: ${JSON.stringify(header)}`);
        return;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) return;
      const body = this.buffer.subarray(start, start + length).toString('utf8');
      this.buffer = this.buffer.subarray(start + length);
      let message;
      try {
        message = JSON.parse(body);
      } catch (error) {
        this.fail(`无法解析服务器消息: ${error.message}`);
        return;
      }
      this.handle(message);
    }
  }

  handle(message) {
    if (message.id !== undefined && message.method !== undefined) {
      this.serverRequests.push(message.method);
      let result = null;
      if (message.method === 'workspace/configuration') {
        const items = Array.isArray(message.params?.items) ? message.params.items : [];
        result = items.map((item) => lookupSection(this.config, item?.section));
      } else if (message.method === 'workspace/workspaceFolders') {
        result = [];
      }
      this.send({ jsonrpc: '2.0', id: message.id, result });
      return;
    }
    if (message.id !== undefined) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(`${pending.method} 失败: ${message.error.message} (code ${message.error.code})`));
      else pending.resolve(message.result);
      return;
    }
    if (message.method) this.notifications.push(message);
  }

  send(message) {
    if (this.exited || !this.child?.stdin?.writable) return;
    const body = Buffer.from(JSON.stringify(message), 'utf8');
    const head = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii');
    this.child.stdin.write(Buffer.concat([head, body]));
  }

  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolveRequest, rejectRequest) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectRequest(new Error(`等待 ${method} 超时（${REQUEST_TIMEOUT_MS} ms）`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve: resolveRequest, reject: rejectRequest, timer, method });
      const message = { jsonrpc: '2.0', id, method };
      if (params !== undefined) message.params = params;
      this.send(message);
    });
  }

  notify(method, params) {
    const message = { jsonrpc: '2.0', method };
    if (params !== undefined) message.params = params;
    this.send(message);
  }

  fail(reason) {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
    this.pending.clear();
    this.protocolError = reason;
  }

  async stop() {
    if (this.exited) return;
    try {
      await this.request('shutdown');
    } catch {
      // The server may already be gone; exit is sent anyway.
    }
    this.notify('exit');
    await new Promise((resolveExit) => {
      if (this.exited) return resolveExit();
      const timer = setTimeout(() => {
        try {
          this.child.kill();
        } catch {
          // Ignore kill failures on an already dead process.
        }
        resolveExit();
      }, 3000);
      this.child.once('exit', () => {
        clearTimeout(timer);
        resolveExit();
      });
    });
  }
}

async function runSession(server, label, config, body) {
  const session = new LspSession(label, config);
  await session.start(server);
  try {
    const init = await session.request('initialize', {
      processId: process.pid,
      clientInfo: { name: 'winc-css-hints-smoke', version: '1.0.0' },
      rootPath: null,
      rootUri: null,
      workspaceFolders: null,
      capabilities: CLIENT_CAPABILITIES,
    });
    session.notify('initialized', {});
    await body(session, init);
  } catch (error) {
    session.fatal = error;
  } finally {
    await session.stop();
  }
  if (session.fatal) throw session.fatal;
  return session;
}

const results = [];
function check(name, condition, detail) {
  results.push({ name, ok: Boolean(condition) });
  const line = `${condition ? 'PASS' : 'FAIL'}  ${name}`;
  console.log(condition ? line : `${line}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const server = findServer();
  if (!server) {
    console.error('未找到 vscode-css-language-server。');
    console.error('请先安装：npm install --global --ignore-scripts --no-audit --no-fund vscode-langservers-extracted@4.10.0');
    console.error('或用 --server <路径> / 环境变量 CSS_LS_SERVER 指定。');
    process.exit(2);
  }
  if (!existsSync(server)) {
    console.error(`服务器不存在: ${server}`);
    process.exit(2);
  }
  console.log(`server: ${server}`);
  console.log('');

  const scssUri = 'file:///winc-css-hints-smoke/main.scss';
  const scssText = ['$primary: #3366ff;', '', '.a {', '  color: $primary;', '  colr: red;', '}', ''].join('\n');

  const session = await runSession(server, 'default', { css: {}, scss: {}, less: {} }, async (s, init) => {
    const caps = init?.capabilities ?? {};
    const triggers = caps.completionProvider?.triggerCharacters ?? [];
    check('initialize: completionProvider.triggerCharacters 含 "/", "-", ":"', ['/', '-', ':'].every((ch) => triggers.includes(ch)), JSON.stringify(triggers));
    check('initialize: diagnosticProvider 存在', Boolean(caps.diagnosticProvider), JSON.stringify(caps.diagnosticProvider));
    check(
      'initialize: hover / documentSymbol / definition / references / rename provider 存在',
      Boolean(caps.hoverProvider && caps.documentSymbolProvider && caps.definitionProvider && caps.referencesProvider && caps.renameProvider),
      JSON.stringify({
        hoverProvider: caps.hoverProvider,
        documentSymbolProvider: caps.documentSymbolProvider,
        definitionProvider: caps.definitionProvider,
        referencesProvider: caps.referencesProvider,
        renameProvider: caps.renameProvider,
      }),
    );
    check('initialize: 未开启格式化（无 provideFormatter）', !caps.documentFormattingProvider && !caps.documentRangeFormattingProvider, JSON.stringify({ formatting: caps.documentFormattingProvider, range: caps.documentRangeFormattingProvider }));

    // SCSS main document: hover, diagnostics, symbols, navigation, rename.
    s.notify('textDocument/didOpen', { textDocument: { uri: scssUri, languageId: 'scss', version: 1, text: scssText } });

    const hover = await s.request('textDocument/hover', { textDocument: { uri: scssUri }, position: { line: 3, character: 3 } });
    const hoverText = markupText(hover?.contents).trim();
    check('scss: 悬停 color 返回文档', hoverText.length > 0, JSON.stringify(hover));

    const diagnostic = await s.request('textDocument/diagnostic', { textDocument: { uri: scssUri } });
    const items = diagnostic?.items ?? [];
    const unknown = items.find((d) => d.range?.start?.line === 4 && (String(d.code ?? '').includes('unknownProperties') || /colr|unknown/i.test(d.message ?? '')));
    check('scss: 拉取诊断报告未知属性 colr（unknownProperties）', Boolean(unknown), JSON.stringify(items));

    const symbols = await s.request('textDocument/documentSymbol', { textDocument: { uri: scssUri } });
    const names = symbolNames(symbols);
    check('scss: 文档符号包含规则 .a', names.some((name) => name.includes('.a')), JSON.stringify(names));

    const definition = await s.request('textDocument/definition', { textDocument: { uri: scssUri }, position: { line: 3, character: 10 } });
    const defLocations = normalizeLocations(definition);
    check(
      'scss: $primary 的定义指向第 0 行声明',
      defLocations.some((loc) => loc.uri === scssUri && loc.range?.start?.line === 0),
      JSON.stringify(definition),
    );

    const references = await s.request('textDocument/references', {
      textDocument: { uri: scssUri },
      position: { line: 0, character: 1 },
      context: { includeDeclaration: true },
    });
    const refLines = [...new Set(normalizeLocations(references).map((loc) => loc.range?.start?.line))].sort((a, b) => a - b);
    check('scss: $primary 的引用包含声明（第 0 行）与使用（第 3 行）', refLines.includes(0) && refLines.includes(3), JSON.stringify(references));

    const rename = await s.request('textDocument/rename', { textDocument: { uri: scssUri }, position: { line: 3, character: 10 }, newName: '$accent' });
    const edits = collectTextEdits(rename);
    check(
      'scss: 重命名 $primary → $accent 同时替换声明与使用',
      edits.length === 2 && edits.every((e) => e.newText === '$accent'),
      JSON.stringify(rename),
    );

    // Code actions: the server only returns Command-type actions and has no executeCommand handler.
    const actions = await s.request('textDocument/codeAction', {
      textDocument: { uri: scssUri },
      range: { start: { line: 4, character: 2 }, end: { line: 4, character: 2 } },
      context: { diagnostics: items },
    });
    const actionList = Array.isArray(actions) ? actions : [];
    check(
      "scss: 未知属性返回 Command 型修复建议（Rename to 'color'）",
      actionList.some((a) => a.title === "Rename to 'color'" && a.command === '_css.applyCodeAction' && !a.edit),
      JSON.stringify(actionList),
    );
    let executeError = null;
    try {
      await s.request('workspace/executeCommand', { command: '_css.applyCodeAction', arguments: actionList[0]?.arguments ?? [] });
    } catch (error) {
      executeError = error;
    }
    check(
      'scss: 服务器未声明 executeCommandProvider 且不处理 workspace/executeCommand（Command 型修复无法应用）',
      !caps.executeCommandProvider && /Unhandled method|-32601/.test(String(executeError?.message ?? '')),
      `executeCommandProvider=${JSON.stringify(caps.executeCommandProvider)}, error=${executeError?.message ?? 'none'}`,
    );

    // SCSS completion inside a rule.
    const compUri = 'file:///winc-css-hints-smoke/completion.scss';
    s.notify('textDocument/didOpen', { textDocument: { uri: compUri, languageId: 'scss', version: 1, text: '.b {\n  \n}\n' } });
    const completion = await s.request('textDocument/completion', { textDocument: { uri: compUri }, position: { line: 1, character: 2 } });
    const labels = completionLabels(completion);
    check('scss: 规则内补全包含 color', labels.includes('color'), `候选数 ${labels.length}`);

    // CSS value completion and diagnostics.
    const valueUri = 'file:///winc-css-hints-smoke/value.css';
    s.notify('textDocument/didOpen', { textDocument: { uri: valueUri, languageId: 'css', version: 1, text: '.c {\n  display: fl\n}\n' } });
    const valueCompletion = await s.request('textDocument/completion', { textDocument: { uri: valueUri }, position: { line: 1, character: 13 } });
    const valueLabels = completionLabels(valueCompletion);
    check('css: display: fl 的值补全包含 flex', valueLabels.includes('flex'), `候选数 ${valueLabels.length}`);

    const cssUri = 'file:///winc-css-hints-smoke/main.css';
    s.notify('textDocument/didOpen', { textDocument: { uri: cssUri, languageId: 'css', version: 1, text: '.a {\n  colr: red;\n}\n' } });
    const cssDiagnostic = await s.request('textDocument/diagnostic', { textDocument: { uri: cssUri } });
    const cssItems = cssDiagnostic?.items ?? [];
    check('css: 拉取诊断报告未知属性 colr', cssItems.some((d) => d.range?.start?.line === 1), JSON.stringify(cssItems));

    // LESS hover, diagnostics, definition, symbols, completion.
    const lessUri = 'file:///winc-css-hints-smoke/main.less';
    const lessText = ['@base: #3366ff;', '', '.a {', '  color: @base;', '  colr: red;', '}', ''].join('\n');
    s.notify('textDocument/didOpen', { textDocument: { uri: lessUri, languageId: 'less', version: 1, text: lessText } });
    const lessHover = await s.request('textDocument/hover', { textDocument: { uri: lessUri }, position: { line: 3, character: 3 } });
    check('less: 悬停 color 返回文档', markupText(lessHover?.contents).trim().length > 0, JSON.stringify(lessHover));
    const lessDiagnostic = await s.request('textDocument/diagnostic', { textDocument: { uri: lessUri } });
    const lessItems = lessDiagnostic?.items ?? [];
    check('less: 拉取诊断报告未知属性 colr', lessItems.some((d) => d.range?.start?.line === 4), JSON.stringify(lessItems));
    const lessDefinition = await s.request('textDocument/definition', { textDocument: { uri: lessUri }, position: { line: 3, character: 10 } });
    check(
      'less: @base 的定义指向第 0 行声明',
      normalizeLocations(lessDefinition).some((loc) => loc.uri === lessUri && loc.range?.start?.line === 0),
      JSON.stringify(lessDefinition),
    );
    const lessCompUri = 'file:///winc-css-hints-smoke/completion.less';
    s.notify('textDocument/didOpen', { textDocument: { uri: lessCompUri, languageId: 'less', version: 1, text: '.b {\n  \n}\n' } });
    const lessCompletion = await s.request('textDocument/completion', { textDocument: { uri: lessCompUri }, position: { line: 1, character: 2 } });
    check('less: 规则内补全包含 color', completionLabels(lessCompletion).includes('color'), `候选数 ${completionLabels(lessCompletion).length}`);
  });

  // Session 2: lint override via workspace/configuration (section "scss").
  const lintUri = 'file:///winc-css-hints-smoke/lint.scss';
  const lintText = ['$primary: #3366ff;', '', '.a {', '  color: $primary;', '  colr: red;', '  background: #12;', '}', ''].join('\n');
  const second = await runSession(server, 'lint-override', { css: {}, scss: { lint: { unknownProperties: 'ignore' } }, less: {} }, async (s) => {
    s.notify('textDocument/didOpen', { textDocument: { uri: lintUri, languageId: 'scss', version: 1, text: lintText } });
    const diagnostic = await s.request('textDocument/diagnostic', { textDocument: { uri: lintUri } });
    const items = diagnostic?.items ?? [];
    check(
      'lint 配置: scss.lint.unknownProperties=ignore 后 colr 不再报诊断',
      !items.some((d) => d.range?.start?.line === 4),
      JSON.stringify(items),
    );
    check('lint 配置: 未忽略的 hexColorLength（#12）仍报诊断', items.some((d) => d.range?.start?.line === 5), JSON.stringify(items));
  });

  // Session 3 (informational): all configuration sections answered with null, as Winc does
  // when lsp.servers.vscode-css-language-server.settings is absent. vscode-css-languageservice 6.x
  // throws inside validation in that case, so diagnostics are expected to be empty.
  const nullUri = 'file:///winc-css-hints-smoke/noconfig.scss';
  const third = await runSession(server, 'null-config', {}, async (s) => {
    s.notify('textDocument/didOpen', { textDocument: { uri: nullUri, languageId: 'scss', version: 1, text: scssText } });
    const diagnostic = await s.request('textDocument/diagnostic', { textDocument: { uri: nullUri } });
    const count = (diagnostic?.items ?? []).length;
    const logged = s.notifications.some((n) => n.method === 'window/logMessage' && /validProperties/.test(JSON.stringify(n.params)));
    console.log(`INFO  null 配置（section 为 null）下诊断数: ${count}${logged ? '，服务器日志出现 validProperties 异常（上游 cssServer/cssValidation 已知行为）' : ''}`);
    if (count > 0 && !logged) {
      console.log('INFO  上游可能已修复 null 配置下的校验，可重新评估 README 中的配置要求');
    }
  });

  check('服务器请求过 workspace/configuration（首次会话）', (session.serverRequests ?? []).includes('workspace/configuration'), JSON.stringify([...new Set(session.serverRequests)]));
  check('服务器请求过 workspace/configuration（lint 覆盖会话）', (second.serverRequests ?? []).includes('workspace/configuration'), JSON.stringify([...new Set(second.serverRequests)]));
  check('服务器请求过 workspace/configuration（null 配置探测会话）', (third.serverRequests ?? []).includes('workspace/configuration'), JSON.stringify([...new Set(third.serverRequests)]));

  const failed = results.filter((r) => !r.ok);
  console.log('');
  if (failed.length > 0) {
    console.log(`失败 ${failed.length} / ${results.length} 项`);
    for (const [label, s] of [['default', session], ['lint-override', second], ['null-config', third]]) {
      if (s.stderr.trim()) console.log(`--- ${label} stderr ---\n${s.stderr.trim()}`);
    }
    process.exit(1);
  }
  console.log(`全部 ${results.length} 项冒烟断言通过`);
}

main().catch((error) => {
  console.error(`smoke test error: ${error.stack ?? error}`);
  process.exit(1);
});
