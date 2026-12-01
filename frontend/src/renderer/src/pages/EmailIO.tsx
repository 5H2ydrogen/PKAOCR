import { useEffect, useState, type ReactElement } from 'react'
import { Send } from 'lucide-react'
import { ActivityStatus } from '@/components/ActivityStatus'
import { AttachmentPicker } from '@/components/AttachmentPicker'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  mailProviders,
  type MailProgress,
  type MailProvider,
  type Reply
} from '../../../shared/backend'
import type { Activity, LocalAttachment } from '@/lib/models'
import { validEmail } from '@/lib/validation'

export function EmailIO({ hidden }: { hidden: boolean }): ReactElement {
  const [sender, setSender] = useState('')
  const [recipient, setRecipient] = useState('')
  const [authorization, setAuthorization] = useState('')
  const [provider, setProvider] = useState<MailProvider>('自动识别')
  const [checking, setChecking] = useState(false)
  const [uncertainId, setUncertainId] = useState<string | null>(null)
  const [retryOpen, setRetryOpen] = useState(false)
  const [files, setFiles] = useState<LocalAttachment[]>([])
  const [activity, setActivity] = useState<Activity | null>(null)
  const [history, setHistory] = useState<Reply<string[]> | null>(null)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [historyWarning, setHistoryWarning] = useState('')
  const busy = activity?.kind === 'loading'
  const uncertain = files.find(({ id }) => id === uncertainId)
  if (hidden && authorization) setAuthorization('')
  const senderValid = validEmail(sender)
  const recipientValid = validEmail(recipient)
  const senderError = sender.trim() !== '' && !senderValid
  const recipientError = recipient.trim() !== '' && !recipientValid
  const missing = [
    !senderValid && '发件邮箱',
    !authorization.trim() && '授权码',
    !recipientValid && '收件邮箱',
    !files.length && 'ZIP 附件'
  ].filter(Boolean)
  const canSend = missing.length === 0
  const readiness = canSend ? '信息和附件已就绪。' : `待补全：${missing.join('、')}`

  useEffect(() => {
    if (hidden) return
    let active = true
    async function load(): Promise<void> {
      try {
        const reply = await window.api.mailHistory()
        if (active) setHistory(reply)
      } catch {
        if (active) setHistory({ ok: false, error: { message: '无法读取发送历史。' } })
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [hidden, historyRevision])

  function update<T>(setter: (value: T) => void, value: T): void {
    setter(value)
    setActivity(null)
  }

  async function submit(retryApproved = false): Promise<void> {
    if (!canSend || busy || checking) return
    if (uncertain && !retryApproved) {
      setRetryOpen(true)
      return
    }
    const batch = files
    let progress: MailProgress | undefined
    const unsubscribe = window.api.onMailProgress((update) => {
      progress = update
      setFiles(batch.slice(update.sent))
      setActivity({ kind: 'loading', text: `已确认发送 ${update.sent} / ${update.total} 封…` })
    })
    setRetryOpen(false)
    setAuthorization('')
    setActivity({ kind: 'loading', text: '正在连接邮箱服务器…' })
    try {
      const reply = await window.api.sendMail({
        sender,
        recipient,
        authorization,
        provider,
        attachments: batch.map(({ path }) => path)
      })
      setHistoryWarning(reply.historyError ?? '')
      if (!reply.ok) {
        if (reply.error.interrupted && progress?.phase === 'sending') {
          setUncertainId(batch[progress.sent]?.id ?? null)
        }
        setActivity({
          kind: 'error',
          text: `已确认发送 ${progress?.sent ?? 0} / ${batch.length} 封。 ${reply.error.message}`
        })
        return
      }
      const result = reply.result
      setFiles(batch.slice(result.sent))
      if (result.uncertain) setUncertainId(batch[result.sent]?.id ?? null)
      else if (uncertain && !batch.slice(result.sent).includes(uncertain)) setUncertainId(null)
      setActivity(
        result.error
          ? {
              kind: 'error',
              text: `已确认发送 ${result.sent} / ${result.total} 封。 ${result.error}`
            }
          : { kind: 'success', text: `发送完成，邮箱服务器已确认接收 ${result.sent} 封邮件。` }
      )
    } catch {
      if (progress?.phase === 'sending') setUncertainId(batch[progress.sent]?.id ?? null)
      setActivity({
        kind: 'error',
        text: `邮箱任务连接中断，已确认发送 ${progress?.sent ?? 0} / ${batch.length} 封。`
      })
    } finally {
      unsubscribe()
      setHistoryRevision((revision) => revision + 1)
    }
  }

  return (
    <section className="page-shell email-page" hidden={hidden} aria-labelledby="email-title">
      <form
        className="email-flow"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        noValidate
      >
        <div className="page-scroll">
          <div className="content-width email-content">
            <div className="page-heading">
              <h1 id="email-title">发送附件</h1>
              <p>设置发件与收件邮箱，然后添加 ZIP 文件。</p>
            </div>
            <div className="email-grid">
              <Card className="mail-settings" aria-labelledby="email-settings">
                <CardHeader>
                  <CardTitle>
                    <h2 id="email-settings">邮箱设置</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="mail-fields">
                  <div className="mail-sender">
                    <Field data-invalid={senderError}>
                      <FieldLabel htmlFor="sender">
                        发件邮箱<span className="required">*</span>
                      </FieldLabel>
                      <Input
                        id="sender"
                        type="email"
                        placeholder="name@example.com"
                        required
                        value={sender}
                        disabled={busy}
                        aria-invalid={senderError}
                        aria-describedby={senderError ? 'sender-error' : undefined}
                        onChange={(event) => update(setSender, event.target.value)}
                      />
                      {senderError && (
                        <FieldError id="sender-error">请输入有效的发件邮箱</FieldError>
                      )}
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="provider">邮箱服务</FieldLabel>
                      <Select
                        value={provider}
                        onValueChange={(value) => update(setProvider, value as MailProvider)}
                        disabled={busy}
                      >
                        <SelectTrigger id="provider" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {mailProviders.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="authorization">
                      授权码 / 应用专用密码<span className="required">*</span>
                    </FieldLabel>
                    <Input
                      id="authorization"
                      type="password"
                      autoComplete="off"
                      placeholder="填写邮箱授权码"
                      required
                      value={authorization}
                      disabled={busy}
                      onChange={(event) => update(setAuthorization, event.target.value)}
                    />
                  </Field>
                  <Field className="mail-recipient" data-invalid={recipientError}>
                    <FieldLabel htmlFor="recipient">
                      收件邮箱<span className="required">*</span>
                    </FieldLabel>
                    <Input
                      id="recipient"
                      type="email"
                      placeholder="name@example.com"
                      required
                      value={recipient}
                      disabled={busy}
                      aria-invalid={recipientError}
                      aria-describedby={recipientError ? 'recipient-error' : undefined}
                      onChange={(event) => update(setRecipient, event.target.value)}
                    />
                    {recipientError && (
                      <FieldError id="recipient-error">请输入有效的收件邮箱</FieldError>
                    )}
                  </Field>
                </CardContent>
              </Card>
              <AttachmentPicker
                id="zip"
                label="ZIP 附件"
                formats={['zip']}
                files={files}
                multiple
                disabled={busy}
                onCheckingChange={setChecking}
                onChange={(next) => {
                  if (!next.some(({ id }) => id === uncertainId)) setUncertainId(null)
                  update(setFiles, next)
                }}
                emptyText="尚未添加 ZIP"
              />
            </div>
            {uncertain && (
              <Alert variant="destructive" className="mt-4">
                <AlertDescription>
                  无法确认「{uncertain.file.name}
                  」是否已发送。请先核对发件记录，或从待发列表移除这份附件。
                </AlertDescription>
              </Alert>
            )}
            <Card className="mt-4 gap-3 py-4" aria-labelledby="mail-history">
              <CardHeader>
                <CardTitle>
                  <h2 id="mail-history">发送历史</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {!history ? (
                  <p className="text-muted-foreground">正在读取发送历史…</p>
                ) : !history.ok ? (
                  <p role="alert" className="text-destructive">
                    {history.error.message}
                  </p>
                ) : history.result.length === 0 ? (
                  <p className="text-muted-foreground">尚无发送记录</p>
                ) : (
                  <ul
                    className="max-h-60 divide-y overflow-y-auto"
                    aria-label="已发送 ZIP 文件名"
                    tabIndex={0}
                  >
                    {history.result.map((name, index) => (
                      <li key={`${index}-${name}`} className="py-2 break-all">
                        {name}
                      </li>
                    ))}
                  </ul>
                )}
                {historyWarning && (
                  <p role="alert" className="mt-2 text-destructive">
                    {historyWarning}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
        <footer className="action-bar" aria-label="邮件操作">
          <div className="content-width action-inner">
            <ActivityStatus activity={activity ?? { kind: 'idle', text: readiness }} />
            <Button type="submit" disabled={!canSend || busy || checking}>
              <Send aria-hidden="true" /> {busy ? '发送中…' : '发送邮件'}
            </Button>
          </div>
        </footer>
      </form>
      <Dialog open={retryOpen && !hidden} onOpenChange={setRetryOpen}>
        <DialogContent>
          <DialogTitle>确认重试待发邮件</DialogTitle>
          <DialogDescription>
            上一轮发送包含结果不确定的邮件。重试可能让收件人收到重复邮件。
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={() => setRetryOpen(false)}>
              取消
            </Button>
            <Button type="button" onClick={() => void submit(true)}>
              确认重试
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
