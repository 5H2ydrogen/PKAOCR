export const paymentOptions = ['微信', '支付宝', '其他'] as const
export const categories = [
  '重装',
  '洞步',
  '腿步',
  '哨兵',
  '无人机',
  '飞镖',
  '管理',
  '宣传',
  '硬件',
  '新生培训',
  '场地',
  '通用耗材'
] as const

export interface LocalAttachment {
  id: string
  file: File
  path: string
}

export const attachmentGroups = {
  invoice_pdf: {
    label: '发票',
    formats: ['pdf', 'png', 'jpg', 'jpeg'],
    multiple: false,
    required: true
  },
  verification_png: {
    label: '发票查验',
    formats: ['png'],
    multiple: false,
    required: false
  },
  payments: {
    label: '付款凭证',
    formats: ['png', 'jpg', 'jpeg'],
    multiple: true,
    required: true
  },
  photos: {
    label: '实物',
    formats: ['png', 'jpg', 'jpeg'],
    multiple: true,
    required: false
  }
} as const

export type AttachmentKey = keyof typeof attachmentGroups
export type AttachmentGroups = Record<AttachmentKey, LocalAttachment[]>

export interface ReimbursementForm {
  name: string
  payment: (typeof paymentOptions)[number] | ''
  customPayment: string
  category: (typeof categories)[number] | ''
  purchaseLink: string
  attachments: AttachmentGroups
}

export const invoiceFields = [
  ['number', '发票号码'],
  ['issued_on', '开票日期'],
  ['total', '价税合计（元）'],
  ['code', '发票代码'],
  ['check_last6', '校验码后六位'],
  ['net_total', '未税合计（元）'],
  ['tax_total', '税额合计（元）']
] as const

export const itemColumns = [
  ['name', '项目名称'],
  ['specification', '规格型号'],
  ['unit', '单位'],
  ['quantity', '数量'],
  ['unit_price', '单价'],
  ['net_amount', '金额'],
  ['tax_rate', '税率/征收率'],
  ['tax', '税额']
] as const

export type InvoiceKey = (typeof invoiceFields)[number][0]
export type ItemKey = (typeof itemColumns)[number][0]
export type ItemFields = Record<ItemKey, string>
export type ItemRow = ItemFields & { id: string }

export interface InvoiceDraft {
  fields: Record<InvoiceKey, string>
  items: ItemRow[]
  source: string
  sourceDigest: string
  candidates: string[]
  notices: string[]
}

export function emptyInvoice(): InvoiceDraft {
  return {
    fields: {
      number: '',
      issued_on: '',
      total: '',
      code: '',
      check_last6: '',
      net_total: '',
      tax_total: ''
    },
    items: [],
    source: '人工填写',
    sourceDigest: '',
    candidates: [],
    notices: []
  }
}

export type Activity = { kind: 'idle' | 'loading' | 'success' | 'error'; text: string }
