'use strict';
// P0/P4 应用生命周期：单实例、启动保活、关窗常驻、退出不停服务。
const { app, Notification } = require('electron');
const paths = require('./paths');
const service = require('./service');
const winMod = require('./win');
const trayMod = require('./tray');

const POLL_MS = 5000;
const hidden = process.argv.includes('--hidden');
// Windows 下 Electron GUI 进程没有 stdout，验收时用 --debug-state 落文件取证。
const debugState = process.argv.includes('--debug-state');

let state = { kind: 'starting' };
let autoStart = false;
let needsRebuild = false;
let pollTimer = null;
let busy = false;

app.setAppUserModelId('dev.local.antigravity.proxy.tray');
app.isQuitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  startHost();
}

function loginArgs() {
  return app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'];
}

function readAutoStart() {
  try {
    return Boolean(app.getLoginItemSettings({ path: process.execPath, args: loginArgs() }).openAtLogin);
  } catch {
    return false;
  }
}

function writeAutoStart(enabled) {
  app.setLoginItemSettings({ openAtLogin: Boolean(enabled), path: process.execPath, args: loginArgs() });
  autoStart = Boolean(enabled);
}

function notify(title, body) {
  try {
    if (Notification.isSupported()) new Notification({ title, body, silent: false }).show();
  } catch {
    /* 通知失败不影响主流程 */
  }
  console.warn(`[tray] ${title}: ${body}`);
}

function logState(extra) {
  const line = `${new Date().toISOString()} state=${state.kind}${state.message ? ` message=${state.message}` : ''}${extra ? ` ${extra}` : ''}`;
  console.log(`[tray] ${line}`);
  if (!debugState) return;
  try {
    const fs = require('node:fs');
    const file = require('node:path').join(app.getPath('userData'), 'tray-state.log');
    fs.appendFileSync(file, `${line}\n`, 'utf8');
  } catch {
    /* 取证失败不阻断 */
  }
}

function refreshMenu() {
  trayMod.rebuild(
    state,
    { autoStart, needsRebuild },
    { onOpen: () => void openManager(), onStart: () => void startService(), onStop: () => void stopService(), onToggleAutoStart: (value) => toggleAutoStart(value), onQuit: () => quit() },
  );
}

function startHost() {
  app.on('second-instance', () => {
    void openManager();
  });

  app.on('activate', () => {
    void openManager();
  });

  // 关掉所有窗口也不退出（P3）
  app.on('window-all-closed', () => {});

  app.on('before-quit', () => {
    app.isQuitting = true;
  });

  app.whenReady().then(onReady).catch((error) => {
    writeCrash('ready', error);
    notify('托盘启动失败', error.message);
    app.quit();
  });
}

function writeCrash(where, error) {
  try {
    const fs = require('node:fs');
    const file = require('node:path').join(app.getPath('userData'), 'tray-error.log');
    fs.appendFileSync(file, `${new Date().toISOString()} ${where}: ${error && (error.stack || error.message || error)}\n`, 'utf8');
  } catch {
    /* 取证失败不阻断 */
  }
}

process.on('uncaughtException', (error) => {
  writeCrash('uncaught', error);
  console.error(error);
});
process.on('unhandledRejection', (error) => {
  writeCrash('unhandled', error);
});

async function onReady() {
  trayMod.create();
  autoStart = readAutoStart();
  needsRebuild = paths.sourceMtimeDrift();
  state = { kind: 'starting' };
  refreshMenu();

  const missing = [];
  try {
    paths.assertRepoReady();
  } catch (error) {
    missing.push(error.message);
    state = { kind: 'error', message: '代理仓库文件缺失，见控制台或通知' };
    refreshMenu();
    logState('repo-missing');
    notify('代理文件缺失', error.message);
    return;
  }

  try {
    state = await ensureRunning();
    logState('startup');
  } catch (error) {
    state = { kind: 'unhealthy', message: error.message };
    notify('代理未能启动', error.message);
    logState('startup-failed');
  }
  refreshMenu();

  if (!hidden) {
    void openManager();
  }
  startPolling();
}

async function ensureRunning() {
  const current = await service.readState();
  if (current.kind === 'running' || current.kind === 'port-conflict') return current;
  const started = await service.start();
  return { kind: 'running', endpoint: started.endpoint, port: started.port, pid: started.pid };
}

async function openManager() {
  if (busy) return;
  busy = true;
  try {
    const started = await service.start(); // 幂等；同时拿到最新 #token
    state = {
      kind: 'running',
      endpoint: started.endpoint,
      port: started.port,
      pid: started.pid,
    };
    refreshMenu();
    await winMod.show(started.managementUrl, started.port || paths.DEFAULT_PORT);
  } catch (error) {
    const current = await service.readState();
    state = { ...current, message: error.message };
    refreshMenu();
    if (state.kind !== 'port-conflict') notify('打开管理页失败', error.message);
  } finally {
    busy = false;
  }
}

async function startService() {
  if (busy) return;
  busy = true;
  try {
    const started = await service.start();
    state = { kind: 'running', endpoint: started.endpoint, port: started.port, pid: started.pid };
  } catch (error) {
    const current = await service.readState();
    state = { ...current, message: error.message };
    notify('启动代理失败', error.message);
  } finally {
    busy = false;
    refreshMenu();
  }
}

async function stopService() {
  if (busy) return;
  busy = true;
  try {
    await service.stop();
    state = await service.readState();
    if (state.kind === 'running') state = { kind: 'stopped', port: paths.DEFAULT_PORT };
  } catch (error) {
    const current = await service.readState();
    state = { ...current, message: error.message };
    notify('停止代理失败', error.message);
  } finally {
    busy = false;
    refreshMenu();
  }
}

function toggleAutoStart(value) {
  try {
    writeAutoStart(value);
  } catch (error) {
    notify('设置开机自启失败', error.message);
  }
  refreshMenu();
}

function quit() {
  app.isQuitting = true;
  winMod.destroy();
  app.quit();
}

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    if (busy) return;
    const next = await service.readState();
    const drift = paths.sourceMtimeDrift();
    const changed = next.kind !== state.kind || drift !== needsRebuild;
    state = { ...next };
    needsRebuild = drift;
    if (changed) {
      logState('poll');
      refreshMenu();
    }
  }, POLL_MS);
}
