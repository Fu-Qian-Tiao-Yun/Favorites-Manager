import { ipcMain } from 'electron';

import { createCapacitorElectronApp } from '@capawesome/capacitor-electron';
import config from './capacitor.electron.config';
import { startLocalCoverServer } from './localCoverServer';

// 本地封面图片代理（和安卓端的原生拦截器等价）：
// 只监听 127.0.0.1 的随机端口，端口号通过同步 IPC 告诉 preload。
let localApiPort = 0;

startLocalCoverServer()
  .then((port) => {
    localApiPort = port;
    console.log(`[local-cover] listening on http://127.0.0.1:${port}`);
  })
  .catch((err) => {
    console.error('[local-cover] failed to start:', err);
  });

ipcMain.on('local-api-port', (event) => {
  event.returnValue = localApiPort;
});

createCapacitorElectronApp(config);
