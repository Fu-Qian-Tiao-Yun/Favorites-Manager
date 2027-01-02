// electron/preload.js
// Preload script: exposes a safe storage API to the renderer via contextBridge.
// The renderer cannot access Node.js APIs directly – it calls window.electronAPI.*

const { contextBridge, ipcRenderer } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

// ---------------------------------------------------------------------------
// Resolve data directory (mirrors the old storage.ts logic)
// ---------------------------------------------------------------------------
function getDataDir() {
  const home = os.homedir();
  const platform = os.platform();

  if (platform === 'win32') {
    return path.join(
      process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'),
      'Favourites-Manager'
    );
  } else if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Favourites-Manager');
  } else {
    return path.join(home, '.local', 'share', 'Favourites-Manager');
  }
}

const dataDir = getDataDir();
const dataFile = path.join(dataDir, 'data.json');

// Ensure directory exists
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// ---------------------------------------------------------------------------
// In-memory cache + debounced flush
// ---------------------------------------------------------------------------
let cache = {};
let saveTimer = null;

// Load existing data on startup
if (fs.existsSync(dataFile)) {
  try {
    cache = JSON.parse(fs.readFileSync(dataFile, 'utf-8'));
    console.log(`[Preload] Loaded data from ${dataFile}`);
  } catch (err) {
    console.error('[Preload] Failed to parse data file, starting fresh:', err);
    cache = {};
  }
} else {
  console.log(`[Preload] No data file found, creating fresh at ${dataFile}`);
}

function doFlush() {
  try {
    fs.writeFileSync(dataFile, JSON.stringify(cache, null, 2), 'utf-8');
  } catch (err) {
    console.error('[Preload] Failed to write data file:', err);
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    doFlush();
  }, 300);
}

// ---------------------------------------------------------------------------
// Expose API to the renderer
// ---------------------------------------------------------------------------
// 本地图片代理地址（主进程启动的 127.0.0.1 服务），首次成功获取后缓存
let cachedImageBase = '';
function getImageBase() {
  if (cachedImageBase) return cachedImageBase;
  try {
    const port = ipcRenderer.sendSync('local-api-port');
    if (typeof port === 'number' && port > 0) {
      cachedImageBase = `http://127.0.0.1:${port}/api`;
    }
  } catch (err) {
    // 主进程未就绪，下次调用再试
  }
  return cachedImageBase;
}

contextBridge.exposeInMainWorld('electronAPI', {
  getItem(key) {
    return cache[key] ?? null;
  },
  setItem(key, value) {
    cache[key] = value;
    scheduleSave();
  },
  removeItem(key) {
    delete cache[key];
    scheduleSave();
  },
  // Force an immediate flush (e.g. before quitting)
  flush() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    doFlush();
  },
  /**
   * 本地封面图片代理的基地址，例如 http://127.0.0.1:12345/api。
   * 未就绪时返回空字符串。
   */
  imageBase() {
    return getImageBase();
  },
  /**
   * 通过主进程抓取网页（桌面网络直连，无 CORS 限制）。
   * 用于封面提取：Electron 客户端用的是住宅/办公 IP，
   * 不会被目标站点的反爬风控拦截（Cloudflare 数据中心 IP 会被拦）。
   * 返回 { ok, status, contentType, body, finalUrl } 或 { ok: false, error }。
   */
  /**
   * 导出数据时弹出系统保存窗口，让用户选择保存位置。
   * 返回 { saved: boolean, filePath?: string }。
   */
  async saveFileDialog({ defaultName, content }) {
    try {
      return await ipcRenderer.invoke('save-file-dialog', { defaultName, content });
    } catch (err) {
      return { saved: false, error: err instanceof Error ? err.message : String(err) };
    }
  },
  async fetchPage(url) {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
      return { ok: false, error: 'invalid url' };
    }
    try {
      return await ipcRenderer.invoke('fetch-page', url);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  },
});
