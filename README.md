# 收藏管理器（Favorites Manager）v1.0.1

一个给数字囤积者的收藏管理工具。可以按文件夹整理链接和文件，自动识别标题与分类，自动抓取网页封面，并支持桌面端、安卓端和网页端。

> 本项目是 AI 辅助开发项目。如果它对你有帮助，欢迎 [请我喝杯咖啡（爱发电）](https://afdian.com/a/F1Q2T3Y4) 支持持续更新。

## 功能

- 文件夹与收藏项（链接 / 文件）的新增、编辑、删除
- 标签、搜索、分类筛选
- 自动识别：根据链接或文件名识别标题、分类（纯离线，不发请求）
- 自动封面：按链接抓取网页封面，支持 B 站、YouTube、抖音、快手、X/Twitter、央视网及普通网页
- 预设封面、自定义封面、封面图片代理显示（解决防盗链）
- 思维导图视图
- 回收站（删除了可恢复，可彻底清空）
- 数据导出 / 导入（JSON 文件或粘贴文本）
- 深色 / 浅色模式、主题色、自定义色板、收藏夹图标颜色同步
- 中 / 英文界面、响应式布局

## 目录结构

```
Favorites-Manager/
├── favourite-js/                 # 主力版本：React + TypeScript + Vite
│   ├── src/                      # 前端源码（页面、组件、状态、工具）
│   ├── functions/                # Cloudflare Pages Functions（封面兜底接口）
│   ├── vite-plugins/             # 开发环境的本地封面接口
│   ├── server/                   # 可选的本地封面服务
│   ├── electron/                 # 桌面端（Electron + capacitor-electron）
│   ├── android/                  # 安卓端（Capacitor + 原生抓取插件）
│   └── dist/                     # 前端构建产物
├── Favourites-manager/           # 鸿蒙 ArkTS 原生版（独立工程）
└── README.md
```

## 技术栈

- 前端：React 18、TypeScript、Vite、Ant Design 5、Zustand、i18next、Tailwind CSS
- 桌面端：Electron 43 + @capawesome/capacitor-electron，electron-builder 打包
- 安卓端：Capacitor 8，原生 Java 插件
- 网页端：Cloudflare Pages + Pages Functions
- 数据存储：JSON（不依赖 SQLite）
  - 网页 / 安卓：`localStorage`
  - 桌面端：`%LOCALAPPDATA%\Favourites-Manager\data.json`

## 封面提取怎么工作

桌面端和安卓端都优先用**设备自己的网络**抓取，不经过 Cloudflare，避免被 B 站等站点的风控拦截：

1. 已知 B 站 BV 号时，先请求官方接口 `api.bilibili.com/x/web-interface/view`
2. 抓取目标页面，解析 `og:image` / `twitter:image` 等封面地址；支持解析 `b23.tv` 短链接
3. 图片显示走本地代理，解决跨域和防盗链：
   - 桌面端：主进程本地图片代理（`http://127.0.0.1:<随机端口>/api/cover-img`）
   - 安卓端：WebView 请求拦截（`/__native_img?url=...`）
4. 如果设备端都失败，才回退到线上 Cloudflare 接口 `/api/extract-cover`

网页端保持原来的线上接口调用方式，不启用设备本地抓取。

相关文件：

- `favourite-js/src/utils/autoRecognize.ts`：封面提取主流程
- `favourite-js/src/utils/nativeHttp.ts`：桌面端 / 安卓端统一抓取封装
- `favourite-js/electron/localCoverServer.ts`：桌面端抓页 + 本地图片代理
- `favourite-js/android/app/src/main/java/com/fuqian/favourites/`：安卓原生插件与图片拦截器

## 开发

需要 Node.js 18+ 和 npm 9+。

```bash
cd favourite-js
npm install
npm run dev
```

开发服务器默认在 `http://localhost:5173`。开发环境的 `/api/extract-cover`、`/api/cover-img` 由 Vite 插件提供，无需额外启动服务。

其他脚本：

```bash
npm run server     # 单独启动本地封面服务（端口 3100）
npm run dev:full   # 同时启动本地封面服务和 Vite
npm run build      # 类型检查 + 构建前端到 dist/
npm run preview    # 预览构建产物
```

## 打包 Windows 桌面端

在 `favourite-js/` 目录执行：

```bash
npm run build
cd electron
NODE_USE_SYSTEM_CA=1 npm run pack
```

输出：

- 安装包：`favourite-js/electron/dist/收藏管理器 Setup <版本号>.exe`
- 免安装版：`favourite-js/electron/dist/win-unpacked/收藏管理器.exe`

说明：

- 如果下载 Electron 时报证书错误 `unable to verify the first certificate`，需要加 `NODE_USE_SYSTEM_CA=1`（上面命令已包含）。
- 调试时可用 `ELECTRON_DEBUG=1` 启动，会自动打开 DevTools。
- `npm run pack` 会先执行 `sync-web.js`，把 `favourite-js/dist` 同步到 `electron/app`。

## 打包安卓端

需要安装 Android Studio 和 Android SDK：

```bash
cd favourite-js
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

生成 APK 位于 `favourite-js/android/app/build/outputs/apk/`。

## 部署网页端

网页端部署到 Cloudflare Pages，构建命令和目录说明见 [`favourite-js/DEPLOY.md`](favourite-js/DEPLOY.md)。

## 鸿蒙原生版

`Favourites-manager/` 是独立的鸿蒙 ArkTS 工程，用 DevEco Studio 打开构建。它与 `favourite-js/` 版本共享功能思路，但代码独立维护。

## 版本

当前版本：**v1.0.1**

- 修复桌面端 preload 因 Electron 沙箱无法运行的问题，恢复设备本地封面提取和本地图片代理
- 桌面端自动把旧版 `localStorage` 数据迁移到 `data.json`
- 兼容 B 站页面里转义写法的封面地址

## 开源协议

MIT License

## 仓库

<https://github.com/Fu-Qian-Tiao-Yun/Favorites-Manager>
