import {
  app,
  dialog,
  shell,
  BrowserWindow,
  ipcMain,
  nativeImage,
  type IpcMainInvokeEvent
} from 'electron'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { is } from '@electron-toolkit/utils'
import type { GenerateRequest, MailReply, MailRequest, Reply } from '../shared/backend'
import { readMailHistory, recordMailAttachment } from './mail-history'
import { PythonBackend } from './python'
import { invoiceCheckUrl } from '../shared/invoice-check'

const bundledWindows = app.isPackaged && process.platform === 'win32'
const projectRoot = bundledWindows
  ? join(process.resourcesPath, 'backend')
  : resolve(__dirname, '../../..')
const backend = new PythonBackend(
  projectRoot,
  bundledWindows ? join(app.getPath('documents'), 'PKAOCR', 'out') : undefined
)
const taskbarIcon = app.isPackaged
  ? undefined
  : nativeImage.createFromPath(join(projectRoot, 'vesna.png'))
let lastOutput: string | null = null
let sendingMail = false

const rendererFile = join(__dirname, '../renderer/index.html')
const devUrl = is.dev ? process.env.ELECTRON_RENDERER_URL : undefined

function isAppPage(url: string): boolean {
  const page = new URL(url)
  if (devUrl) return page.origin === new URL(devUrl).origin
  return page.protocol === 'file:' && fileURLToPath(page) === rendererFile
}

function trusted(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame
  return Boolean(frame && frame === event.sender.mainFrame && isAppPage(frame.url))
}

function denied(): Reply<never> {
  return { ok: false, error: { message: '不允许从此窗口运行本地任务' } }
}

function createWindow(): void {
  const window = new BrowserWindow({
    title: 'PKAOCR',
    width: 1270,
    height: 820,
    minWidth: 480,
    minHeight: 470,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f5f7fa',
    icon: taskbarIcon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  let closeNotice = false
  window.on('close', (event) => {
    if (!backend.busy && !sendingMail) return
    event.preventDefault()
    if (!closeNotice) {
      closeNotice = true
      void dialog
        .showMessageBox(window, { message: '任务正在进行，请等待结果后再关闭窗口。' })
        .finally(() => {
          closeNotice = false
        })
    }
  })
  window.on('closed', () => {
    backend.stop()
    lastOutput = null
  })
  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url === invoiceCheckUrl) {
      void shell.openExternal(invoiceCheckUrl).catch((error) => {
        console.error('无法打开电子发票查验平台', error)
      })
    }
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppPage(url)) event.preventDefault()
  })

  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(rendererFile)
}

void app.whenReady().then(() => {
  if (taskbarIcon) app.dock?.setIcon(taskbarIcon)
  const mailHistoryFile = join(app.getPath('userData'), 'mail-history.json')

  ipcMain.handle('attachment:zip', async (event, path: string) => {
    if (!trusted(event) || typeof path !== 'string' || !isAbsolute(path)) return ''
    try {
      const resolved = await realpath(path)
      return extname(resolved).toLowerCase() === '.zip' ? resolved : ''
    } catch {
      return ''
    }
  })
  ipcMain.handle('invoice:recognize', (event, path: string) => {
    if (!trusted(event) || typeof path !== 'string' || !isAbsolute(path)) return denied()
    return backend.request('recognize', { invoice_pdf: path })
  })
  ipcMain.handle('reimbursement:generate', async (event, data: GenerateRequest) => {
    if (!trusted(event)) return denied()
    lastOutput = null
    const reply = await backend.request('generate', data)
    if (reply.ok) lastOutput = reply.result.output_directory
    return reply
  })
  ipcMain.handle('reimbursement:open-output', async (event) => {
    if (!trusted(event) || !lastOutput) return false
    const path = lastOutput
    try {
      return (await stat(path)).isDirectory() && (await shell.openPath(path)) === ''
    } catch {
      return false
    }
  })
  ipcMain.handle('mail:history', async (event): Promise<Reply<string[]>> => {
    if (!trusted(event)) return denied()
    try {
      return { ok: true, result: await readMailHistory(mailHistoryFile) }
    } catch {
      return { ok: false, error: { message: '无法读取发送历史，请检查应用数据目录。' } }
    }
  })
  ipcMain.handle('mail:send', async (event, data: MailRequest): Promise<MailReply> => {
    if (!trusted(event)) return denied()
    if (sendingMail) return { ok: false, error: { message: '邮件任务正在处理，请等待完成。' } }
    sendingMail = true
    let records = Promise.resolve()
    let historyError: string | undefined
    try {
      const result = await backend.request('send_mail', data, (progress) => {
        if (progress.phase === 'sent') {
          const { filename } = progress
          records = records
            .then(() => recordMailAttachment(mailHistoryFile, filename))
            .catch(() => {
              historyError =
                '部分发送记录无法保存。请检查应用数据目录，邮件发送结果以当前提示为准。'
            })
        }
        if (!event.sender.isDestroyed()) event.sender.send('mail:progress', progress)
      })
      await records
      return { ...result, historyError }
    } finally {
      sendingMail = false
    }
  })

  ipcMain.handle('invoice:open-pdf', async (event, path: unknown) => {
    if (!trusted(event)) {
      return false
    }
    if (typeof path !== 'string' || !isAbsolute(path) || extname(path).toLowerCase() !== '.pdf') {
      return false
    }
    return (await shell.openPath(path)) === ''
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => backend.stop())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
