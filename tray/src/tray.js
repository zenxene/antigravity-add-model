'use strict';
// P3：托盘图标 + 菜单。对象必须放模块级，否则被 GC 后图标消失。
const path = require('node:path');
const { Tray, Menu, nativeImage } = require('electron');
const paths = require('./paths');

let tray = null;
let colorIcon = null;
let grayIcon = null;
let lastKey = '';

const STATE_TEXT = {
  running: '运行中',
  stopped: '已停止',
  'port-conflict': '端口被占用',
  unhealthy: '不健康',
  starting: '启动中',
  error: '配置异常',
};

function loadIcons() {
  if (colorIcon) return;
  const size = process.platform === 'win32' ? 16 : 22;
  const raw = nativeImage.createFromPath(path.join(paths.ASSETS, 'icon.png'));
  const base = raw.isEmpty() ? nativeImage.createEmpty() : raw.resize({ width: size, height: size });
  colorIcon = base;
  grayIcon = toGray(base);
}

function toGray(image) {
  const { width, height } = image.getSize();
  if (!width || !height) return image;
  const bitmap = Buffer.from(image.toBitmap());
  for (let i = 0; i < bitmap.length; i += 4) {
    // BGRA：按亮度置灰，保留 alpha
    const luminance = Math.round(bitmap[i] * 0.11 + bitmap[i + 1] * 0.59 + bitmap[i + 2] * 0.3);
    bitmap[i] = luminance;
    bitmap[i + 1] = luminance;
    bitmap[i + 2] = luminance;
  }
  return nativeImage.createFromBitmap(bitmap, { width, height });
}

function create(handlers) {
  loadIcons();
  tray = new Tray(grayIcon);
  tray.setToolTip('Antigravity 代理：启动中');
  return tray;
}

function rebuild(state, flags, handlers) {
  if (!tray || tray.isDestroyed()) return;
  const key = `${state.kind}|${flags.autoStart}|${flags.needsRebuild}|${state.message || ''}`;
  if (key === lastKey) {
    tray.setImage(state.kind === 'running' ? colorIcon : grayIcon);
    return;
  }
  lastKey = key;

  const running = state.kind === 'running';
  const text = STATE_TEXT[state.kind] || state.kind;
  tray.setImage(running ? colorIcon : grayIcon);
  tray.setToolTip(`Antigravity 代理：${text}${state.message ? `（${state.message}）` : ''}`);

  const template = [
    { label: `状态：${text}`, enabled: false },
    { type: 'separator' },
    { label: '打开管理页', click: () => handlers.onOpen() },
    { label: '启动代理', enabled: !running, click: () => handlers.onStart() },
    { label: '停止代理', enabled: running, click: () => handlers.onStop() },
    { type: 'separator' },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: Boolean(flags.autoStart),
      click: (item) => handlers.onToggleAutoStart(item.checked),
    },
  ];

  if (flags.needsRebuild) {
    template.push({ label: '源码已更新，需要 rebuild（npm run build）', enabled: false });
  }

  if (state.kind === 'port-conflict' || state.kind === 'unhealthy' || state.kind === 'error') {
    template.push({ type: 'separator' }, { label: '查看日志：~/.gemini/antigravity/.ide-proxy/service.log', enabled: false });
  }

  template.push({ type: 'separator' }, { label: '退出（不停代理）', click: () => handlers.onQuit() });

  tray.setContextMenu(Menu.buildFromTemplate(template));
  if (process.platform === 'win32') tray.setToolTip(`Antigravity 代理：${text}`);
}

function resetKey() {
  lastKey = '';
}

module.exports = { create, rebuild, resetKey, STATE_TEXT };
