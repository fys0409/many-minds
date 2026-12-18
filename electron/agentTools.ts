import {
  app, ipcMain, shell, clipboard, desktopCapturer, Notification
} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { exec } from 'node:child_process'

interface ToolPayload {
  tool: string
  args?: Record<string, any>
}

function workspaceRoot(): string {
  const dir = path.join(app.getPath('userData'), 'agent-workspace')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function resolveInWorkspace(input: string): string {
  const root = workspaceRoot()
  const abs = path.resolve(root, input || '.')
  const rel = path.relative(root, abs)
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('路径必须在 agent-workspace 目录内')
  }
  return abs
}

function assertPublicUrl(raw: string): string {
  const url = new URL(raw)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('只允许 http/https')
  const host = url.hostname.toLowerCase()
  if (
    host === 'localhost' || host === '127.0.0.1' || host === '::1'
    || host.startsWith('10.') || host.startsWith('192.168.')
    || host.startsWith('169.254.')
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) throw new Error('不允许访问本机/内网地址')
  return url.toString()
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeout = 20000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: 'follow' })
  } finally {
    clearTimeout(timer)
  }
}

async function fetchText(url: string): Promise<string> {
  const res = await fetchWithTimeout(assertPublicUrl(url), {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
    }
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return await res.text()
}

async function webSearch(query: string): Promise<any[]> {
  const url = 'https://www.bing.com/search?q=' + encodeURIComponent(query) + '&setlang=zh-CN'
  const html = await fetchText(url)
  const results: any[] = []
  const blocks = html.split('class="b_algo"').slice(1, 8)
  for (const block of blocks) {
    const link = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!link) continue
    const snippetMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
    results.push({
      title: stripHtml(link[2]),
      url: link[1],
      snippet: snippetMatch ? stripHtml(snippetMatch[1]).slice(0, 300) : ''
    })
  }
  if (!results.length) return [{ note: stripHtml(html).slice(0, 1500) }]
  return results
}

function runShell(command: string, cwd: string): Promise<{ code: number, stdout: string, stderr: string }> {
  return new Promise((resolve) => {
    exec(command, {
      cwd,
      timeout: 30000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true
    }, (error, stdout, stderr) => {
      resolve({
        code: error && typeof (error as any).code === 'number' ? (error as any).code : 0,
        stdout: String(stdout || '').slice(0, 20000),
        stderr: String(stderr || '').slice(0, 20000)
      })
    })
  })
}

