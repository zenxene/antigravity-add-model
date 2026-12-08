'use strict';
// 把仓库根现成的托盘/图标资源复制进 assets，避免壳自带一份会漂移的拷贝。
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = process.env.ANTIGRAVITY_ADDON_ROOT
  ? path.resolve(process.env.ANTIGRAVITY_ADDON_ROOT)
  : path.resolve(__dirname, '..', '..');
const ASSETS = path.resolve(__dirname, '..', 'assets');

const ITEMS = [
  ['icon.png', 'icon.png'],
  ['trayTemplate.png', 'trayTemplate.png'],
  ['trayTemplate@2x.png', 'trayTemplate@2x.png'],
];

fs.mkdirSync(ASSETS, { recursive: true });

let copied = 0;
let skipped = 0;
for (const [sourceName, targetName] of ITEMS) {
  const source = path.join(REPO_ROOT, sourceName);
  const target = path.join(ASSETS, targetName);
  if (!fs.existsSync(source)) {
    console.warn(`[assets] 缺少源文件，跳过：${source}`);
    skipped += 1;
    continue;
  }
  const sourceStat = fs.statSync(source);
  const targetStat = fs.existsSync(target) ? fs.statSync(target) : null;
  if (targetStat && targetStat.size === sourceStat.size && targetStat.mtimeMs >= sourceStat.mtimeMs) {
    continue;
  }
  fs.copyFileSync(source, target);
  copied += 1;
}

console.log(`[assets] 已复制 ${copied} 个，跳过 ${skipped} 个 -> ${ASSETS}`);
if (copied + skipped === 0) process.exitCode = 1;
