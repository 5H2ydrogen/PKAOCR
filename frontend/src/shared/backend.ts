export type InvoiceFields = Record<
  'number' | 'issued_on' | 'total' | 'code' | 'check_last6' | 'net_total' | 'tax_total',
  string | null
>
export type InvoiceItem = Record<
  'name' | 'specification' | 'unit' | 'quantity' | 'unit_price' | 'net_amount' | 'tax_rate' | 'tax',
  string | null
>
export interface InvoiceRecord extends InvoiceFields {
  items: InvoiceItem[]
  candidates: string[]
  notices: string[]
  source: string
  source_digest: string
}
export interface GenerateRequest {
  submission: {
    name: string
    payment: string
    category: string
    purchase_link: string
    invoice_pdf: string
    verification_png: string | null
    payments: string[]
    photos: string[]
  }
  invoice: InvoiceRecord
  warnings_confirmed: boolean
}

export const mailProviders = ['自动识别', '163邮箱', 'Gmail', 'QQ邮箱'] as const
export type MailProvider = (typeof mailProviders)[number]
export interface MailRequest {
  sender: string
  recipient: string
  authorization: string
  provider: MailProvider
  attachments: string[]
}
export type MailProgress = {
  sent: number
  total: number
} & ({ phase: 'sending' } | { phase: 'sent'; filename: string })
export interface MailResult {
  sent: number
  total: number
  uncertain: boolean
  error: string | null
}
export type BackendError = {
  message: string
  fields?: Record<string, string>
  interrupted?: boolean
}
export type Reply<T> = { ok: true; result: T } | { ok: false; error: BackendError }
export type MailReply = Reply<MailResult> & { historyError?: string }

export interface BackendMethods {
  recognize: { params: { invoice_pdf: string }; result: InvoiceRecord }
  generate: { params: GenerateRequest; result: { output_directory: string } }
  send_mail: { params: MailRequest; result: MailResult }
}

export interface DesktopApi {
  attachmentPath(file: File): string
  zipPath(file: File): Promise<string>
  openInvoicePdf(file: File): Promise<boolean>
  recognize(path: string): Promise<Reply<InvoiceRecord>>
  generate(data: GenerateRequest): Promise<Reply<{ output_directory: string }>>
  openOutput(): Promise<boolean>
  mailHistory(): Promise<Reply<string[]>>
  sendMail(data: MailRequest): Promise<MailReply>
  onMailProgress(callback: (progress: MailProgress) => void): () => void
}
