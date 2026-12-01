import { useEffect, useRef, useState, type DragEvent, type ReactElement } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FileArchive,
  FileText,
  GripVertical,
  ImageIcon,
  Plus,
  Trash2
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { FieldError } from '@/components/ui/field'
import { Item } from '@/components/ui/item'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { LocalAttachment } from '@/lib/models'

interface Props {
  id: string
  label: string
  formats: readonly string[]
  files: LocalAttachment[]
  onChange(files: LocalAttachment[]): void
  onCheckingChange?(checking: boolean): void
  multiple?: boolean
  sortable?: boolean
  required?: boolean
  disabled?: boolean
  error?: string
  emptyText?: string
}

function extension(file: File): string {
  return file.name.split('.').pop()?.toLowerCase() ?? ''
}

async function validateFile(file: File, formats: readonly string[]): Promise<void> {
  const format = extension(file)
  if (!file.name.includes('.') || !formats.includes(format)) {
    throw new Error(`请选择 ${formats.map((ext) => ext.toUpperCase()).join(' / ')} 文件`)
  }
  if (format === 'zip') return

  const prefix = await file
    .slice(0, 8)
    .arrayBuffer()
    .catch(() => {
      throw new Error('无法读取文件，请重新选择')
    })
  const bytes = new Uint8Array(prefix)
  if (format === 'pdf') {
    if (new TextDecoder().decode(bytes).slice(0, 5) === '%PDF-') return
    throw new Error('无法读取 PDF，请检查文件格式')
  }
  const signature = format === 'png' ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255]
  if (!signature.every((byte, index) => byte === bytes[index])) {
    throw new Error('图片内容与文件扩展名不符')
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('无法打开图片，请检查文件是否损坏')
  })
  image.close()
}

