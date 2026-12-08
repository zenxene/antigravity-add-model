'use strict';
// P1：只做 desktop-service.mjs 的薄封装。不读 state.json、不拼鉴权、不 kill pid。
const { execFile } = require('node:child_process');
const net = require('node:net');
const paths = require('./paths');

const TIMEOUT_MS = 10000;
const PROBE_TIMEOUT_MS = 1200;

function runService(command) {
  return new Promise((resolve, reject) => {
    execFile(
      paths.NODE_EXE,
      [paths.SERVICE_SCRIPT, command],
      {
        cwd: paths.REPO_ROOT,
        windowsHide: true,
        timeout: TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        if (error) {
          if (error.killed) {
            reject(Object.assign(new Error(`${command} 超时（${TIMEOUT_MS / 1000}s）`), { code: 'TIMEOUT' }));
            return;
          }
          const message = (stderr || '').trim() || error.message;
          reject(
            Object.assign(new Error(message || `${command} 执行失败（exit ${error.code}）`), {
              code: 'SERVICE_ERROR',
            }),
          );
          return;
        }
        const text = (stdout || '').trim();
        if (!text) {
          resolve({});
          return;
        }
        try {
          resolve(JSON.parse(text));
        } catch {
          reject(new Error(`${command} 输出不是 JSON：${text.slice(0, 200)}`));
        }
      },
    );
  });
}

function probePort(port, timeout = PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(timeout, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function status() {
  const out = await runService('status');
  return out && out.status === 'running' ? out : null;
}

async function readState() {
  try {
    const running = await status();
    if (running) {
      return {
        kind: 'running',
        endpoint: running.endpoint || `http://127.0.0.1:${running.port || paths.DEFAULT_PORT}`,
        port: running.port || paths.DEFAULT_PORT,
        pid: running.pid,
      };
    }
    const port = paths.DEFAULT_PORT;
    const occupied = await probePort(port);
    if (occupied) {
      return {
        kind: 'port-conflict',
        port,
        message: `端口 ${port} 有监听，但不是本仓库的代理实例`,
      };
    }
    return { kind: 'stopped', port };
  } catch (error) {
    return { kind: 'unhealthy', port: paths.DEFAULT_PORT, message: error.message };
  }
}

async function start() {
  const out = await runService('start');
  if (!out || out.status !== 'running') throw new Error('start 未返回 running 状态');
  if (!/^http:\/\/127\.0\.0\.1:\d+\/_addon\/#token=[a-f0-9]{64}$/.test(out.managementUrl || '')) {
    throw new Error('start 返回的 managementUrl 不可用（缺 #token）');
  }
  return out;
}

async function stop() {
  const out = await runService('stop');
  if (!out || out.status !== 'stopped') throw new Error('stop 未返回 stopped 状态');
  return out;
}

module.exports = { runService, status, readState, start, stop, probePort };
