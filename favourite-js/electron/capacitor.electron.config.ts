import { join } from 'path';
import { defineConfig } from '@capawesome/capacitor-electron/config';
import { mainFetchPage } from './localCoverServer';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  // 允许加载主进程本地图片代理（http://127.0.0.1:<随机端口>）
  "img-src 'self' data: blob: http://127.0.0.1:*",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' https: wss: http://127.0.0.1:*",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export default defineConfig({
  window: {
    width: 1200,
    height: 800,
  },
  csp: {
    policy: CSP,
  },
  hooks: {
    windowFactory(options) {
      // __dirname at runtime is the *compiled* output dir (electron/build/).
      // preload.js lives one level up in electron/preload.js.
      options.webPreferences = {
        ...options.webPreferences,
        preload: join(__dirname, '..', 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        // 必须关闭 sandbox：preload 需要 require('fs'/'os'/'path') 读写 data.json，
        // 沙箱里的 preload 无法加载这些模块，会静默失败导致 window.electronAPI 不存在。
        sandbox: false,
      };
      const { BrowserWindow, ipcMain } = require('electron');

      // ------------------------------------------------------------------
      // fetch-page: 主进程代抓网页（封面提取用）。
      // 桌面端直连网络（住宅/办公 IP），不会被 B 站等站点的数据中心 IP 风控拦截；
      // 且主进程 fetch 没有 CORS 限制。请求头 / cookie 逻辑与安卓端一致。
      // ------------------------------------------------------------------
      if (!ipcMain.listenerCount('fetch-page')) {
        ipcMain.handle('fetch-page', async (_event: unknown, url: string) => mainFetchPage(url));
      }

      // ------------------------------------------------------------------
      // save-file-dialog: 导出数据时弹出系统保存窗口，让用户选择保存位置。
      // ------------------------------------------------------------------
      if (!ipcMain.listenerCount('save-file-dialog')) {
        ipcMain.handle('save-file-dialog', async (_event: unknown, payload: { defaultName: string; content: string }) => {
          const { dialog } = require('electron');
          const fs = require('fs');
          const win = BrowserWindow.getFocusedWindow();
          const result = await dialog.showSaveDialog(win, {
            defaultPath: payload?.defaultName || 'favourites-backup.json',
            filters: [
              { name: 'JSON', extensions: ['json'] },
              { name: 'All Files', extensions: ['*'] },
            ],
          });
          if (result.canceled || !result.filePath) {
            return { saved: false };
          }
          fs.writeFileSync(result.filePath, payload?.content || '', 'utf-8');
          return { saved: true, filePath: result.filePath };
        });
      }

      const win = new BrowserWindow(options);
      // 调试开关：设置环境变量 ELECTRON_DEBUG=1 后启动打包版，
      // 会自动打开 DevTools（生产构建默认禁用了 F12，方便排查问题）。
      if (process.env.ELECTRON_DEBUG) {
        win.webContents.openDevTools({ mode: 'detach' });
      }
      return win;
    },
  },
});