export function AttachmentPicker({
  id,
  label,
  formats,
  files,
  onChange,
  onCheckingChange,
  multiple,
  sortable,
  required,
  disabled,
  error,
  emptyText = '尚未添加文件'
}: Props): ReactElement {
  const input = useRef<HTMLInputElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const previewFocus = useRef<HTMLElement | null>(null)
  const dragId = useRef<string | null>(null)
  const previewUrl = useRef<string | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [overId, setOverId] = useState('')
  const [localError, setLocalError] = useState('')
  const [checking, setChecking] = useState(false)
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null)
  const unavailable = disabled || checking
  const selectedIndex = files.findIndex(({ id }) => id === selectedId)
  const selected = files[selectedIndex]
  const archive = formats[0] === 'zip'
  const Heading = archive ? 'h2' : 'h3'
  const GroupIcon = archive ? FileArchive : formats.includes('pdf') ? FileText : ImageIcon
  const displayedError = localError || error

  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    },
    []
  )

  async function add(picked: File[]): Promise<void> {
    if (!picked.length) return
    setChecking(true)
    onCheckingChange?.(true)
    setLocalError('')
    try {
      const additions: LocalAttachment[] = []
      for (const file of picked) {
        await validateFile(file, formats)
        const path = archive ? await window.api.zipPath(file) : window.api.attachmentPath(file)
        if (!path) {
          throw new Error('无法取得本地文件，请重新选择')
        }
        if ([...files, ...additions].some((entry) => entry.path === path)) continue
        additions.push({ id: crypto.randomUUID(), file, path })
      }
      if (!additions.length) return
      setSelectedId(additions[0].id)
      onChange(multiple ? [...files, ...additions] : additions.slice(0, 1))
    } catch (reason) {
      setLocalError(reason instanceof Error ? reason.message : '无法读取所选文件')
    } finally {
      setChecking(false)
      onCheckingChange?.(false)
    }
  }

  function closePreview(): void {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    setPreview(null)
  }

  async function openFile(file: File): Promise<void> {
    setLocalError('')
    if (extension(file) === 'pdf') {
      const opened = await window.api.openInvoicePdf(file).catch(() => false)
      if (!opened) setLocalError('无法用系统默认应用打开 PDF')
      return
    }
    previewFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const url = URL.createObjectURL(file)
    previewUrl.current = url
    setPreview({ url, name: file.name })
  }

  function drop(event: DragEvent<HTMLButtonElement>, targetId: string): void {
    event.preventDefault()
    const sourceId = dragId.current
    clearDrag()
    if (unavailable || !sourceId || sourceId === targetId) return
    move(
      files.findIndex(({ id }) => id === sourceId),
      files.findIndex(({ id }) => id === targetId)
    )
  }

  function move(from: number, to: number): void {
    const reordered = [...files]
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)
    setSelectedId(moved.id)
    onChange(reordered)
  }

  function clearDrag(): void {
    dragId.current = null
    setOverId('')
  }

  return (
    <section aria-labelledby={`${id}-title`}>
      <Card
        className={cn('attachment-card interactive-card', archive && 'archive-card')}
        data-invalid={Boolean(displayedError)}
      >
        <CardHeader>
          <CardTitle>
            <Heading id={`${id}-title`} className="attachment-title">
              <GroupIcon aria-hidden="true" />
              {label}
            </Heading>
          </CardTitle>
          <CardDescription>
            {archive ? '可添加多个 .zip 文件' : formats.join(' / ').toUpperCase()}
            {required === false && ' · 选填'}
          </CardDescription>
          <CardAction>
            <Badge variant={files.length ? 'secondary' : 'outline'} role="status">
              {checking ? '检查中…' : `已选 ${files.length} 个`}
            </Badge>
          </CardAction>
        </CardHeader>

        <CardContent className="attachment-content">
          <input
            id={`${id}-files`}
            aria-label={`选择${label}文件`}
            ref={input}
            type="file"
            accept={formats.map((format) => `.${format}`).join(',')}
            multiple={multiple}
            hidden
            onChange={(event) => {
              const picked = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              void add(picked)
            }}
          />
          {files.length ? (
            <ul className="attachment-list" aria-label={`${label}列表`}>
              {files.map(({ id: fileId, file }, index) => {
                const FileIcon =
                  extension(file) === 'pdf' ? FileText : archive ? FileArchive : ImageIcon
                return (
                  <li key={fileId}>
                    <Item
                      asChild
                      variant="outline"
                      size="sm"
                      className={cn('file-row', overId === fileId && 'file-row-over')}
                    >
                      <button
                        type="button"
                        aria-pressed={selectedId === fileId}
                        draggable={Boolean(sortable && !unavailable && files.length > 1)}
                        title={file.name}
                        disabled={unavailable}
                        onClick={() => setSelectedId(fileId)}
                        onDoubleClick={() => {
                          if (!archive) void openFile(file)
                        }}
                        onDragStart={(event) => {
                          dragId.current = fileId
                          setSelectedId(fileId)
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData('text/plain', file.name)
                        }}
                        onDragOver={(event) => {
                          if (!dragId.current || dragId.current === fileId || unavailable) return
                          event.preventDefault()
                          event.dataTransfer.dropEffect = 'move'
                          setOverId(fileId)
                        }}
                        onDrop={(event) => drop(event, fileId)}
                        onDragEnd={clearDrag}
                      >
                        {sortable && <GripVertical className="drag-icon" aria-hidden="true" />}
                        {sortable && <span className="file-index">{index + 1}</span>}
                        <FileIcon aria-hidden="true" />
                        <span className="truncate">{file.name}</span>
                      </button>
                    </Item>
                  </li>
                )
              })}
            </ul>
          ) : (
            <Empty className="attachment-empty">
              <EmptyHeader>
                {archive && (
                  <EmptyMedia variant="icon">
                    <FileArchive aria-hidden="true" />
                  </EmptyMedia>
                )}
                <EmptyTitle>{emptyText}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          )}
          {displayedError && (
            <FieldError id={`${id}-error`} className="mt-2">
              {displayedError}
            </FieldError>
          )}
        </CardContent>
        <CardFooter className="attachment-actions">
          <Button
            ref={addButton}
            size="sm"
            variant="outline"
            type="button"
            disabled={unavailable || (!multiple && files.length > 0)}
            aria-label={`添加${label}`}
            aria-describedby={displayedError ? `${id}-error` : undefined}
            onClick={() => input.current?.click()}
          >
            <Plus aria-hidden="true" /> 添加
          </Button>
          {!archive && (
            <Button
              size="sm"
              variant="ghost"
              type="button"
              disabled={unavailable || !selected}
              aria-label={`查看选中的${label}`}
              onClick={() => void openFile(selected.file)}
            >
              <ExternalLink aria-hidden="true" /> 查看
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            type="button"
            disabled={unavailable || !selected}
            aria-label={`删除选中的${label}`}
            onClick={() => {
              onChange(files.filter(({ id }) => id !== selectedId))
              setSelectedId('')
              setLocalError('')
              requestAnimationFrame(() => addButton.current?.focus())
            }}
          >
            <Trash2 aria-hidden="true" /> 删除
          </Button>
          {sortable && files.length > 1 && (
            <div className="sort-actions">
              <Button
                variant="ghost"
                type="button"
                size="icon-sm"
                aria-label={`上移选中的${label}`}
                title="上移选中的文件"
                disabled={unavailable || selectedIndex < 1}
                onClick={() => move(selectedIndex, selectedIndex - 1)}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                type="button"
                size="icon-sm"
                aria-label={`下移选中的${label}`}
                title="下移选中的文件"
                disabled={unavailable || !selected || selectedIndex === files.length - 1}
                onClick={() => move(selectedIndex, selectedIndex + 1)}
              >
                <ArrowDown aria-hidden="true" />
              </Button>
            </div>
          )}
        </CardFooter>
      </Card>
      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) closePreview()
        }}
      >
        {preview && (
          <DialogContent
            aria-describedby={undefined}
            className="image-dialog"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              previewFocus.current?.focus()
            }}
          >
            <DialogTitle className="pr-7 break-all">{preview.name}</DialogTitle>
            <img
              src={preview.url}
              alt={preview.name}
              onError={() => {
                closePreview()
                setLocalError('无法预览图片，请重新选择文件')
              }}
            />
          </DialogContent>
        )}
      </Dialog>
    </section>
  )
}
