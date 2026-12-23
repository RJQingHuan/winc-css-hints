#!/usr/bin/env node
// Consistency checks for the plugin package (manifest, locales, snippets, permissions).
// Usage: node tools/check.mjs [plugin-dir]

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA = 'https://winc.si/schema/plugin.schema.json';
const SERVER_PACKAGE = 'vscode-langservers-extracted@4.10.0';
const INSTALL_ARGS = ['install', '--global', '--ignore-scripts', '--no-audit', '--no-fund', SERVER_PACKAGE];
const WINDOWS_SERVER_OPTIONS = ['', 'vscode-css-language-server'];
const LANGUAGES = ['css', 'scss', 'less'];
const REQUIRED_LOCALES = ['en-US.json', 'zh-CN.json'];

function rel(path) {
  return relative(REPO, path).split('\\').join('/') || '.';
}

function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
  }
  return false;
}

function* strings(value) {
  if (typeof value === 'string') {
    yield value;
  } else if (Array.isArray(value)) {
    for (const item of value) yield* strings(item);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) yield* strings(item);
  }
}

function nonEmptyFile(path) {
  return existsSync(path) && statSync(path).isFile() && readFileSync(path, 'utf8').trim().length > 0;
}

function readJson(path, problems) {
  if (!existsSync(path)) {
    problems.push(`文件不存在: ${rel(path)}`);
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    problems.push(`${rel(path)} 不是合法 JSON: ${error.message}`);
    return undefined;
  }
}

function localeReferences(manifest) {
  const keys = new Set();
  for (const text of strings(manifest)) {
    for (const match of text.matchAll(/%([A-Za-z0-9_.-]+)%/g)) keys.add(match[1]);
  }
  return keys;
}

// Simulates Winc's windows_program(): a program without an extension (or with a digits-only
// suffix, e.g. "node.20") gets ".exe" appended before comparison; ".cmd" is kept as-is.
function windowsProgram(program) {
  const base = program.split(/[\\/]/).pop();
  const dot = base.lastIndexOf('.');
  const ext = dot >= 0 ? base.slice(dot + 1) : '';
  if (ext === '' || /^\d+$/.test(ext)) return `${program}.exe`;
  return program;
}

function sameProgram(permitted, invoked, platform) {
  return platform === 'windows'
    ? windowsProgram(permitted) === windowsProgram(invoked)
    : permitted === invoked;
}

function permittedDirect(permissions, command, args, platform) {
  for (const perm of permissions) {
    if (!perm || typeof perm !== 'object' || perm.kind !== 'process') continue;
    if (typeof perm.command !== 'string' || !sameProgram(perm.command, command, platform)) continue;
    if (perm.args === undefined) return true;
    if (!Array.isArray(perm.args)) continue;
    if (Array.isArray(args) && perm.args.length <= args.length && perm.args.every((a, i) => a === args[i])) {
      return true;
    }
  }
  return false;
}

// Scans a snippet body the way Winc's parser does: "\$", "\}" and "\\" are escapes; "${" opens a
// placeholder; "$" followed by a letter/underscore is a variable reference, which is never
// intended in these snippets (SCSS literals must be written "\$").
function scanSnippetBody(text) {
  const problems = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      if (text[i + 1] === '$' || text[i + 1] === '}' || text[i + 1] === '\\') i++;
      continue;
    }
    if (ch === '$') {
      const next = text[i + 1] ?? '';
      if (next === '{') {
        depth++;
        i++;
      } else if (/[A-Za-z_]/.test(next)) {
        const word = /^[A-Za-z0-9_]+/.exec(text.slice(i + 1))[0];
        problems.push(`未转义的 $${word}（字面 $ 请写成 \\$）`);
        i += word.length;
      }
      continue;
    }
    if (ch === '}' && depth > 0) depth--;
  }
  if (depth > 0) problems.push(`\${ 未闭合（剩余 ${depth} 层）`);
  return problems;
}

