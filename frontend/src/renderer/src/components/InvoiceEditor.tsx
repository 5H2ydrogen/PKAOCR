import { useRef, useState, type ReactElement } from 'react'
import { AlertTriangle, FileSpreadsheet, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { invoiceFields, itemColumns, type InvoiceDraft, type ItemRow } from '@/lib/models'
import type { inspectInvoice } from '@/lib/validation'

interface Props {
  draft: InvoiceDraft
  onChange(draft: InvoiceDraft): void
  inspection: ReturnType<typeof inspectInvoice>
  confirmed: boolean
  onConfirm(confirmed: boolean): void
  disabled: boolean
  recognitionLoading: boolean
  confirmationError: boolean
  invoiceSelected: boolean
}

export function InvoiceEditor({
  draft,
  onChange,
  inspection,
  confirmed,
  onConfirm,
  disabled,
  recognitionLoading,
  confirmationError,
  invoiceSelected
}: Props): ReactElement {
  const [selectedId, setSelectedId] = useState('')
  const addButton = useRef<HTMLButtonElement>(null)
  const { errors, warnings, grossByRow } = inspection
  const { fields, items, source } = draft
  const cellErrors = Object.entries(errors).filter(([key]) => key.includes('.'))

  function addRow(): void {
    const row: ItemRow = {
      id: crypto.randomUUID(),
      name: '',
      specification: '',
      unit: '',
      quantity: '',
      unit_price: '',
      net_amount: '',
      tax_rate: '',
      tax: ''
    }
    onChange({ ...draft, items: [...items, row] })
    setSelectedId(row.id)
    requestAnimationFrame(() => document.getElementById(`cell-${row.id}-name`)?.focus())
  }

  return (
    <div className="review-stack" aria-busy={recognitionLoading}>
      <section aria-labelledby="invoice-heading">
        <div className="section-lead section-toolbar">
          <div>
            <h2 id="invoice-heading">发票信息</h2>
            <p>
              {invoiceSelected
                ? '对照发票检查，识别字段可以直接编辑。'
                : '可手动填写，添加发票后也可以开始识别。'}
            </p>
          </div>
          <Badge
            variant={source === '人工填写' ? 'outline' : 'secondary'}
            aria-label={`识别来源：${source}`}
          >
            {recognitionLoading ? '识别中' : source}
          </Badge>
        </div>
        <div className="invoice-fields">
          {invoiceFields.map(([key, label]) => {
            const fieldId = `invoice-${key}`
            const showError = Boolean(errors[key] && (fields[key] || confirmationError))
            return (
              <Field key={key} data-invalid={showError} data-field={key}>
                <FieldLabel htmlFor={fieldId}>
                  {label}
                  {key === 'number' && <span className="required">*</span>}
                </FieldLabel>
                <Input
                  id={fieldId}
                  value={fields[key]}
                  disabled={disabled}
                  required={key === 'number'}
                  placeholder={key === 'issued_on' ? 'YYYY-MM-DD' : '未填写'}
                  aria-invalid={showError}
                  aria-describedby={showError ? `${fieldId}-error` : undefined}
                  onChange={(event) =>
                    onChange({ ...draft, fields: { ...fields, [key]: event.target.value } })
                  }
                />
                {showError && <FieldError id={`${fieldId}-error`}>{errors[key]}</FieldError>}
              </Field>
            )
          })}
        </div>
        {warnings.length > 0 &&
          !recognitionLoading &&
          (fields.number || items.length > 0 || confirmationError) && (
            <Alert className="review-warning">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>请核对</AlertTitle>
              <AlertDescription>
                <ul>
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
      </section>

      <section aria-labelledby="items-heading">
        <div className="section-lead section-toolbar">
          <div>
            <h2 id="items-heading">商品明细</h2>
            <p>单价和金额按发票原值填写。</p>
          </div>
          <div className="table-actions">
            <Button
              ref={addButton}
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={addRow}
            >
              <Plus aria-hidden="true" /> 添加商品行
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled || !items.some(({ id }) => id === selectedId)}
              onClick={() => {
                onChange({ ...draft, items: items.filter(({ id }) => id !== selectedId) })
                setSelectedId('')
                addButton.current?.focus()
              }}
            >
              <Trash2 aria-hidden="true" /> 删除选中行
            </Button>
          </div>
        </div>
        <div className="table-surface">
          <div
            className="detail-table"
            role="region"
            aria-label="商品明细表，可横向滚动"
            tabIndex={0}
          >
            <Table aria-label="商品明细">
              <TableHeader>
                <TableRow>
                  <TableHead className="row-selector" scope="col">
                    <span className="sr-only">选择商品行</span>
                  </TableHead>
                  {itemColumns.map(([key, label]) => (
                    <TableHead key={key} data-column={key} scope="col">
                      {label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, index) => (
                  <TableRow
                    key={item.id}
                    data-state={selectedId === item.id ? 'selected' : undefined}
                  >
                    <TableCell className="row-selector">
                      <Checkbox
                        aria-label={`选中第 ${index + 1} 行`}
                        checked={selectedId === item.id}
                        disabled={disabled}
                        onCheckedChange={(checked) =>
                          setSelectedId(checked === true ? item.id : '')
                        }
                      />
                    </TableCell>
                    {itemColumns.map(([key, label]) => {
                      const errorKey = `${item.id}.${key}`
                      return (
                        <TableCell key={key} data-column={key}>
                          <Input
                            id={`cell-${item.id}-${key}`}
                            aria-label={`第 ${index + 1} 行${label}`}
                            aria-invalid={Boolean(errors[errorKey])}
                            aria-describedby={
                              errors[errorKey] ? `cell-error-${errorKey}` : undefined
                            }
                            disabled={disabled}
                            value={item[key]}
                            onFocus={() => setSelectedId(item.id)}
                            onChange={(event) => {
                              const value = event.target.value
                              onChange({
                                ...draft,
                                items: items.map((row) =>
                                  row.id === item.id ? { ...row, [key]: value } : row
                                )
                              })
                            }}
                          />
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {items.length === 0 && (
            <Empty className="items-empty">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileSpreadsheet aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{recognitionLoading ? '正在识别商品明细…' : '暂无商品明细'}</EmptyTitle>
                {!recognitionLoading && (
                  <EmptyDescription>识别发票或手动添加商品行。</EmptyDescription>
                )}
              </EmptyHeader>
            </Empty>
          )}
          {items.length > 0 && (
            <div className="gross-preview">
              <h3>含税金额预览</h3>
              <ul>
                {items.map((item, index) => (
                  <li key={item.id}>
                    第 {index + 1} 行{' '}
                    <strong>
                      {grossByRow[item.id] === null ? '未确定' : `¥${grossByRow[item.id]}`}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {cellErrors.length > 0 && (
          <ul className="table-errors" aria-label="商品明细错误">
            {cellErrors.map(([key, message]) => (
              <li key={key}>
                <FieldError id={`cell-error-${key}`}>{message}</FieldError>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card className="review-confirmation interactive-card" data-confirmed={confirmed}>
        <CardContent>
          <Field className="confirm-field">
            <FieldLabel htmlFor="invoice-confirmed">
              <Checkbox
                id="invoice-confirmed"
                checked={confirmed}
                disabled={disabled}
                aria-describedby={
                  confirmationError && !confirmed ? 'confirmation-error' : undefined
                }
                onCheckedChange={(checked) => onConfirm(checked === true)}
              />
              确认结果无误
            </FieldLabel>
            {confirmationError && !confirmed && (
              <FieldError id="confirmation-error">请先确认发票识别结果</FieldError>
            )}
          </Field>
        </CardContent>
      </Card>
    </div>
  )
}
