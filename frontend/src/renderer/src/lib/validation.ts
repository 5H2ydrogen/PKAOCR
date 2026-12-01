import Decimal from 'decimal.js'
import {
  invoiceFields,
  itemColumns,
  type AttachmentKey,
  type InvoiceDraft,
  type ReimbursementForm
} from './models'

const Exact = Decimal.clone({ precision: 64, rounding: Decimal.ROUND_HALF_UP })
type FormKey = 'name' | 'payment' | 'customPayment' | 'category' | AttachmentKey
export type FormErrors = Partial<Record<FormKey, string>>

export function validateForm(form: ReimbursementForm): FormErrors {
  const errors: FormErrors = {}
  if (!form.name.trim()) errors.name = '请填写姓名'
  else if (form.name.trim().length > 100) errors.name = '姓名最多填写 100 个字符'
  if (!form.payment) errors.payment = '请选择付款方式'
  if (form.payment === '其他' && !form.customPayment.trim()) errors.customPayment = '请填写付款方式'
  if (!form.category) errors.category = '请选择类别'
  if (!form.attachments.invoice_pdf.length) errors.invoice_pdf = '请添加发票'
  if (!form.attachments.payments.length) errors.payments = '请至少添加一张付款凭证'
  return errors
}

function validDate(value: string): boolean {
  const parts = /^(\d{1,4})[年/.-](\d{1,2})[月/.-](\d{1,2})日?$/.exec(value)
  if (!parts) return false
  const [, y, m, d] = parts
  const date = new Date(0)
  date.setUTCFullYear(Number(y), Number(m) - 1, Number(d))
  return (
    Number(y) > 0 &&
    date.getUTCFullYear() === Number(y) &&
    date.getUTCMonth() === Number(m) - 1 &&
    date.getUTCDate() === Number(d)
  )
}

export function inspectInvoice(draft: InvoiceDraft): {
  errors: Record<string, string>
  warnings: string[]
  grossByRow: Record<string, string | null>
} {
  const { fields, items, candidates } = draft
  const errors: Record<string, string> = {}
  const warnings = [...draft.notices]
  const grossByRow: Record<string, string | null> = {}

  function decimal(raw: string, key: string, label: string, cents: boolean): Decimal | null {
    if (!raw.trim()) return null
    const text = raw.trim().replace(/[￥¥,]/g, '')
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(text)) {
      errors[key] = `${label}必须是有效十进制数值`
      return null
    }
    const value = new Exact(text)
    if (text.replace(/[+.-]/g, '').replace(/^0+/, '').length > 28 || value.abs().gt('1e15')) {
      errors[key] = `${label}超出支持范围`
      return null
    }
    if (cents && value.decimalPlaces() > 2) {
      errors[key] = `${label}最多保留两位小数`
      return null
    }
    return value
  }

  if (!/^(?:\d{8}|\d{20})$/.test(fields.number.trim())) {
    errors.number = '请确认发票号码（8 位或 20 位数字）'
  }
  if (fields.code.trim() && !/^(?:\d{10}|\d{12})$/.test(fields.code.trim())) {
    errors.code = '发票代码应为 10 或 12 位数字，也可留空'
  }
  if (fields.check_last6.trim() && !/^\d{6}$/.test(fields.check_last6.trim())) {
    errors.check_last6 = '校验码后六位应为 6 位数字，也可留空'
  }
  if (fields.issued_on.trim() && !validDate(fields.issued_on.trim())) {
    errors.issued_on = '开票日期无效，请填写 YYYY-MM-DD'
  }

  const total = decimal(fields.total, 'total', invoiceFields[2][1], true)
  const netTotal = decimal(fields.net_total, 'net_total', invoiceFields[5][1], true)
  const taxTotal = decimal(fields.tax_total, 'tax_total', invoiceFields[6][1], true)
  if (candidates.length > 1)
    warnings.push(`候选发票号码：${candidates.join('、')}。请对照发票手动填写。`)
  if (!fields.issued_on.trim()) warnings.push('开票日期未填写，输出时将留空')
  if (!fields.total.trim()) warnings.push('价税合计未填写，输出时将留空')
  if (netTotal && taxTotal && total && !netTotal.plus(taxTotal).eq(total)) {
    warnings.push('未税合计 + 税额合计 与价税合计不一致')
  }

  const rows = items.flatMap((item, index) => {
    grossByRow[item.id] = null
    if (itemColumns.every(([key]) => !item[key].trim())) return []
    const line = `第 ${index + 1} 行`
    const values = ['quantity', 'unit_price', 'net_amount', 'tax'] as const
    const [quantity, unitPrice, amount, tax] = values.map((key) => {
      const label = itemColumns.find(([column]) => column === key)![1]
      return decimal(
        item[key],
        `${item.id}.${key}`,
        `${line}${label}`,
        key === 'net_amount' || key === 'tax'
      )
    })
    const calculated = quantity && unitPrice ? quantity.times(unitPrice).toDecimalPlaces(2) : null
    const net = item.net_amount.trim() ? amount : calculated
    const gross = net && tax ? net.plus(tax).toDecimalPlaces(2) : null
    grossByRow[item.id] = gross?.toFixed(2) ?? null
    const missing = (['name', ...values] as const).filter((key) => !item[key].trim())
    if (missing.length) {
      const labels = missing.map((key) => itemColumns.find(([column]) => column === key)![1])
      warnings.push(`${line}缺少${labels.join('、')}，请核对`)
    }
    if (!gross) warnings.push(`${line}含税金额无法确定`)
    if (amount && calculated && !amount.eq(calculated)) {
      warnings.push(`${line}数量 × 单价 与金额不一致`)
    }
    return [{ gross, net, tax }]
  })
  if (!rows.length) warnings.push('暂无商品明细，输出时明细字段将留空')

  for (const [label, column, expected] of [
    ['商品含税金额', 'gross', total],
    ['商品未税金额', 'net', netTotal],
    ['商品税额', 'tax', taxTotal]
  ] as const) {
    const amounts = rows.map((row) => row[column])
    if (expected && amounts.length && amounts.every((value) => value !== null)) {
      if (!amounts.reduce((sum, value) => sum.plus(value), new Exact(0)).eq(expected)) {
        warnings.push(`${label}之和与发票合计不一致`)
      }
    }
  }
  return { errors, warnings, grossByRow }
}

export function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}
