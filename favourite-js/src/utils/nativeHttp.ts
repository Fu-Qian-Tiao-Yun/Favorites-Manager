// 设备本地 HTTP 桥接：Electron（Windows/macOS/Linux）和 Android App 共用。
//
// - Electron：preload 暴露的 window.electronAPI.fetchPage，由主进程抓取。
// - Android：原生插件 NativeHttp.fetchPage（NativeHttpPlugin.java）。
//
// 请求从用户自己的网络发出，不经过 Cloudflare 等服务器 IP，
// 因此不会被 B 站等站点的风控拦住。浏览器里没有这两个桥接，返回 false。

export interface NativeFetchResult {
  ok: boolean
  status?: number
  contentType?: string
  body?: string
  /** 跟随重定向后的最终地址（用于解析 b23.tv 短链接） */
  finalUrl?: string
  error?: string
}

interface NativeHttpPlugin {
  fetchPage: (options: { url: string }) => Promise<NativeFetchResult>
}

interface CapacitorGlobal {
  Plugins?: Record<string, unknown>
  isNativePlatform?: () => boolean
  getPlatform?: () => string
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor
  return cap || null
}

function getElectronApi(): ElectronAPI | null {
  if (typeof window === 'undefined') return null
  const api = (window as unknown as { electronAPI?: ElectronAPI }).electronAPI
  return api && typeof api.fetchPage === 'function' ? api : null
}

/** 当前环境是否有 Android 原生抓取插件 */
export function getNativeHttp(): NativeHttpPlugin | null {
  const cap = getCapacitor()
  if (!cap) return null
  // 只在原生 App 内启用：浏览器里 Capacitor.isNativePlatform() 为 false
  if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return null
  const plugin = cap.Plugins?.['NativeHttp'] as NativeHttpPlugin | undefined
  return plugin && typeof plugin.fetchPage === 'function' ? plugin : null
}

export function hasNativeHttp(): boolean {
  return getNativeHttp() !== null
}

/** 当前是否为 Android 原生 App（图片拦截器只在 Android App 里注册） */
export function isAndroidApp(): boolean {
  const cap = getCapacitor()
  if (!cap) return false
  if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return false
  if (typeof cap.getPlatform === 'function' && cap.getPlatform() !== 'android') return false
  return true
}

/** 当前环境是否有设备本地抓取能力（Electron 或 Android App） */
export function hasDeviceFetch(): boolean {
  return getElectronApi() !== null || getNativeHttp() !== null
}

/**
 * 用设备本地网络抓页（Electron 走主进程，Android 走原生插件）。
 * 失败时返回 { ok: false, error }，不抛异常。
 */
export async function deviceFetchPage(url: string): Promise<NativeFetchResult> {
  const electronApi = getElectronApi()
  if (electronApi) {
    try {
      const r = await electronApi.fetchPage(url)
      return {
        ok: !!r.ok,
        status: r.status,
        contentType: r.contentType,
        body: r.body,
        finalUrl: r.finalUrl || url,
        error: r.error,
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  const plugin = getNativeHttp()
  if (!plugin) return { ok: false, error: 'native http unavailable' }
  try {
    return await plugin.fetchPage({ url })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
