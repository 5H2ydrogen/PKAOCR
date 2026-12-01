import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function readMailHistory(file: string): Promise<string[]> {
  let contents: string
  try {
    contents = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  const entries: unknown = JSON.parse(contents)
  if (!Array.isArray(entries) || entries.some((name) => typeof name !== 'string')) {
    throw new Error('发送历史格式无效')
  }
  return entries
}

export async function recordMailAttachment(file: string, name: string): Promise<void> {
  const entries = await readMailHistory(file)
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, JSON.stringify([name, ...entries]) + '\n', {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
      flush: true
    })
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
}
