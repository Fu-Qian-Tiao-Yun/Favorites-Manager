// Unified storage abstraction.
// On Electron (PC): delegates to the preload script's file-backed storage
//   via window.electronAPI (data lives in <AppData>/Local/Favourites-Manager/data.json)
// On Android / Web: delegates to the built-in localStorage.

import { isElectron } from './platform'

// ---------------------------------------------------------------------------
// Interface (mirrors the subset of Storage we actually use)
// ---------------------------------------------------------------------------
interface StorageBackend {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

// ---------------------------------------------------------------------------
// Electron backend – calls into the preload script via contextBridge
// ---------------------------------------------------------------------------
class ElectronStorage implements StorageBackend {
  getItem(key: string): string | null {
    // @ts-ignore – exposed by preload.js via contextBridge
    const value = window.electronAPI.getItem(key)
    if (value !== null) return value
    // 旧版 preload 因沙箱无法运行，数据实际存在 localStorage 里。
    // 首次切到 data.json 时把旧数据迁移过去，避免用户看到空列表。
    try {
      const legacy = localStorage.getItem(key)
      if (legacy !== null) {
        // @ts-ignore
        window.electronAPI.setItem(key, legacy)
        return legacy
      }
    } catch { /* localStorage 不可用则忽略 */ }
    return null
  }

  setItem(key: string, value: string): void {
    // @ts-ignore
    window.electronAPI.setItem(key, value)
  }

  removeItem(key: string): void {
    // @ts-ignore
    window.electronAPI.removeItem(key)
  }
}

// ---------------------------------------------------------------------------
// Singleton accessor
// ---------------------------------------------------------------------------
let _backend: StorageBackend | null = null

function getBackend(): StorageBackend {
  if (_backend) return _backend

  // @ts-ignore – exposed by preload.js via contextBridge
  if (isElectron() && typeof window.electronAPI !== 'undefined') {
    _backend = new ElectronStorage()
  } else {
    _backend = localStorage
  }

  return _backend
}

/**
 * Drop-in replacement for `localStorage` throughout the app.
 * On PC it writes to a JSON file in AppData via the preload script;
 * on Android it uses localStorage.
 */
export const storage = {
  getItem: (key: string): string | null => getBackend().getItem(key),
  setItem: (key: string, value: string): void => getBackend().setItem(key, value),
  removeItem: (key: string): void => getBackend().removeItem(key),
}