const CHECKS = [
  {
    title: 'manifest basics',
    run(ctx) {
      const p = [];
      const m = ctx.manifest;
      if (m.$schema !== SCHEMA) p.push(`$schema 应为 ${SCHEMA}`);
      if (m.manifestVersion !== 1) p.push('manifestVersion 应为 1');
      if (m.type !== 'declarative') p.push('type 应为 "declarative"');
      if (Object.hasOwn(m, 'main')) p.push('declarative 插件不得包含顶层 main');
      if (typeof m.id !== 'string' || !/^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/.test(m.id)) {
        p.push(`id 不符合规则（≥2 段、小写字母/数字/_/-）: ${JSON.stringify(m.id)}`);
      } else {
        if (m.id.startsWith('winc.')) p.push('id 不得以 winc. 开头');
        if (m.id !== ctx.pluginDir.split(/[\\/]/).pop()) {
          p.push(`插件目录名应与 id 一致（应位于 plugins/${m.id}/）`);
        }
      }
      if (typeof m.version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(m.version)) {
        p.push(`version 不是 SemVer: ${JSON.stringify(m.version)}`);
      }
      if (typeof m.winc !== 'string' || !/^(>=|<=|>|<|=|\^|~)\d+\.\d+\.\d+$/.test(m.winc)) {
        p.push(`winc 应为「比较符+SemVer」: ${JSON.stringify(m.winc)}`);
      }
      if (typeof m.license !== 'string' || !m.license.trim()) p.push('license 缺失');
      if (typeof m.name !== 'string' || !m.name.trim()) p.push('name 缺失');
      if (typeof m.description !== 'string' || !m.description.trim()) p.push('description 缺失');
      return p;
    },
  },
  {
    title: 'required files exist and are non-empty',
    run(ctx) {
      const p = [];
      const pluginFiles = ['LICENSE', 'README.md', 'README.zh-CN.md', 'CHANGELOG.md'];
      const rootFiles = ['LICENSE', 'README.md', 'README.zh-CN.md'];
      for (const name of pluginFiles) {
        if (!nonEmptyFile(join(ctx.pluginDir, name))) p.push(`缺少或为空: ${rel(join(ctx.pluginDir, name))}`);
      }
      for (const name of rootFiles) {
        if (!nonEmptyFile(join(REPO, name))) p.push(`缺少或为空: ${rel(join(REPO, name))}`);
      }
      return p;
    },
  },
  {
    title: 'license matches LICENSE file',
    run(ctx) {
      const p = [];
      const license = ctx.manifest.license;
      if (license !== 'MIT') p.push(`本仓库按 MIT 发布，manifest.license 为 ${JSON.stringify(license)}`);
      for (const file of [join(ctx.pluginDir, 'LICENSE'), join(REPO, 'LICENSE')]) {
        if (!existsSync(file)) continue;
        const text = readFileSync(file, 'utf8');
        if (license === 'MIT' && !text.includes('MIT License')) p.push(`${rel(file)} 未包含 "MIT License"`);
        if (!/Copyright \(c\) \d{4}/.test(text)) p.push(`${rel(file)} 缺少版权行`);
      }
      return p;
    },
  },
  {
    title: 'localization keys',
    run(ctx) {
      const p = [];
      const referenced = localeReferences(ctx.manifest);
      const localesDir = join(ctx.pluginDir, 'locales');
      if (!existsSync(localesDir)) return ['缺少 locales/ 目录'];
      for (const name of REQUIRED_LOCALES) {
        if (!existsSync(join(localesDir, name))) p.push(`缺少语言文件: locales/${name}`);
      }
      for (const file of readdirSync(localesDir).filter((f) => f.endsWith('.json'))) {
        const data = readJson(join(localesDir, file), p);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          p.push(`locales/${file} 顶层必须是对象`);
          continue;
        }
        const keys = Object.keys(data);
        for (const key of keys) {
          if (typeof data[key] !== 'string' || !data[key].trim()) p.push(`locales/${file}: "${key}" 必须是非空字符串`);
        }
        for (const key of referenced) {
          if (!Object.hasOwn(data, key)) p.push(`locales/${file} 缺少被引用的键: ${key}`);
        }
        for (const key of keys) {
          if (!referenced.has(key)) p.push(`locales/${file} 存在未被清单引用的键: ${key}`);
        }
        if (!ctx.localeKeys) ctx.localeKeys = {};
        ctx.localeKeys[file] = new Set(keys);
      }
      const files = Object.keys(ctx.localeKeys ?? {});
      for (let i = 1; i < files.length; i++) {
        const a = ctx.localeKeys[files[0]];
        const b = ctx.localeKeys[files[i]];
        const diff = [...a].filter((k) => !b.has(k)).concat([...b].filter((k) => !a.has(k)));
        if (diff.length) p.push(`locales/${files[0]} 与 locales/${files[i]} 键集合不一致: ${diff.join(', ')}`);
      }
      ctx.locales = {};
      for (const file of readdirSync(localesDir).filter((f) => f.endsWith('.json'))) {
        try {
          ctx.locales[file] = JSON.parse(readFileSync(join(localesDir, file), 'utf8'));
        } catch {
          // Reported by readJson above.
        }
      }
      return p;
    },
  },
  {
    title: 'windowsServer setting',
    run(ctx) {
      const p = [];
      const settings = ctx.manifest.contributes?.settings;
      if (!Array.isArray(settings)) return ['contributes.settings 缺失'];
      const setting = settings.find((s) => s?.key === 'windowsServer');
      if (!setting) return ['缺少设置 windowsServer'];
      if (setting.type !== 'choice') p.push('windowsServer.type 应为 "choice"');
      if (setting.default !== '') p.push('windowsServer.default 应为 ""');
      if (!same(setting.options, WINDOWS_SERVER_OPTIONS)) p.push(`windowsServer.options 应为 ${JSON.stringify(WINDOWS_SERVER_OPTIONS)}`);
      if (!Array.isArray(setting.optionLabels) || setting.optionLabels.length !== (setting.options?.length ?? 0)) {
        p.push('windowsServer.optionLabels 数量应与 options 一致');
      }
      if (typeof setting.title !== 'string' || !setting.title.trim()) p.push('windowsServer.title 缺失');
      if (typeof setting.description !== 'string' || !setting.description.trim()) p.push('windowsServer.description 缺失');
      return p;
    },
  },
  {
    title: 'languageServers entries',
    run(ctx) {
      const p = [];
      const servers = ctx.manifest.contributes?.languageServers;
      if (!Array.isArray(servers)) return ['contributes.languageServers 缺失'];
      if (servers.length !== 9) p.push(`应恰有 9 条（css/scss/less × 3 入口），实际 ${servers.length} 条`);
      const seen = new Map();
      for (const [i, s] of servers.entries()) {
        const at = `languageServers[${i}]`;
        if (!s || typeof s !== 'object') {
          p.push(`${at} 不是对象`);
          continue;
        }
        if (typeof s.command !== 'string' || !s.command) p.push(`${at}.command 缺失`);
        else if (s.command.includes('${')) p.push(`${at}.command 不支持变量引用: ${s.command}`);
        if (!same(s.args, ['--stdio'])) p.push(`${at}.args 应为 ["--stdio"]`);
        if (!same(s.localBin, ['node_modules/.bin'])) p.push(`${at}.localBin 应为 ["node_modules/.bin"]`);
        const platforms = Array.isArray(s.platforms) ? [...s.platforms].sort() : null;
        const isWindows = platforms !== null && same(platforms, ['windows']);
        const isUnix = platforms !== null && same(platforms, ['linux', 'macos']);
        if (!isWindows && !isUnix) {
          p.push(`${at}.platforms 应为 ["windows"] 或 ["linux","macos"]`);
          continue;
        }
        let variant;
        if (isWindows) {
          const value = s.when?.settings?.windowsServer;
          const keys = s.when && typeof s.when === 'object' ? Object.keys(s.when) : [];
          if (!same(keys, ['settings']) || !same(Object.keys(s.when.settings ?? {}), ['windowsServer'])) {
            p.push(`${at}.when 只能包含 settings.windowsServer`);
          }
          if (!WINDOWS_SERVER_OPTIONS.includes(value)) {
            p.push(`${at}.when.settings.windowsServer 不在 options 内: ${JSON.stringify(value)}`);
            continue;
          }
          variant = value === '' ? 'cmd' : 'exe';
          const expected = variant === 'cmd' ? 'vscode-css-language-server.cmd' : 'vscode-css-language-server.exe';
          if (s.command !== expected) p.push(`${at}.command 应为 ${expected}（windowsServer=${JSON.stringify(value)}）`);
        } else {
          if (Object.hasOwn(s, 'when')) p.push(`${at}（linux/macos）不应带 when`);
          variant = 'unix';
          if (s.command !== 'vscode-css-language-server') p.push(`${at}.command 应为 vscode-css-language-server`);
        }
        if (!LANGUAGES.includes(s.language)) {
          p.push(`${at}.language 不支持: ${JSON.stringify(s.language)}（仅 css/scss/less）`);
          continue;
        }
        const key = `${s.language}|${variant}`;
        if (seen.has(key)) p.push(`重复条目: ${s.language}/${variant}（languageServers[${seen.get(key)}] 与 [${i}]）`);
        else seen.set(key, i);
      }
      for (const language of LANGUAGES) {
        for (const variant of ['cmd', 'exe', 'unix']) {
          if (!seen.has(`${language}|${variant}`)) p.push(`缺少条目: ${language}/${variant}`);
        }
      }
      return p;
    },
  },
  {
    title: 'requires entries',
    run(ctx) {
      const p = [];
      const requires = ctx.manifest.requires;
      if (!Array.isArray(requires) || requires.length === 0) return ['requires 缺失或为空'];
      const settingKeys = new Set((ctx.manifest.contributes?.settings ?? []).map((s) => s?.key));
      const commandIds = new Set((ctx.manifest.contributes?.commands ?? []).map((c) => c?.id));
      const defined = (key) => REQUIRED_LOCALES.every((file) => typeof ctx.locales?.[file]?.[key] === 'string' && ctx.locales[file][key].trim());
      for (const [i, req] of requires.entries()) {
        const at = `requires[${i}]`;
        if (!req || typeof req !== 'object') {
          p.push(`${at} 不是对象`);
          continue;
        }
        const ref = typeof req.program === 'string' ? /^\$\{setting:([^}]+)\}$/.exec(req.program) : null;
        if (!ref) p.push(`${at}.program 应为 \${setting:<key>}: ${JSON.stringify(req.program)}`);
        else if (!settingKeys.has(ref[1])) p.push(`${at}.program 引用了不存在的设置: ${ref[1]}`);
        const fallback = req.fallback;
        if (!fallback || typeof fallback !== 'object' || typeof fallback.windows !== 'string' || !fallback.windows || typeof fallback.default !== 'string' || !fallback.default) {
          p.push(`${at}.fallback 必须同时包含 windows 与 default`);
        }
        if (!commandIds.has(req.install)) p.push(`${at}.install 指向不存在的命令: ${JSON.stringify(req.install)}`);
        if (typeof req.url !== 'string' || !req.url.startsWith('https://')) p.push(`${at}.url 必须是 https:// 链接`);
        const msg = typeof req.message === 'string' ? /^%([A-Za-z0-9_.-]+)%$/.exec(req.message) : null;
        if (!msg) p.push(`${at}.message 应为 %key% 引用`);
        else if (!defined(msg[1])) p.push(`${at}.message 引用了未定义的键: ${msg[1]}`);
      }
      return p;
    },
  },
  {
    title: 'install-server command',
    run(ctx) {
      const p = [];
      const commands = ctx.manifest.contributes?.commands;
      if (!Array.isArray(commands)) return ['contributes.commands 缺失'];
      const command = commands.find((c) => c?.id === 'install-server');
      if (!command) return ['缺少命令 install-server'];
      if (!same(command.command, { windows: 'npm.cmd', default: 'npm' })) p.push('command 应为 { windows: "npm.cmd", default: "npm" }');
      if (!same(command.args, INSTALL_ARGS)) p.push(`args 应恒等于 ${JSON.stringify(INSTALL_ARGS)}`);
      if (command.shell !== false) p.push('shell 应为 false');
      if (command.in !== 'background') p.push('in 应为 "background"');
      if (command.cwd !== '${plugin:dir}') p.push('cwd 应为 "${plugin:dir}"');
      if (!same(command.when, { remote: false, settings: { windowsServer: '' } })) {
        p.push('when 应为 { remote: false, settings: { windowsServer: "" } }');
      }
      const defined = (key) => REQUIRED_LOCALES.every((file) => typeof ctx.locales?.[file]?.[key] === 'string' && ctx.locales[file][key].trim());
      for (const field of ['title', 'confirm']) {
        const ref = typeof command[field] === 'string' ? /^%([A-Za-z0-9_.-]+)%$/.exec(command[field]) : null;
        if (!ref) p.push(`${field} 应为 %key% 引用`);
        else if (!defined(ref[1])) p.push(`${field} 引用了未定义的键: ${ref[1]}`);
      }
      return p;
    },
  },
  {
    title: 'permissions and coverage',
    run(ctx) {
      const p = [];
      const perms = ctx.manifest.permissions;
      if (!Array.isArray(perms) || perms.length === 0) return ['permissions 缺失或为空'];
      for (const [i, perm] of perms.entries()) {
        const at = `permissions[${i}]`;
        if (!perm || typeof perm !== 'object' || Array.isArray(perm)) {
          p.push(`${at} 应为 { kind: "process", command, args? } 对象（不允许字符串形式）`);
          continue;
        }
        if (perm.kind !== 'process') p.push(`${at}.kind 应为 "process"`);
        if (typeof perm.command !== 'string' || !perm.command.trim()) p.push(`${at}.command 缺失`);
        if (Object.hasOwn(perm, 'args') && (!Array.isArray(perm.args) || perm.args.some((a) => typeof a !== 'string'))) {
          p.push(`${at}.args 必须是字符串数组`);
        }
        const extra = Object.keys(perm).filter((k) => !['kind', 'command', 'args'].includes(k));
        if (extra.length) p.push(`${at} 含未知字段: ${extra.join(', ')}`);
      }
      const programPerm = (command) => perms.some((perm) => perm && typeof perm === 'object' && perm.kind === 'process' && perm.command === command && !Object.hasOwn(perm, 'args'));
      const invocationPerm = (command) => perms.some((perm) => perm && typeof perm === 'object' && perm.kind === 'process' && perm.command === command && same(perm.args, INSTALL_ARGS));
      if (!programPerm('vscode-css-language-server')) p.push('缺少程序名权限: vscode-css-language-server（覆盖 .exe 入口）');
      if (!programPerm('vscode-css-language-server.cmd')) p.push('缺少程序名权限: vscode-css-language-server.cmd');
      if (!invocationPerm('npm')) p.push(`缺少 npm 的启动方式权限，args 须恒等于 ${JSON.stringify(INSTALL_ARGS)}`);
      if (!invocationPerm('npm.cmd')) p.push(`缺少 npm.cmd 的启动方式权限，args 须恒等于 ${JSON.stringify(INSTALL_ARGS)}`);

      const bareProgram = perms.filter((perm) => perm && typeof perm === 'object' && !Object.hasOwn(perm, 'args') && perm.command === 'vscode-css-language-server');
      const cases = [
        { command: 'vscode-css-language-server.cmd', args: ['--stdio'], platform: 'windows', why: '.cmd 服务器入口' },
        { command: 'vscode-css-language-server.exe', args: ['--stdio'], platform: 'windows', why: '.exe 服务器入口' },
        { command: 'vscode-css-language-server', args: ['--stdio'], platform: 'linux', why: 'Linux 服务器入口' },
        { command: 'vscode-css-language-server', args: ['--stdio'], platform: 'macos', why: 'macOS 服务器入口' },
        { command: 'npm.cmd', args: INSTALL_ARGS, platform: 'windows', why: 'Windows 安装命令' },
        { command: 'npm', args: INSTALL_ARGS, platform: 'linux', why: 'Linux/macOS 安装命令' },
      ];
      for (const c of cases) {
        if (!permittedDirect(perms, c.command, c.args, c.platform)) p.push(`未被权限覆盖: ${c.why}（${c.command}）`);
      }
      if (permittedDirect(bareProgram, 'vscode-css-language-server.cmd', ['--stdio'], 'windows')) {
        p.push('模拟结果异常: 裸名权限不应覆盖 .cmd 入口（Windows 补 .exe 后比较）');
      }
      return p;
    },
  },
  {
    title: 'server package version pin',
    run(ctx) {
      const p = [];
      const found = [];
      for (const text of strings(ctx.manifest)) {
        if (text.includes('vscode-langservers-extracted@')) found.push(text);
      }
      if (found.length !== 3) {
        p.push(`清单中应恰有 3 处 vscode-langservers-extracted@ 引用（2 权限 + 1 命令），实际 ${found.length} 处: ${found.join(', ')}`);
      }
      for (const text of found) {
        if (text !== SERVER_PACKAGE) p.push(`版本钉死不一致: ${text}（期望 ${SERVER_PACKAGE}）`);
      }
      for (const [file, data] of Object.entries(ctx.locales ?? {})) {
        for (const [key, value] of Object.entries(data)) {
          if (typeof value !== 'string') continue;
          for (const match of value.matchAll(/vscode-langservers-extracted@[0-9A-Za-z.+-]+/g)) {
            if (match[0] !== SERVER_PACKAGE) p.push(`locales/${file} › ${key} 中的版本与钉死版本不一致: ${match[0]}`);
          }
        }
      }
      return p;
    },
  },
  {
    title: 'snippets structure and prefixes',
    run(ctx) {
      const p = [];
      const files = ctx.manifest.contributes?.snippets;
      if (!Array.isArray(files) || files.length === 0) return ['contributes.snippets 缺失或为空'];
      const seenNames = new Map();
      const parsedFiles = new Map();
      const validated = new Set();
      const load = (path) => {
        if (parsedFiles.has(path)) return parsedFiles.get(path);
        const full = join(ctx.pluginDir, path);
        if (!existsSync(full)) {
          p.push(`片段文件不存在: ${path}`);
          parsedFiles.set(path, null);
          return null;
        }
        try {
          const data = JSON.parse(readFileSync(full, 'utf8'));
          if (!data || typeof data !== 'object' || Array.isArray(data)) {
            p.push(`片段文件顶层必须是对象: ${path}`);
            parsedFiles.set(path, null);
            return null;
          }
          parsedFiles.set(path, data);
          return data;
        } catch (error) {
          p.push(`片段文件解析失败: ${path}: ${error.message}`);
          parsedFiles.set(path, null);
          return null;
        }
      };
      // A snippet file may be mounted for several languages (e.g. shared.json); validate its
      // entries once and check name uniqueness across distinct files.
      for (const entry of files) {
        if (!entry || typeof entry.language !== 'string' || !entry.language) p.push('contributes.snippets 条目缺少 language');
        if (!entry || typeof entry.path !== 'string' || !entry.path) {
          p.push('contributes.snippets 条目缺少 path');
          continue;
        }
        const data = load(entry.path);
        if (!data || validated.has(entry.path)) continue;
        validated.add(entry.path);
        for (const [name, spec] of Object.entries(data)) {
          const where = `${entry.path} › "${name}"`;
          if (seenNames.has(name)) p.push(`片段名重复: "${name}"（${seenNames.get(name)} 与 ${entry.path}）`);
          else seenNames.set(name, entry.path);
          if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
            p.push(`${where}: 条目必须是对象`);
            continue;
          }
          const prefixes = typeof spec.prefix === 'string' ? [spec.prefix] : Array.isArray(spec.prefix) ? spec.prefix : null;
          if (!prefixes || prefixes.length === 0 || prefixes.some((x) => typeof x !== 'string' || !x.trim())) {
            p.push(`${where}: prefix 必须是非空字符串或字符串数组`);
          }
          const lines = typeof spec.body === 'string' ? [spec.body] : Array.isArray(spec.body) ? spec.body : null;
          if (!lines || lines.length === 0 || lines.some((l) => typeof l !== 'string')) {
            p.push(`${where}: body 必须是字符串或字符串数组`);
          } else {
            if (lines.join('').trim() === '') p.push(`${where}: body 为空`);
            for (const problem of scanSnippetBody(lines.join('\n'))) p.push(`${where}: ${problem}`);
          }
          if (typeof spec.description !== 'string' || !spec.description.trim()) p.push(`${where}: description 不能为空`);
          if (Object.hasOwn(spec, 'scope') && typeof spec.scope !== 'string') p.push(`${where}: scope 必须是逗号分隔的字符串`);
        }
      }
      for (const language of LANGUAGES) {
        const owners = new Map();
        for (const entry of files) {
          const data = entry && entry.path ? parsedFiles.get(entry.path) : null;
          if (!data || (entry.language !== language && entry.language !== '*')) continue;
          for (const [name, spec] of Object.entries(data)) {
            if (!spec || typeof spec !== 'object') continue;
            const scope = typeof spec.scope === 'string' ? spec.scope.split(',').map((s) => s.trim()).filter(Boolean) : [];
            if (scope.length > 0 && !scope.includes(language)) continue;
            const prefixes = typeof spec.prefix === 'string' ? [spec.prefix] : Array.isArray(spec.prefix) ? spec.prefix : [];
            for (const prefix of prefixes) {
              if (typeof prefix !== 'string') continue;
              const owner = `"${name}"（${entry.path}）`;
              if (owners.has(prefix)) p.push(`${language}: 前缀 "${prefix}" 重复 — ${owners.get(prefix)} 与 ${owner}`);
              else owners.set(prefix, owner);
            }
          }
        }
      }
      return p;
    },
  },
  {
    title: 'sass excluded',
    run(ctx) {
      const p = [];
      const servers = ctx.manifest.contributes?.languageServers ?? [];
      const snippets = ctx.manifest.contributes?.snippets ?? [];
      for (const [i, s] of servers.entries()) {
        if (s?.language === 'sass') p.push(`languageServers[${i}] 不应绑定 sass`);
      }
      for (const [i, s] of snippets.entries()) {
        if (s?.language === 'sass' || /(^|\/)sass\.json$/.test(s?.path ?? '')) p.push(`contributes.snippets[${i}] 不应包含 sass`);
      }
      return p;
    },
  },
];

