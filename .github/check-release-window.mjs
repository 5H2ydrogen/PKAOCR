import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

async function checkLaunch(executable, temporary, label) {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))

  const log = join(temporary, `electron-${label}.log`)
  const startedAt = Date.now()
  const launcher = spawn(
    executable,
    [
      `--inspect=127.0.0.1:${port}`,
      `--user-data-dir=${join(temporary, 'profile')}`,
      '--enable-logging=file',
      `--log-file=${log}`
    ],
    { cwd: dirname(executable), stdio: 'inherit' }
  )
  let launchError
  launcher.on('error', (error) => {
    launchError = error
  })

  const endpoint = `http://127.0.0.1:${port}/json/list`
  const deadline = startedAt + 45_000
  let socket
  let serial = 0

  async function evaluate(expression) {
    const id = ++serial
    const settings = { signal: AbortSignal.timeout(6_000) }
    const reply = once(socket, 'message', settings)
    socket.send(JSON.stringify({
      id,
      method: 'Runtime.evaluate',
      params: { expression, returnByValue: true, awaitPromise: true }
    }))
    const [event] = await reply
    const packet = JSON.parse(event.data)
    if (packet.id !== id || packet.error || packet.result.exceptionDetails) {
      throw new Error(packet.error?.message ?? packet.result?.exceptionDetails?.text ?? 'Unexpected inspector reply')
    }
    return packet.result.result.value
  }

  function assertRunning() {
    if (launchError) throw launchError
    if (launcher.exitCode !== null) throw new Error(`The executable exited with code ${launcher.exitCode}.`)
  }

  try {
    let visible = false
    while (Date.now() < deadline) {
      assertRunning()
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(1_000) }).catch(() => null)
      if (response?.ok) {
        const [target] = await response.json()
        if (target?.webSocketDebuggerUrl) {
          socket = new WebSocket(target.webSocketDebuggerUrl)
          await once(socket, 'open', { signal: AbortSignal.timeout(6_000) })
          break
        }
      }
      await delay(200)
    }
    if (!socket) throw new Error('Electron did not start within 45 seconds.')

    while (Date.now() < deadline) {
      assertRunning()
      visible = await evaluate(`(() => {
        if (!process.mainModule) return false
        const { BrowserWindow } = process.mainModule.require('electron')
        const window = BrowserWindow.getAllWindows()[0]
        if (!window?.isVisible() || window.webContents.isLoadingMainFrame()) return false
        return window.webContents.executeJavaScript(
          'Boolean(document.getElementById("workbench-title")) && typeof window.api?.recognize === "function"'
        )
      })()`)
      if (visible) {
        console.log(`${label}: PKAOCR workbench appeared in ${((Date.now() - startedAt) / 1000).toFixed(1)} seconds.`)
        await evaluate(`setTimeout(() => process.mainModule.require('electron').app.quit(), 100); true`)
        socket.close()
        break
      }
      await delay(200)
    }
    if (!visible) throw new Error('Electron started but the PKAOCR workbench did not appear.')
    if (launcher.exitCode === null) await once(launcher, 'exit', { signal: AbortSignal.timeout(30_000) })
    if (launcher.exitCode !== 0) throw new Error(`The executable exited with code ${launcher.exitCode}.`)
  } catch (error) {
    const details = await readFile(log, 'utf8').catch(() => '')
    if (details) console.error(details.split('\n').slice(-35).join('\n'))
    throw error
  } finally {
    socket?.close()
    if (launcher.exitCode === null && launcher.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill.exe', ['/PID', String(launcher.pid), '/T', '/F'])
      } else {
        launcher.kill()
      }
    }
  }
}

const executable = resolve(process.argv[2])
const temporary = await mkdtemp(join(tmpdir(), 'pkaocr-window-'))
try {
  await checkLaunch(executable, temporary, 'First launch')
  await checkLaunch(executable, temporary, 'Second launch')
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
