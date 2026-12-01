import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { DesktopApi, MailProgress } from '../shared/backend'

const api: DesktopApi = {
  attachmentPath: (file) => webUtils.getPathForFile(file),
  zipPath: (file) => ipcRenderer.invoke('attachment:zip', webUtils.getPathForFile(file)),
  openInvoicePdf: (file) => ipcRenderer.invoke('invoice:open-pdf', webUtils.getPathForFile(file)),
  recognize: (path) => ipcRenderer.invoke('invoice:recognize', path),
  generate: (data) => ipcRenderer.invoke('reimbursement:generate', data),
  openOutput: () => ipcRenderer.invoke('reimbursement:open-output'),
  mailHistory: () => ipcRenderer.invoke('mail:history'),
  sendMail: (data) => ipcRenderer.invoke('mail:send', data),
  onMailProgress(callback) {
    const listener = (_event: Electron.IpcRendererEvent, progress: MailProgress): void =>
      callback(progress)
    ipcRenderer.on('mail:progress', listener)
    return () => {
      ipcRenderer.removeListener('mail:progress', listener)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
