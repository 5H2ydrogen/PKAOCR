import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { BackendMethods, MailProgress, Reply } from '../shared/backend'

type Method = keyof BackendMethods
type Packet =
  | { event: 'ready' }
  | { id: number; event: 'progress'; progress: MailProgress }
  | ({ id: number } & Reply<unknown>)

export class PythonBackend {
  private child: ChildProcessWithoutNullStreams | null = null
  private ready: Promise<void> | null = null
  private pending: {
    id: number
    finish: (reply: Reply<unknown>) => void
    progress?: (update: MailProgress) => void
  } | null = null
  private nextId = 0
  busy = false

  constructor(
    private readonly root: string,
    private readonly bundledOutput?: string
  ) {}

  private start(): Promise<void> {
    if (this.ready) return this.ready
    const executable = this.bundledOutput
      ? join(this.root, 'python', 'python.exe')
      : process.env.PKAOCR_PYTHON ||
        join(
          this.root,
          '.venv',
          ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'])
        )
    const child = spawn(executable, ['-u', '-m', 'pyocrpka', '--bridge'], {
      cwd: this.root,
      env: {
        ...process.env,
        ...(this.bundledOutput && {
          PYTHONHOME: join(this.root, 'python'),
          PYTHONPATH: join(this.root, 'src'),
          PYTHONNOUSERSITE: '1',
          PKAOCR_OUTPUT_DIR: process.env.PKAOCR_OUTPUT_DIR || this.bundledOutput
        }),
        PYTHONIOENCODING: 'utf-8'
      },
      stdio: 'pipe',
      windowsHide: true
    })
    this.child = child
    // stdout exclusively carries replies. Never mirror child diagnostics into UI or logs.
    child.stderr.resume()
    this.ready = new Promise((resolve, reject) => {
      let started = false
      const lines = createInterface({ input: child.stdout })
      const timer = setTimeout(() => fail('启动 Python 超时，请检查本地环境'), 15000)
      const fail = (message: string): void => {
        if (this.child !== child) return
        clearTimeout(timer)
        this.child = null
        this.ready = null
        lines.close()
        child.kill()
        if (!started) reject(new Error(message))
        this.pending?.finish({ ok: false, error: { message, interrupted: true } })
        this.pending = null
      }
      child.once('error', () =>
        fail(
          this.bundledOutput
            ? '无法启动内置 Python，请检查 Windows 运行库或重新解压程序'
            : '无法启动 Python，请在项目根目录执行 uv sync --locked'
        )
      )
      child.once('close', () =>
        fail(
          started
            ? 'Python 后端已退出，请重试'
            : 'Python 后端无法启动，请检查 Python 环境和项目依赖'
        )
      )
      child.stdin.on('error', () => fail('无法连接 Python 后端，请重试'))
      lines.on('line', (line) => {
        let packet: Packet
        try {
          packet = JSON.parse(line) as Packet
        } catch {
          fail('Python 返回了无效响应，请重试')
          return
        }
        if (!packet || typeof packet !== 'object') {
          fail('Python 返回了无效响应，请重试')
          return
        }
        if ('event' in packet && packet.event === 'ready') {
          started = true
          clearTimeout(timer)
          resolve()
        } else if (this.pending && this.pending.id === packet.id) {
          if ('event' in packet) {
            this.pending.progress?.(packet.progress)
          } else {
            const pending = this.pending
            this.pending = null
            pending.finish(packet)
          }
        }
      })
    })
    return this.ready
  }

  async request<M extends Method>(
    method: M,
    params: BackendMethods[M]['params'],
    progress?: (update: MailProgress) => void
  ): Promise<Reply<BackendMethods[M]['result']>> {
    if (this.busy) return { ok: false, error: { message: '另一项任务正在运行，请等待完成后重试' } }
    this.busy = true
    try {
      await this.start()
      const child = this.child
      if (!child) return { ok: false, error: { message: 'Python 后端已退出，请重试' } }
      const id = ++this.nextId
      const reply = await new Promise<Reply<unknown>>((finish) => {
        this.pending = { id, finish, progress }
        child.stdin.write(JSON.stringify({ id, method, params }) + '\n')
      })
      return reply as Reply<BackendMethods[M]['result']>
    } catch (reason) {
      return { ok: false, error: { message: (reason as Error).message } }
    } finally {
      this.busy = false
    }
  }

  stop(): void {
    this.child?.stdin.end()
    this.child?.kill()
  }
}
