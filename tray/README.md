# Antigravity Proxy Tray（Electron 托盘壳）

壳只负责托盘、窗口与启停，**不包含**代理本体。代理仍由本仓库 `scripts/desktop-service.mjs` 与 `dist/standaloneService.js` 提供。

## 运行

```powershell
cd tray
npm i                 # 首次；Electron 二进制可能需要 ELECTRON_MIRROR
npm start             # 起窗口
npm run start:hidden  # 只进托盘（开机自启用的参数）
```

前提：仓库根已 `npm run build`（`dist/standaloneService.js` 存在），且 `C:\Program Files\nodejs\node.exe` 可用（PATH 里的 node 若是沙箱 v20，不满足 engines ≥22.12）。

## 仓库路径解析顺序

1. 环境变量 `ANTIGRAVITY_ADDON_ROOT`
2. 配置文件（打包版唯一可行的方式）
   - `%APPDATA%\Antigravity Proxy Tray\tray-config.json`
   - `%APPDATA%\antigravity-proxy-tray\tray-config.json`（开发态）
   内容：`{"repoRoot": "C:\\Users\\<你>\\...\\antigravity-add-model"}`
3. 相对本包目录的 `../..`（仅开发态成立）

## 打包

```powershell
npm run dist          # portable + nsis，产物在 tray/dist-app
```

## 已知取舍

- 退出只关壳，不停代理（IDE 共用 50999）。
- 端口被占按 `port-conflict` 呈现，不重试、不换端口。
- `--debug-state` 会把状态变更追加到 `%APPDATA%\<app>\tray-state.log`，仅用于验收取证。
