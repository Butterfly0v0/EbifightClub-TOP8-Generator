const { app, BrowserWindow, dialog, Menu, session, shell } = require('electron')
const { mkdirSync } = require('node:fs')
const path = require('node:path')
const { startAppServer } = require('./server-bundle.cjs')

function configurePortableProfile() {
  const dir = process.env.PORTABLE_EXECUTABLE_DIR
  if (!dir) return
  const profile = path.join(dir, 'TOP8-data', 'profile')
  mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
}

configurePortableProfile()

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

let mainWindow = null
let serverHandle = null

function dataRoot() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'TOP8-data')
  }
  if (!app.isPackaged) {
    return path.join(app.getPath('userData'), 'data')
  }
  const beside = path.join(path.dirname(process.execPath), 'TOP8-data')
  try {
    mkdirSync(beside, { recursive: true })
    return beside
  } catch {
    return path.join(app.getPath('userData'), 'data')
  }
}

function buildMenu(root) {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '打开数据文件夹',
          click: () => {
            mkdirSync(root, { recursive: true })
            void shell.openPath(root)
          },
        },
        { type: 'separator' },
        { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'togglefullscreen', label: '全屏' },
        { role: 'resetZoom', label: '重置缩放' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: '开发者工具' },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

async function createWindow() {
  const distDir = path.join(app.getAppPath(), 'dist')
  const root = dataRoot()
  mkdirSync(root, { recursive: true })

  const serverOptions = {
    distDir,
    cacheDir: path.join(root, 'sha-cache'),
    userAssetsDir: path.join(root, 'user-assets'),
    savesDir: path.join(root, 'saves'),
    host: '127.0.0.1',
  }
  try {
    serverHandle = await startAppServer({ ...serverOptions, port: 47321 })
  } catch {
    serverHandle = await startAppServer({ ...serverOptions, port: 0 })
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    title: 'EbifightClub TOP8',
    backgroundColor: '#09090d',
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  const localOrigin = new URL(serverHandle.url).origin

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(localOrigin)) return { action: 'allow' }
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(localOrigin)) return
    event.preventDefault()
    void shell.openExternal(url)
  })

  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'local-fonts' || permission === 'fullscreen' || permission === 'pointerLock')
  })
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    return permission === 'local-fonts' || permission === 'fullscreen' || permission === 'pointerLock'
  })

  session.defaultSession.on('will-download', (_event, item) => {
    const filename = item.getFilename() || 'TOP8.png'
    const chosen = dialog.showSaveDialogSync(mainWindow, {
      title: '保存文件',
      defaultPath: path.join(app.getPath('downloads'), filename),
    })
    if (!chosen) {
      item.cancel()
      return
    }
    item.setSavePath(chosen)
  })

  buildMenu(root)
  await mainWindow.loadURL(serverHandle.url)
}

app.whenReady().then(() => {
  void createWindow().catch((err) => {
    dialog.showErrorBox('EbifightClub TOP8 无法启动', err instanceof Error ? err.message : String(err))
    app.quit()
  })
})

app.on('second-instance', () => {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('before-quit', () => {
  void serverHandle?.close()
})
