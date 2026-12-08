'use strict';
// 路径解析：壳只定位仓库脚本与产物，不复制、不打包代理本体。
const path = require('node:path');
const fs = require('node:fs');

const APPDATA = process.env.APPDATA || path.join(require('node:os').homedir(), 'AppData', 'Roaming');

// 打包版没有 UI 改路径，按约定写配置文件（先按 electron-builder productName，再按 dev 包名）。
const CONFIG_FILE_CANDIDATES = [
  path.join(APPDATA, 'Antigravity Proxy Tray', 'tray-config.json'),
  path.join(APPDATA, 'antigravity-proxy-tray', 'tray-config.json'),
];

function readConfiguredRoot() {
  for (const file of CONFIG_FILE_CANDIDATES) {
    try {
      // PowerShell 5.1 的 Set-Content -Encoding UTF8 会带 BOM，JSON.parse 会因此失败。
      const value = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (value && typeof value.repoRoot === 'string' && value.repoRoot.trim()) {
        return { root: path.resolve(value.repoRoot.trim()), file };
      }
    } catch {
      /* 文件不存在或格式不对都继续尝试下一个 */
    }
  }
  return null;
}

const configured = readConfiguredRoot();
const CONFIG_FILE = configured ? configured.file : CONFIG_FILE_CANDIDATES[0];

const REPO_ROOT = process.env.ANTIGRAVITY_ADDON_ROOT
  ? path.resolve(process.env.ANTIGRAVITY_ADDON_ROOT)
  : configured
    ? configured.root
    : path.resolve(__dirname, '..', '..');

const SERVICE_SCRIPT = path.join(REPO_ROOT, 'scripts', 'desktop-service.mjs');
const SERVICE_RUNTIME = path.join(REPO_ROOT, 'dist', 'standaloneService.js');

// PATH 里的 node 可能是沙箱运行时（v20，不满足 engines>=22.12），必须用绝对路径。
const NODE_EXE = process.env.ANTIGRAVITY_NODE
  ? path.resolve(process.env.ANTIGRAVITY_NODE)
  : process.platform === 'win32'
    ? 'C:\\Program Files\\nodejs\\node.exe'
    : process.execPath;

const ASSETS = path.join(__dirname, '..', 'assets');
const DEFAULT_PORT = 50999;

function missingParts() {
  const missing = [];
  if (!fs.existsSync(SERVICE_SCRIPT)) missing.push(SERVICE_SCRIPT);
  if (!fs.existsSync(SERVICE_RUNTIME)) missing.push(SERVICE_RUNTIME);
  if (!fs.existsSync(NODE_EXE)) missing.push(NODE_EXE);
  return missing;
}

function configHint() {
  return (
    `当前解析到的仓库：${REPO_ROOT}\n` +
    `可设环境变量 ANTIGRAVITY_ADDON_ROOT，或写配置文件：\n${CONFIG_FILE}\n` +
    `内容示例：{"repoRoot": "C:\\\\路径\\\\antigravity-add-model"}`
  );
}

function assertRepoReady() {
  const missing = missingParts();
  if (missing.length) {
    throw new Error(`找不到运行代理所需的文件：\n${missing.join('\n')}\n${configHint()}`);
  }
}

function sourceMtimeDrift() {
  const src = path.join(REPO_ROOT, 'src', 'standaloneService.ts');
  const dist = SERVICE_RUNTIME;
  try {
    const srcTime = fs.statSync(src).mtimeMs;
    const distTime = fs.statSync(dist).mtimeMs;
    // 秒级抖动不算漂移（本仓库副本 src 曾比 dist 新 3 秒）。
    return srcTime - distTime > 60 * 1000;
  } catch {
    return false;
  }
}

module.exports = {
  REPO_ROOT,
  SERVICE_SCRIPT,
  SERVICE_RUNTIME,
  NODE_EXE,
  ASSETS,
  DEFAULT_PORT,
  CONFIG_FILE,
  assertRepoReady,
  configHint,
  sourceMtimeDrift,
};
