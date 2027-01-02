import { Typography, Card, Button, Space, message, Divider, Alert, Switch, ColorPicker, Modal, List, Empty, Input } from 'antd'
import {
  PlusOutlined,
  DeleteOutlined,
  DownloadOutlined,
  UploadOutlined,
  ClearOutlined,
  UndoOutlined,
  InboxOutlined,
  LinkOutlined,
  SettingOutlined,
  DatabaseOutlined,
  SunOutlined,
  MoonOutlined,
  GlobalOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useRef, useState } from 'react'
import { useUIStore } from '../stores/uiStore'
import { useDBStore } from '../stores/dbStore'
import {
  exportData,
  importData,
  moveAllToTrash,
  getTrash,
  restoreFromTrash,
  purgeTrashEntry,
  getItemTrash,
  restoreItemFromTrash,
  purgeItemTrashEntry,
  emptyTrash,
  TRASH_RETENTION_MS,
  type TrashEntry,
  type TrashItemEntry,
} from '../core/database'

const { Title, Text } = Typography

export default function SettingsPage() {
  const { t, i18n } = useTranslation()
  const {
    language,
    darkMode,
    themeColor,
    customColors,
    folderIconSyncTheme,
    setLanguage,
    setThemeColor,
    setDarkMode,
    addCustomColor,
    removeCustomColor,
    setFolderIconSyncTheme,
    festiveTheme,
    setFestiveTheme,
  } = useUIStore()

  const { folders, loadFolders: reloadFolders } = useDBStore()

  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  // 取色板内的临时颜色：拖动时不更新主题，关闭取色板后才应用一次
  const [pickerColor, setPickerColor] = useState<string>(themeColor)
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashEntries, setTrashEntries] = useState<TrashEntry[]>([])
  const [trashItemEntries, setTrashItemEntries] = useState<TrashItemEntry[]>([])
  const [importText, setImportText] = useState('')
  const [importModalOpen, setImportModalOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const colors = [
    '#0078d7', '#00a4ef', '#00b294', '#00cfc8',
    '#5c2d91', '#e3008c', '#d13438', '#ff8c00',
    '#107c10', '#7a7574', '#404040', '#8764b8'
  ]

  const handleLanguageChange = (lang: 'en' | 'zh') => {
    setLanguage(lang)
    i18n.changeLanguage(lang)
    message.success(t('success_update'))
  }

  const handleColorChange = (color: string) => {
    setThemeColor(color)
    message.success(t('success_update'))
  }

  const handleColorPicker = (value: any) => {
    const hex = typeof value === 'string' ? value : value?.toHexString?.()
    if (!hex) return
    setPickerColor(hex)
  }

  const handleColorPickerOpenChange = (open: boolean) => {
    if (open) {
      setPickerColor(themeColor)
      setColorPickerOpen(true)
      return
    }
    setColorPickerOpen(false)
    const finalColor = pickerColor
    if (!finalColor) return
    if (finalColor !== themeColor) {
      handleColorChange(finalColor)
    }
    // 把最终选定的颜色加入自定义色板（去重由 store 处理）
    if (!colors.includes(finalColor)) {
      addCustomColor(finalColor)
    }
  }

  // ── 导出 ──────────────────────────────────────────────────────────────────
  const handleExport = async () => {
    try {
      const json = exportData()
      const filename = `favourites-backup-${new Date().toISOString().slice(0, 10)}.json`

      // 电脑端（Electron）：弹出系统保存窗口，让用户选择保存位置
      if (window.electronAPI?.saveFileDialog) {
        const result = await window.electronAPI.saveFileDialog({ defaultName: filename, content: json })
        if (result?.saved) {
          message.success(t('export_success'))
        }
        return
      }

      // 手机端（Android App）：打开系统分享面板，可分享到 QQ、微信等
      const capPlugins = (window as unknown as {
        Capacitor?: { Plugins?: Record<string, unknown> }
      }).Capacitor?.Plugins
      const fileShare = capPlugins?.['FileShare'] as
        | { shareFile: (options: { filename: string; content: string; title: string }) => Promise<void> }
        | undefined
      if (fileShare && typeof fileShare.shareFile === 'function') {
        await fileShare.shareFile({ filename, content: json, title: t('export_data') })
        message.success(t('export_success'))
        return
      }

      // 手机浏览器：支持文件分享时使用系统分享
      const file = new File([json], filename, { type: 'application/json' })
      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean }
      if (typeof navigator.share === 'function' && nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: filename })
        message.success(t('export_success'))
        return
      }

      // 其他环境：普通下载
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
      message.success(t('export_success'))
    } catch (err) {
      // 用户取消系统分享时不提示错误
      if ((err as { name?: string })?.name === 'AbortError') return
      console.error('Export failed:', err)
      message.error(t('export_failed'))
    }
  }

  // ── 导入（文件）──────────────────────────────────────────────────────────
  const handleImportFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        importData(reader.result as string)
        reloadFolders()
        message.success(t('import_success'))
      } catch (err) {
        console.error('Import failed:', err)
        message.error(t('import_failed'))
      }
    }
    reader.onerror = () => message.error(t('import_failed'))
    reader.readAsText(file)
    return false // prevent antd auto upload
  }

  // ── 导入（粘贴文本）───────────────────────────────────────────────────────
  const handleImportText = () => {
    try {
      importData(importText)
      reloadFolders()
      setImportModalOpen(false)
      setImportText('')
      message.success(t('import_success'))
    } catch (err) {
      console.error('Import failed:', err)
      message.error(t('import_failed'))
    }
  }

  // ── 一键清理 ──────────────────────────────────────────────────────────────
  const handleClearAll = () => {
    Modal.confirm({
      title: t('clear_all_title'),
      content: t('clear_all_confirm', { count: folders.length }),
      okText: t('confirm'),
      okButtonProps: { danger: true },
      cancelText: t('cancel'),
      onOk: () => {
        try {
          const count = moveAllToTrash()
          reloadFolders()
          message.success(t('clear_all_done', { count }))
        } catch (err) {
          console.error('Clear all failed:', err)
          message.error(t('error_occurred'))
        }
      },
    })
  }

  // ── 回收站 ────────────────────────────────────────────────────────────────
  const refreshTrash = () => {
    setTrashEntries(getTrash())
    setTrashItemEntries(getItemTrash())
  }

  const handleOpenTrash = () => {
    refreshTrash()
    setTrashOpen(true)
  }

  const handleRestore = (entry: TrashEntry) => {
    restoreFromTrash(entry.originalFolderId)
    refreshTrash()
    reloadFolders()
    message.success(t('trash_restored', { name: entry.name }))
  }

  const handlePurge = (entry: TrashEntry) => {
    Modal.confirm({
      title: t('trash_purge_confirm_title'),
      content: t('trash_purge_confirm', { name: entry.name }),
      okText: t('confirm'),
      okButtonProps: { danger: true },
      cancelText: t('cancel'),
      onOk: () => {
        purgeTrashEntry(entry.originalFolderId)
        refreshTrash()
        message.success(t('trash_purged'))
      },
    })
  }

  const handleRestoreItem = (entry: TrashItemEntry) => {
    restoreItemFromTrash(entry.item.id)
    refreshTrash()
    reloadFolders()
    message.success(t('trash_item_restored', { name: entry.item.title || entry.item.url || t('untitled') }))
  }

  const handlePurgeItem = (entry: TrashItemEntry) => {
    const name = entry.item.title || entry.item.url || t('untitled')
    Modal.confirm({
      title: t('trash_purge_confirm_title'),
      content: t('trash_purge_confirm', { name }),
      okText: t('confirm'),
      okButtonProps: { danger: true },
      cancelText: t('cancel'),
      onOk: () => {
        purgeItemTrashEntry(entry.item.id)
        refreshTrash()
        message.success(t('trash_purged'))
      },
    })
  }

  const handleEmptyTrash = () => {
    Modal.confirm({
      title: t('trash_empty_confirm_title'),
      content: t('trash_empty_confirm', { count: trashEntries.length + trashItemEntries.length }),
      okText: t('confirm'),
      okButtonProps: { danger: true },
      cancelText: t('cancel'),
      onOk: () => {
        emptyTrash()
        refreshTrash()
        message.success(t('trash_emptied'))
      },
    })
  }

  const daysLeft = (deletedAt: number) =>
    Math.max(0, Math.ceil((deletedAt + TRASH_RETENTION_MS - Date.now()) / (24 * 60 * 60 * 1000)))

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      <Title level={2}><SettingOutlined /> {t('settings_title')}</Title>

      {/* Language Settings */}
      <Card 
        title={t('language_title')}
        style={{ marginBottom: '1.5rem' }}
      >
        <Space size="middle">
          <Button
            type={language === 'en' ? 'primary' : 'default'}
            onClick={() => handleLanguageChange('en')}
          >
            <GlobalOutlined /> {t('english')}
          </Button>
          <Button
            type={language === 'zh' ? 'primary' : 'default'}
            onClick={() => handleLanguageChange('zh')}
          >
            <GlobalOutlined /> {t('chinese')}
          </Button>
        </Space>
      </Card>

      {/* Password Protection Info */}
      <Card
        title={t('password_protection')}
        style={{ marginBottom: '1.5rem' }}
      >
        <Alert
          message={t('password_protection_title')}
          description={t('password_protection_desc')}
          type="info"
          showIcon
          style={{ marginBottom: '1rem' }}
        />
        <Text type="secondary">
          {t('password_protection_instruction')}
        </Text>
      </Card>

      {/* Appearance Settings */}
      <Card 
        title={t('display_title')}
        style={{ marginBottom: '1.5rem' }}
      >
        {/* Dark Mode */}
        <div style={{ marginBottom: '1.5rem' }}>
          <Title level={5} style={{ marginBottom: '1rem' }}>
            {t('display_mode')}
          </Title>
          <Space size="middle">
            <Button
              type={!darkMode ? 'primary' : 'default'}
              onClick={() => setDarkMode(false)}
            >
              <SunOutlined /> {t('light_mode')}
            </Button>
            <Button
              type={darkMode ? 'primary' : 'default'}
              onClick={() => setDarkMode(true)}
            >
              <MoonOutlined /> {t('dark_mode')}
            </Button>
          </Space>
        </div>

        <Divider />

        {/* Theme Color */}
        <div>
          <Title level={5} style={{ marginBottom: '1rem' }}>
            {t('theme_color')}
          </Title>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {colors.map(color => (
              <Button
                key={color}
                type={themeColor === color ? 'primary' : 'default'}
                onClick={() => handleColorChange(color)}
                style={{
                  width: '3rem',
                  height: '3rem',
                  padding: 0,
                  background: color,
                  borderColor: color,
                }}
              />
            ))}

            {/* 用户自定义颜色 */}
            {customColors.map(color => (
              <Button
                key={color}
                type={themeColor === color ? 'primary' : 'default'}
                onClick={() => handleColorChange(color)}
                onContextMenu={(e) => {
                  // 右键删除自定义颜色
                  e.preventDefault()
                  removeCustomColor(color)
                }}
                title={t('custom_color_remove_hint')}
                style={{
                  width: '3rem',
                  height: '3rem',
                  padding: 0,
                  background: color,
                  borderColor: color,
                }}
              />
            ))}

            {/* 取色板按钮 */}
            <ColorPicker
              open={colorPickerOpen}
              onOpenChange={handleColorPickerOpenChange}
              value={colorPickerOpen ? pickerColor : themeColor}
              onChange={handleColorPicker}
              showText
              disabledAlpha
            >
              <Button
                icon={<PlusOutlined />}
                style={{ width: '3rem', height: '3rem', padding: 0 }}
                title={t('custom_color_add')}
              />
            </ColorPicker>
          </div>
          <Text type="secondary" style={{ display: 'block', marginTop: '0.75rem', fontSize: '0.75rem' }}>
            {t('custom_color_hint')}
          </Text>
        </div>

        <Divider />

        {/* 2027 羊年贺新春特别主题 */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: '2.75rem',
                  height: '2.75rem',
                  flexShrink: 0,
                  borderRadius: 10,
                  background: 'radial-gradient(circle at 30% 25%, #e23b2e, #b3121f 70%)',
                  border: '2px solid #f7d774',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 10px rgba(179, 18, 31, 0.4)',
                }}
              >
                <svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="#f7d774" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 12C8 8 3 11 5 15c1 2 4 2 5 0 1-2-1-3-2-2" />
                  <path d="M20 12c4-4 9-1 7 3-1 2-4 2-5 0-1-2 1-3 2-2" />
                  <path d="M16 11c-3 1-5 4-4 8 1 3 2 5 4 6 2-1 3-3 4-6 1-4-1-7-4-8Z" />
                </svg>
              </div>
              <div>
                <Title level={5} style={{ margin: 0 }}>
                  {t('festive_theme_title')}
                </Title>
                <Text type="secondary" style={{ fontSize: '0.8125rem' }}>
                  {t('festive_theme_desc')}
                </Text>
              </div>
            </div>
            <Switch
              checked={festiveTheme}
              onChange={(checked) => {
                setFestiveTheme(checked)
                message.success(t('success_update'))
              }}
            />
          </div>
        </div>

        <Divider />

        {/* 收藏夹图标颜色自动同步 */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <div>
              <Title level={5} style={{ margin: 0 }}>
                {t('folder_icon_sync_title')}
              </Title>
              <Text type="secondary" style={{ fontSize: '0.8125rem' }}>
                {t('folder_icon_sync_desc')}
              </Text>
            </div>
            <Switch
              checked={folderIconSyncTheme}
              onChange={setFolderIconSyncTheme}
            />
          </div>
        </div>
      </Card>

      {/* Data Management */}
      <Card title={<><DatabaseOutlined /> {t('data_management')}</>}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Text>{t('export_import_desc')}</Text>
          <Space wrap>
            <Button icon={<DownloadOutlined />} onClick={handleExport}>
              {t('export_data')}
            </Button>
            <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
              {t('import_data')}
            </Button>
            <Button icon={<LinkOutlined />} onClick={() => setImportModalOpen(true)}>
              {t('import_paste')}
            </Button>
            <Button icon={<InboxOutlined />} onClick={handleOpenTrash}>
              {t('trash_open')}
            </Button>
            <Button danger icon={<ClearOutlined />} onClick={handleClearAll}>
              {t('clear_all')}
            </Button>
          </Space>
          <Text type="secondary" style={{ fontSize: '0.75rem' }}>
            {t('clear_all_hint')}
          </Text>
          {/* 隐藏的文件选择框 */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) handleImportFile(file)
              e.target.value = ''
            }}
          />
        </Space>
      </Card>

      {/* 导入（粘贴 JSON）弹窗 */}
      <Modal
        title={t('import_paste')}
        open={importModalOpen}
        onCancel={() => { setImportModalOpen(false); setImportText('') }}
        onOk={handleImportText}
        okText={t('confirm')}
        cancelText={t('cancel')}
        width={560}
      >
        <Input.TextArea
          rows={10}
          placeholder={t('import_paste_placeholder')}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
        />
      </Modal>

      {/* 回收站弹窗 */}
      <Modal
        title={t('trash_open')}
        open={trashOpen}
        onCancel={() => setTrashOpen(false)}
        footer={trashEntries.length + trashItemEntries.length > 0 ? [
          <Button key="empty" danger onClick={handleEmptyTrash}>
            {t('trash_empty')}
          </Button>,
          <Button key="close" type="primary" onClick={() => setTrashOpen(false)}>
            {t('cancel')}
          </Button>,
        ] : undefined}
        width={560}
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          {t('trash_hint')}
        </Text>
        {trashEntries.length === 0 && trashItemEntries.length === 0 ? (
          <Empty description={t('trash_empty_desc')} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          <>
            {trashEntries.length > 0 && (
              <>
                <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('trash_folders')}</Text>
                <List
                  dataSource={trashEntries}
                  renderItem={(entry) => (
                    <List.Item
                      actions={[
                        <Button
                          key="restore"
                          size="small"
                          icon={<UndoOutlined />}
                          onClick={() => handleRestore(entry)}
                        >
                          {t('trash_restore')}
                        </Button>,
                        <Button
                          key="purge"
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => handlePurge(entry)}
                        />,
                      ]}
                    >
                      <List.Item.Meta
                        title={entry.name}
                        description={
                          <>
                            <DeleteOutlined style={{ marginRight: 6 }} />
                            {t('trash_deleted_at', {
                              date: new Date(entry.deleted_at).toLocaleString(),
                              days: daysLeft(entry.deleted_at),
                            })}
                            {entry.items.length > 0 && ` · ${entry.items.length} ${t('items')}`}
                          </>
                        }
                      />
                    </List.Item>
                  )}
                />
              </>
            )}
            {trashItemEntries.length > 0 && (
              <>
                <Text strong style={{ display: 'block', margin: trashEntries.length > 0 ? '16px 0 8px' : '0 0 8px' }}>
                  {t('trash_items')}
                </Text>
                <List
                  dataSource={trashItemEntries}
                  renderItem={(entry) => (
                    <List.Item
                      actions={[
                        <Button
                          key="restore"
                          size="small"
                          icon={<UndoOutlined />}
                          onClick={() => handleRestoreItem(entry)}
                        >
                          {t('trash_restore')}
                        </Button>,
                        <Button
                          key="purge"
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => handlePurgeItem(entry)}
                        />,
                      ]}
                    >
                      <List.Item.Meta
                        title={entry.item.title || entry.item.url || t('untitled')}
                        description={
                          <>
                            <DeleteOutlined style={{ marginRight: 6 }} />
                            {t('trash_deleted_at', {
                              date: new Date(entry.deleted_at).toLocaleString(),
                              days: daysLeft(entry.deleted_at),
                            })}
                          </>
                        }
                      />
                    </List.Item>
                  )}
                />
              </>
            )}
          </>
        )}
      </Modal>
    </div>
  )
}