function resolvePluginDir() {
  const arg = process.argv.slice(2).find((a) => !a.startsWith('-'));
  if (arg) return resolve(arg);
  const pluginsDir = join(REPO, 'plugins');
  const candidates = existsSync(pluginsDir)
    ? readdirSync(pluginsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(join(pluginsDir, d.name, 'plugin.json')))
        .map((d) => join(pluginsDir, d.name))
    : [];
  if (candidates.length === 1) return candidates[0];
  if (candidates.length === 0) throw new Error('未找到 plugins/*/plugin.json，可传入插件目录作为参数');
  throw new Error(`找到多个插件目录，请传入要校验的插件目录: ${candidates.map(rel).join(', ')}`);
}

function main() {
  let pluginDir;
  try {
    pluginDir = resolvePluginDir();
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exit(2);
  }
  const ctx = { pluginDir, manifest: undefined };
  const loadProblems = [];
  ctx.manifest = readJson(join(pluginDir, 'plugin.json'), loadProblems);
  console.log(`winc-css-hints check · ${rel(join(pluginDir, 'plugin.json'))}`);
  console.log('');
  let failed = 0;
  if (loadProblems.length > 0 || !ctx.manifest || typeof ctx.manifest !== 'object') {
    for (const message of loadProblems) console.log(`FAIL  ${message}`);
    process.exit(1);
  }
  CHECKS.forEach((check, index) => {
    const label = String(index + 1).padStart(2, ' ');
    let problems;
    try {
      problems = check.run(ctx);
    } catch (error) {
      problems = [`校验执行异常: ${error.stack ?? error}`];
    }
    if (problems.length === 0) {
      console.log(`PASS  ${label}  ${check.title}`);
    } else {
      failed += 1;
      console.log(`FAIL  ${label}  ${check.title} — ${problems.length} 个问题`);
      for (const message of problems) console.log(`          - ${message}`);
    }
  });
  console.log('');
  if (failed > 0) {
    console.log(`${failed} / ${CHECKS.length} 项检查失败`);
    process.exit(1);
  }
  console.log(`全部 ${CHECKS.length} 项检查通过`);
}

main();
