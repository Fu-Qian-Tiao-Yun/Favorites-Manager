import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface Config {
  language: 'zh' | 'en'
  themeColor: string
  darkMode: boolean
  /** 用户自定义添加的主题色（取色板保存的颜色） */
  customColors: string[]
  /** 收藏夹卡片图标颜色自动同步主题色；关闭后使用收藏夹自己的颜色 */
  folderIconSyncTheme: boolean
  /** 2027 羊年贺新春特别主题 */
  festiveTheme: boolean
}

interface UIState extends Config {
  setLanguage: (lang: 'zh' | 'en') => void
  setThemeColor: (color: string) => void
  setDarkMode: (dark: boolean) => void
  toggleDarkMode: () => void
  addCustomColor: (color: string) => void
  removeCustomColor: (color: string) => void
  setFolderIconSyncTheme: (sync: boolean) => void
  setFestiveTheme: (on: boolean) => void
}

/** 贺新春主题的主色（中国红） */
export const FESTIVE_PRIMARY = '#C8102E'

/** 当前界面强调色：贺新春主题开启时统一用中国红 */
export const useAccentColor = (): string =>
  useUIStore((state) => (state.festiveTheme ? FESTIVE_PRIMARY : state.themeColor))

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      language: 'en',
      themeColor: '#0078d7',
      darkMode: false,
      customColors: [],
      folderIconSyncTheme: true,
      festiveTheme: false,
      
      setLanguage: (lang) => set({ language: lang }),
      setThemeColor: (color) => set({ themeColor: color }),
      setDarkMode: (dark) => set({ darkMode: dark }),
      toggleDarkMode: () => set((state) => ({ darkMode: !state.darkMode })),
      addCustomColor: (color) =>
        set((state) => ({
          customColors: state.customColors.includes(color)
            ? state.customColors
            : [...state.customColors, color].slice(-24), // 最多保留 24 个自定义色
        })),
      removeCustomColor: (color) =>
        set((state) => ({ customColors: state.customColors.filter((c) => c !== color) })),
      setFolderIconSyncTheme: (sync) => set({ folderIconSyncTheme: sync }),
      setFestiveTheme: (on) => set({ festiveTheme: on }),
    }),
    {
      name: 'favourite-ui-config',
    }
  )
)
