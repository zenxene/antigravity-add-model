'use strict';
// P2：内嵌管理页。顶层窗口直接加载 /_addon/（CSP frame-ancestors 'none'，不能 iframe）。
const { BrowserWindow, app, shell } = require('electron');

let win = null;

function sameOrigin(url, port) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1' && parsed.port === String(port);
  } catch {
    return false;
  }
}

function openExternal(url) {
  if (/^https?:/i.test(url)) void shell.openExternal(url);
}

function ensureWindow(port) {
  if (win && !win.isDestroyed()) return win;
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Antigravity 模型代理',
    backgroundColor: '#111317',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.__port = port;
  if (process.platform !== 'darwin' && typeof win.setMenu === 'function') win.setMenu(null);

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!sameOrigin(url, win.__port)) {
      event.preventDefault();
      openExternal(url);
    }
  });

  // 关窗只隐藏，退到托盘；真正退出由 main 置 app.isQuitting。
  win.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    win = null;
  });

  return win;
}

async function show(managementUrl, port) {
  const w = ensureWindow(port);
  if (w.__port !== port) {
    w.__port = port;
  }
  try {
    await w.loadURL(managementUrl);
  } catch (error) {
    // 加载失败通常意味着服务刚重启/token 轮换，交给调用方重试。
    throw new Error(`管理页加载失败：${error.message}`);
  }
  if (w.isMinimized()) w.restore();
  w.show();
  w.focus();
  return w;
}

function destroy() {
  if (win && !win.isDestroyed()) win.destroy();
  win = null;
}

module.exports = { show, destroy, ensureWindow, sameOrigin };
