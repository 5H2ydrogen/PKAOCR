import { useRef, useState, type ReactElement } from 'react'
import { ArrowRight, Check, FolderOpen, ReceiptText, ScanLine, Trash2 } from 'lucide-react'
import { ActivityStatus } from '@/components/ActivityStatus'
import { AttachmentPicker } from '@/components/AttachmentPicker'
import { InvoiceEditor } from '@/components/InvoiceEditor'
import { ReimbursementFields } from '@/components/ReimbursementFields'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  attachmentGroups,
  emptyInvoice,
  invoiceFields,
  itemColumns,
  type InvoiceDraft,
  type Activity,
  type AttachmentKey,
  type LocalAttachment,
  type ReimbursementForm
} from '@/lib/models'
import { inspectInvoice, validateForm } from '@/lib/validation'
import type { BackendError, InvoiceItem, InvoiceRecord } from '../../../shared/backend'
import { invoiceCheckUrl } from '../../../shared/invoice-check'

const initialForm: ReimbursementForm = {
  name: '',
  payment: '',
  customPayment: '',
  category: '',
  purchaseLink: '',
  attachments: { invoice_pdf: [], verification_png: [], payments: [], photos: [] }
}

const steps = [
  { id: 'info', label: '报销信息' },
  { id: 'files', label: '附件材料' },
  { id: 'review', label: '核对与生成' }
] as const
const attachmentOrder = ['invoice_pdf', 'payments', 'verification_png', 'photos'] as const

type Step = (typeof steps)[number]['id']