export function registerAgentTools(): void {
  ipcMain.handle('agent:tool', async (_event, payload: ToolPayload) => {
    try {
      const args = payload.args || {}
      switch (payload.tool) {
        case 'web_search': {
          const query = String(args.query || '').trim()
          if (!query) throw new Error('query is required')
          return { ok: true, results: await webSearch(query) }
        }
        case 'web_fetch': {
          const text = stripHtml(await fetchText(String(args.url || '')))
          return { ok: true, url: String(args.url || ''), text: text.slice(0, 20000) }
        }
        case 'http_request': {
          const url = assertPublicUrl(String(args.url || ''))
          const method = String(args.method || 'GET').toUpperCase()
          if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new Error('method not allowed')
          const headers: Record<string, string> = {}
          if (args.headers && typeof args.headers === 'object') {
            Object.keys(args.headers).forEach((k) => { headers[k] = String(args.headers[k]) })
          }
          const init: RequestInit = { method, headers }
          if (args.body !== undefined) {
            init.body = typeof args.body === 'string' ? args.body : JSON.stringify(args.body)
            if (!headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'application/json'
          }
          const res = await fetchWithTimeout(url, init)
          return { ok: true, status: res.status, body: (await res.text()).slice(0, 20000) }
        }
        case 'download_file': {
          const url = assertPublicUrl(String(args.url || ''))
          const abs = resolveInWorkspace(String(args.path || 'download.bin'))
          const res = await fetchWithTimeout(url, {}, 30000)
          if (!res.ok) throw new Error('HTTP ' + res.status)
          const buf = Buffer.from(await res.arrayBuffer())
          if (buf.length > 20 * 1024 * 1024) throw new Error('文件超过 20MB')
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          fs.writeFileSync(abs, buf)
          return { ok: true, path: path.relative(workspaceRoot(), abs), bytes: buf.length }
        }
        case 'read_file': {
          const abs = resolveInWorkspace(String(args.path || ''))
          return { ok: true, path: path.relative(workspaceRoot(), abs), text: fs.readFileSync(abs, 'utf8').slice(0, 200000) }
        }
        case 'write_file': {
          const abs = resolveInWorkspace(String(args.path || ''))
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          fs.writeFileSync(abs, String(args.content || ''), 'utf8')
          return { ok: true, path: path.relative(workspaceRoot(), abs) }
        }
        case 'append_file': {
          const abs = resolveInWorkspace(String(args.path || ''))
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          fs.appendFileSync(abs, String(args.content || ''), 'utf8')
          return { ok: true, path: path.relative(workspaceRoot(), abs) }
        }
        case 'list_dir': {
          const abs = resolveInWorkspace(String(args.path || '.'))
          const entries = fs.readdirSync(abs, { withFileTypes: true }).map((e) => ({
            name: e.name, type: e.isDirectory() ? 'dir' : 'file'
          }))
          return { ok: true, path: path.relative(workspaceRoot(), abs) || '.', entries }
        }
        case 'search_files': {
          const query = String(args.query || '').trim().toLowerCase()
          if (!query) throw new Error('query is required')
          const root = workspaceRoot()
          const hits: string[] = []
          const walk = (dir: string): void => {
            if (hits.length >= 50) return
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
              if (hits.length >= 50) return
              const full = path.join(dir, entry.name)
              if (entry.isDirectory()) walk(full)
              else if (entry.name.toLowerCase().includes(query)) hits.push(path.relative(root, full))
            }
          }
          walk(root)
          return { ok: true, results: hits }
        }
        case 'mkdir': {
          const abs = resolveInWorkspace(String(args.path || ''))
          fs.mkdirSync(abs, { recursive: true })
          return { ok: true, path: path.relative(workspaceRoot(), abs) }
        }
        case 'delete_path': {
          const abs = resolveInWorkspace(String(args.path || ''))
          fs.rmSync(abs, { recursive: true, force: true })
          return { ok: true, path: path.relative(workspaceRoot(), abs) }
        }
        case 'move_path': {
          const from = resolveInWorkspace(String(args.from || ''))
          const to = resolveInWorkspace(String(args.to || ''))
          fs.mkdirSync(path.dirname(to), { recursive: true })
          fs.renameSync(from, to)
          return { ok: true, from: path.relative(workspaceRoot(), from), to: path.relative(workspaceRoot(), to) }
        }
        case 'copy_path': {
          const from = resolveInWorkspace(String(args.from || ''))
          const to = resolveInWorkspace(String(args.to || ''))
          fs.mkdirSync(path.dirname(to), { recursive: true })
          fs.cpSync(from, to, { recursive: true })
          return { ok: true, from: path.relative(workspaceRoot(), from), to: path.relative(workspaceRoot(), to) }
        }
        case 'file_info': {
          const abs = resolveInWorkspace(String(args.path || ''))
          const st = fs.statSync(abs)
          return {
            ok: true,
            path: path.relative(workspaceRoot(), abs),
            size: st.size,
            isDir: st.isDirectory(),
            mtime: st.mtime.toISOString()
          }
        }
        case 'read_clipboard': return { ok: true, text: clipboard.readText().slice(0, 20000) }
        case 'write_clipboard': {
          const text = String(args.text || '')
          clipboard.writeText(text)
          return { ok: true, length: text.length }
        }
        case 'open_url': {
          const url = assertPublicUrl(String(args.url || ''))
          await shell.openExternal(url)
          return { ok: true, url }
        }
        case 'open_path': {
          const abs = resolveInWorkspace(String(args.path || '.'))
          await shell.openPath(abs)
          return { ok: true, path: path.relative(workspaceRoot(), abs) }
        }
        case 'run_command': {
          const command = String(args.command || '').trim()
          if (!command) throw new Error('command is required')
          const cwd = args.cwd ? resolveInWorkspace(String(args.cwd)) : workspaceRoot()
          const result = await runShell(command, cwd)
          return { ok: true, ...result }
        }
        case 'system_info': {
          return {
            ok: true,
            platform: os.platform(),
            release: os.release(),
            arch: os.arch(),
            cpus: os.cpus().length,
            totalMemMB: Math.round(os.totalmem() / 1048576),
            freeMemMB: Math.round(os.freemem() / 1048576),
            uptimeSec: Math.round(os.uptime()),
            userData: app.getPath('userData')
          }
        }
        case 'list_processes': {
          const result = await runShell('tasklist /FO CSV /NH', workspaceRoot())
          const lines = result.stdout.split(/\r?\n/).filter(Boolean).slice(0, 80)
          return { ok: true, processes: lines }
        }
        case 'notify': {
          const title = String(args.title || 'Many Minds')
          const body = String(args.body || '')
          new Notification({ title, body }).show()
          return { ok: true }
        }
        case 'screenshot': {
          const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 1920, height: 1080 }
          })
          if (!sources.length) throw new Error('没有可用的屏幕')
          const png = sources[0].thumbnail.toPNG()
          const file = path.join(workspaceRoot(), 'screenshot-' + Date.now() + '.png')
          fs.writeFileSync(file, png)
          return { ok: true, path: path.relative(workspaceRoot(), file), bytes: png.length }
        }
        case 'sleep': {
          const ms = Math.min(60000, Math.max(0, Number(args.ms || 1000)))
          await new Promise((resolve) => { setTimeout(resolve, ms) })
          return { ok: true, ms }
        }
        case 'get_time': {
          const now = new Date()
          return { ok: true, iso: now.toISOString(), local: now.toString() }
        }
        default:
          return { ok: false, error: 'unknown tool: ' + payload.tool }
      }
    } catch (error: any) {
      return { ok: false, error: String(error && error.message || error) }
    }
  })
}
