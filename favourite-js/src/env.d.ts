// Type declarations for the Electron preload bridge.
// The preload script (electron/preload.js) exposes window.electronAPI
// via contextBridge – the renderer can call it but has no access to Node.js.

interface ElectronAPI {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  flush(): void
  /** 通过主进程抓取网页（桌面网络直连，无 CORS），用于封面提取 */
  fetchPage(url: string): Promise<{
    ok: boolean
    status?: number
    contentType?: string
    body?: string
    /** 跟随重定向后的最终地址 */
    finalUrl?: string
    error?: string
  }>
  /** 本地图片代理地址前缀（空字符串 = 服务未就绪） */
  imageBase?: () => string
  /** 弹出系统保存窗口导出数据 */
  saveFileDialog?: (payload: { defaultName: string; content: string }) => Promise<{ saved: boolean; filePath?: string; error?: string }>
}

interface Window {
  electronAPI?: ElectronAPI
}
