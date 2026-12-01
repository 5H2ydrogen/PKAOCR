import type { DesktopApi } from '../shared/backend'

declare global {
  interface Window {
    api: DesktopApi
  }
}

export {}
