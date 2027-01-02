import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { ConfigProvider, Spin, theme } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import enUS from 'antd/locale/en_US'
import { useUIStore } from './stores/uiStore'
import Layout from './components/Layout'
import ShareHandler from './utils/shareHandler'

// 路由页面按需加载：先把界面外壳显示出来，再加载对应页面的代码
const HomePage = lazy(() => import('./pages/HomePage'))
const ItemsPage = lazy(() => import('./pages/ItemsPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))

const { darkAlgorithm } = theme

function App() {
  const { language, darkMode, themeColor, festiveTheme } = useUIStore()

  return (
    <ConfigProvider
      locale={language === 'zh' ? zhCN : enUS}
      theme={{
        token: {
          // 贺新春主题：以中国红为主色，金黄为辅色
          colorPrimary: festiveTheme ? '#C8102E' : themeColor,
          colorLink: festiveTheme ? '#C8102E' : undefined,
          colorInfo: festiveTheme ? '#C8102E' : undefined,
          borderRadius: 8,
        },
        algorithm: darkMode ? darkAlgorithm : undefined,
      }}
    >
      <div className={`${darkMode ? 'dark-theme' : 'light-theme'}${festiveTheme ? ' festive-theme' : ''}`}>
        <Suspense fallback={<div style={{ textAlign: 'center', padding: '3rem' }}><Spin size="large" /></div>}>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="folder/:id" element={<ItemsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        </Suspense>
        {/* 手机端系统分享接收：监听 Capacitor 插件并弹出收藏流程 */}
        <ShareHandler />
      </div>
    </ConfigProvider>
  )
}

export default App
