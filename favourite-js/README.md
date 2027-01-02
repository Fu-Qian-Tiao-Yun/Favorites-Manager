# 收藏管理器 — favourite-js（v1.0.2）

项目主力版本，使用 React + TypeScript + Vite 构建，同一套前端代码打包为网页端、Windows 桌面端（Electron）和安卓端（Capacitor）。

完整项目介绍、功能列表和打包说明见仓库根目录的 [`README.md`](../README.md)。

## 快速开始

需要 Node.js 18+ 和 npm 9+。

```bash
npm install
npm run dev        # 开发服务器，默认 http://localhost:5173
```

开发环境的 `/api/extract-cover`、`/api/cover-img` 由 `vite-plugins/coverPlugin.ts` 提供，不需要额外启动后端。

## 常用命令

```bash
npm run build      # 类型检查 + 构建到 dist/
npm run preview    # 预览构建产物
npm run server     # 本地封面服务（端口 3100）
npm run dev:full   # 同时启动封面服务和 Vite
```

## 打包桌面端（Windows）

```bash
npm run build
cd electron
NODE_USE_SYSTEM_CA=1 npm run pack
```

输出在 `electron/dist/`：

- `收藏管理器 Setup 1.0.2.exe`（安装包）
- `win-unpacked/收藏管理器.exe`（免安装版）

需要调试时，用 `ELECTRON_DEBUG=1` 启动程序即可打开 DevTools。

桌面端使用说明：

- 封面在设备本地抓取：主进程通过 IPC `fetch-page` 抓网页，`electron/localCoverServer.ts` 启动本地图片代理（仅监听 `127.0.0.1`）代理显示封面图
- `electron/preload.js` 通过 `window.electronAPI` 暴露存储、抓页和图片代理地址
- 数据保存在 `%LOCALAPPDATA%\Favourites-Manager\data.json`
- 窗口需要 `sandbox: false`，否则 preload 无法加载 `fs` 等模块

## 打包安卓端

需要 Android SDK / Android Studio：

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

安卓端封面抓取由原生代码完成：

- `android/app/src/main/java/com/fuqian/favourites/NativeHttpPlugin.java`：前端调用 `NativeHttp.fetchPage` 抓页面
- `NativeImageWebViewClient.java`：拦截 `/__native_img?url=...` 请求并在设备本地抓取图片
- `MainActivity.java`：注册插件和 WebView 客户端

## 封面提取流程

`src/utils/autoRecognize.ts` 中的 `extractCoverFromUrl` 会按运行环境分流：

- 桌面端 / 安卓端：`hasDeviceFetch()` 为真，走 `extractCoverViaDevice`
  1. B 站 BV 号 → 官方接口
  2. 抓目标页面 → 解析 `og:image` / `twitter:image`（并解析 `b23.tv` 短链接）
  3. 失败后回退到线上接口
- 网页端：直接调用线上接口 `/api/extract-cover`

封面显示时由 `src/utils/presetCovers.ts` 的 `proxiedCoverUrl` 选择图片地址：

- 安卓端：`/__native_img?url=...`
- 桌面端：`http://127.0.0.1:<端口>/api/cover-img?url=...`
- 网页端：`/api/cover-img?url=...`

## 数据存储

- 网页端 / 安卓端：`localStorage`
- 桌面端：`electron/preload.js` 写入 `%LOCALAPPDATA%\Favourites-Manager\data.json`
- `src/utils/storage.ts` 会在桌面端首次读取时，把旧版留在 `localStorage` 的数据自动迁移到 `data.json`

## 目录说明

```
favourite-js/
├── src/
│   ├── components/      # 通用组件（卡片、对话框、思维导图等）
│   ├── pages/           # 页面（首页、收藏项、设置、关于）
│   ├── stores/          # Zustand 状态（uiStore、dbStore）
│   ├── core/            # 数据操作（database.ts，基于 JSON 存储）
│   ├── utils/           # 平台识别、抓取、封面、导入导出等工具
│   └── i18n/            # 中英文文案
├── functions/           # Cloudflare Pages Functions
├── vite-plugins/        # 开发环境封面接口
├── server/              # 本地封面服务（可选）
├── electron/            # 桌面端工程
├── android/             # 安卓端工程（Capacitor）
├── public/
└── dist/                # 构建产物
```

## 网页端部署

见 [`DEPLOY.md`](DEPLOY.md)。

## 开源协议

MIT License