export function Workbench({ hidden }: { hidden: boolean }): ReactElement {
  const [step, setStep] = useState<Step>('info')
  const [form, setForm] = useState(initialForm)
  const [draft, setDraft] = useState(emptyInvoice)
  const [backendErrors, setBackendErrors] = useState<Record<string, string>>({})
  const [output, setOutput] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [checkInfo, setCheckInfo] = useState(false)
  const [checkInvoice, setCheckInvoice] = useState(false)
  const [attemptedGenerate, setAttemptedGenerate] = useState(false)
  const [activity, setActivity] = useState<Activity | null>(null)
  const [busy, setBusy] = useState<'ocr' | 'generate' | null>(null)
  const [checkingAttachments, setCheckingAttachments] = useState(0)
  const [attachmentRevision, setAttachmentRevision] = useState(0)
  const scroll = useRef<HTMLDivElement>(null)
  const stepButtons = useRef<Partial<Record<Step, HTMLButtonElement>>>({})
  const formErrors = validateForm(form)
  const errors = { ...backendErrors, ...formErrors }
  const inspection = inspectInvoice(draft)
  const invoiceSelected = form.attachments.invoice_pdf.length > 0
  const completed = {
    info: !(
      formErrors.name ||
      formErrors.payment ||
      formErrors.customPayment ||
      formErrors.category
    ),
    files: !(formErrors.invoice_pdf || formErrors.payments),
    review: confirmed && !Object.keys(inspection.errors).length
  }
  const actionDisabled = busy !== null || checkingAttachments > 0
  const hasAttachments = attachmentOrder.some((key) => form.attachments[key].length > 0)
  const defaultStatus = {
    info: completed.info ? '报销信息已填写。' : '请填写姓名、付款方式和类别。',
    files: completed.files ? (
      '材料已就绪，可以开始识别。'
    ) : (
      <a
        href={invoiceCheckUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        发票查询
      </a>
    ),
    review: !completed.review
      ? '请核对内容并确认结果。'
      : completed.info && completed.files
        ? '结果已确认，可以生成报销文件。'
        : '结果已确认，仍有必填项待补全。'
  }

  function go(next: Step, focus = false): void {
    setStep(next)
    scroll.current?.scrollTo(0, 0)
    if (focus) stepButtons.current[next]?.focus()
  }

  function invalidate(): void {
    setConfirmed(false)
    setActivity(null)
    setBackendErrors({})
    setOutput(null)
  }

  function editForm<K extends Exclude<keyof ReimbursementForm, 'attachments'>>(
    key: K,
    value: ReimbursementForm[K]
  ): void {
    setForm((current) => ({ ...current, [key]: value }))
    invalidate()
  }

  function changeAttachments(key: AttachmentKey, files: LocalAttachment[]): void {
    setForm((current) => ({ ...current, attachments: { ...current.attachments, [key]: files } }))
    invalidate()
    if (key === 'invoice_pdf') {
      setDraft(emptyInvoice())
      setCheckInvoice(false)
    }
  }

  function clearAttachments(): void {
    setForm((current) => ({ ...current, attachments: initialForm.attachments }))
    setDraft(emptyInvoice())
    setCheckInvoice(false)
    setAttemptedGenerate(false)
    setAttachmentRevision((revision) => revision + 1)
    invalidate()
  }

  function next(): void {
    setCheckInfo(true)
    if (completed.info) {
      setActivity(null)
      go('files', true)
    } else {
      setActivity({ kind: 'error', text: '请完成标记的报销信息。' })
    }
  }

  async function recognize(): Promise<void> {
    if (!invoiceSelected) {
      setCheckInvoice(true)
      go('files', true)
      setActivity({ kind: 'error', text: '请先添加发票，再开始识别。' })
      return
    }
    go('review', true)
    setBusy('ocr')
    setConfirmed(false)
    setOutput(null)
    setActivity({ kind: 'loading', text: '正在本地识别发票…' })
    try {
      const reply = await window.api.recognize(form.attachments.invoice_pdf[0].path)
      if (!reply.ok) {
        setActivity({ kind: 'error', text: reply.error.message })
        return
      }
      const invoice = reply.result
      setDraft({
        fields: Object.fromEntries(
          invoiceFields.map(([key]) => [key, invoice[key] ?? ''])
        ) as InvoiceDraft['fields'],
        items: invoice.items.map((row) => ({
          ...(Object.fromEntries(
            itemColumns.map(([key]) => [key, row[key] ?? ''])
          ) as InvoiceDraft['items'][number]),
          id: crypto.randomUUID()
        })),
        source: invoice.source,
        sourceDigest: invoice.source_digest,
        candidates: invoice.candidates,
        notices: invoice.notices
      })
      setActivity({ kind: 'success', text: '识别完成，请核对并确认结果。' })
    } catch (reason) {
      setActivity({ kind: 'error', text: (reason as Error).message })
    } finally {
      setBusy(null)
    }
  }

  async function generate(): Promise<void> {
    setAttemptedGenerate(true)
    setOutput(null)
    setBackendErrors({})
    if (!completed.info || !completed.files || Object.keys(inspection.errors).length) {
      go(!completed.info ? 'info' : !completed.files ? 'files' : 'review', true)
      setActivity({ kind: 'error', text: '请补全必填信息，并修正标记的字段。' })
      return
    }
    if (!confirmed) {
      setActivity({ kind: 'error', text: '请先确认发票识别结果。' })
      return
    }
    setBusy('generate')
    setActivity({ kind: 'loading', text: '正在检查材料、填写模板并保存…' })
    try {
      const { attachments } = form
      const invoice: InvoiceRecord = {
        ...draft.fields,
        items: draft.items.map(
          (row) => Object.fromEntries(itemColumns.map(([key]) => [key, row[key]])) as InvoiceItem
        ),
        source: draft.source,
        source_digest: draft.sourceDigest,
        candidates: draft.candidates,
        notices: draft.notices
      }
      const reply = await window.api.generate({
        submission: {
          name: form.name,
          payment: form.payment === '其他' ? form.customPayment : form.payment,
          category: form.category,
          purchase_link: form.purchaseLink,
          invoice_pdf: attachments.invoice_pdf[0].path,
          verification_png: attachments.verification_png[0]?.path ?? null,
          payments: attachments.payments.map(({ path }) => path),
          photos: attachments.photos.map(({ path }) => path)
        },
        invoice,
        warnings_confirmed: confirmed
      })
      if (!reply.ok) {
        showGenerationError(reply.error)
        return
      }
      setOutput(reply.result.output_directory)
      setActivity({
        kind: 'success',
        text: `生成成功，文件已保存到 ${reply.result.output_directory}`
      })
    } catch (reason) {
      setActivity({ kind: 'error', text: (reason as Error).message })
    } finally {
      setBusy(null)
    }
  }

  function showGenerationError(error: BackendError): void {
    const fields = error.fields ?? {}
    setBackendErrors(fields)
    if (fields.name || fields.payment || fields.category) go('info', true)
    else if (attachmentOrder.some((key) => fields[key])) go('files', true)
    setActivity({ kind: 'error', text: error.message })
  }

  async function openOutput(): Promise<void> {
    if (!(await window.api.openOutput().catch(() => false))) {
      setActivity({ kind: 'error', text: '输出目录无法打开，请检查是否已被移动。' })
    }
  }

  return (
    <section className="page-shell" hidden={hidden} aria-labelledby="workbench-title">
      <Tabs value={step} onValueChange={(value) => go(value as Step)} className="workflow">
        <div className="workflow-header content-width">
          <div className="page-heading">
            <h1 id="workbench-title">报销工作台</h1>
            <p>从整理附件到核对发票，逐步准备报销材料。</p>
          </div>
          <TabsList variant="line" className="workflow-tabs" aria-label="报销步骤">
            {steps.map(({ id, label }, index) => (
              <TabsTrigger
                key={id}
                value={id}
                ref={(element) => {
                  if (element) stepButtons.current[id] = element
                }}
                className="workflow-tab"
              >
                <span className="step-marker" data-complete={completed[id]} aria-hidden="true">
                  {completed[id] ? <Check /> : index + 1}
                </span>
                {label}
                {completed[id] && <span className="sr-only">（已完成）</span>}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <div className="page-scroll" ref={scroll}>
          <div className="content-width stage-width">
            <TabsContent forceMount value="info" className="workflow-panel">
              <ReimbursementFields
                form={form}
                errors={checkInfo || attemptedGenerate ? errors : {}}
                disabled={busy !== null}
                onChange={editForm}
              />
            </TabsContent>
            <TabsContent forceMount value="files" className="workflow-panel">
              <div className="section-lead stage-lead">
                <h2>报销附件</h2>
                <p>选中文件可查看或删除，多张图片可拖动排序。</p>
              </div>
              <div className="attachment-grid">
                {attachmentOrder.map((key) => (
                  <AttachmentPicker
                    key={`${key}-${attachmentRevision}`}
                    id={key}
                    {...attachmentGroups[key]}
                    sortable={attachmentGroups[key].multiple}
                    files={form.attachments[key]}
                    error={
                      attemptedGenerate || (checkInvoice && key === 'invoice_pdf')
                        ? errors[key]
                        : undefined
                    }
                    disabled={busy !== null}
                    onChange={(files) => changeAttachments(key, files)}
                    onCheckingChange={(checking) =>
                      setCheckingAttachments((count) => count + (checking ? 1 : -1))
                    }
                  />
                ))}
              </div>
            </TabsContent>
            <TabsContent forceMount value="review" className="workflow-panel">
              <InvoiceEditor
                draft={draft}
                inspection={inspection}
                onChange={(value) => {
                  setDraft(value)
                  invalidate()
                }}
                confirmed={confirmed}
                onConfirm={(value) => {
                  setConfirmed(value)
                  setActivity(null)
                }}
                disabled={busy !== null}
                recognitionLoading={busy === 'ocr'}
                confirmationError={attemptedGenerate}
                invoiceSelected={invoiceSelected}
              />
            </TabsContent>
          </div>
        </div>

        <footer className="action-bar" aria-label="报销操作">
          <div className="content-width action-inner">
            <ActivityStatus activity={activity ?? { kind: 'idle', text: defaultStatus[step] }} />
            <div className="action-buttons">
              {step === 'info' ? (
                <Button disabled={actionDisabled} onClick={next}>
                  下一步：添加附件 <ArrowRight aria-hidden="true" />
                </Button>
              ) : (
                <>
                  {step === 'files' && (
                    <Button
                      disabled={actionDisabled}
                      variant="outline"
                      onClick={() => go('review', true)}
                    >
                      手动核对
                    </Button>
                  )}
                  <Button
                    variant={step === 'review' ? 'outline' : 'default'}
                    disabled={actionDisabled}
                    onClick={() => void recognize()}
                  >
                    <ScanLine aria-hidden="true" />
                    {busy === 'ocr' ? '识别中…' : '开始识别'}
                  </Button>
                  {step === 'files' && (
                    <Button
                      variant="outline"
                      disabled={actionDisabled || !hasAttachments}
                      onClick={clearAttachments}
                    >
                      <Trash2 aria-hidden="true" /> 一键清空
                    </Button>
                  )}
                  {step === 'review' && (
                    <>
                      <Button disabled={actionDisabled} onClick={() => void generate()}>
                        <ReceiptText aria-hidden="true" />
                        {busy === 'generate' ? '生成中…' : '生成报销文件'}
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={!output || busy !== null}
                        onClick={() => void openOutput()}
                      >
                        <FolderOpen aria-hidden="true" /> 打开输出文件夹
                      </Button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </footer>
      </Tabs>
    </section>
  )
}
