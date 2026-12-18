/**
 * 最小 Agent 执行器
 * 触发：输入框发送以 /agent 开头的消息
 * 工具：ask_model / web_search / web_fetch / read_file / write_file / list_dir
 * 安全：文件操作限制在 userData/agent-workspace，不接受 shell
 */
import type { AIProvider } from '../types'
import { getSendMessageScript } from '../utils/MessageScripts'
import { getRoundtableSnapshotScript } from '../utils/GetLLMThinking'
import { roundtableService } from './RoundtableService'
import { aiSettings } from '../stores/aiSettings'
import { ElMessageBox } from 'element-plus'

interface AgentAction {
  tool?: string
  args?: Record<string, any>
  name?: string
  question?: string
  answer?: string
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

function pickRandom<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)]
}

const FILE_TOOLS = ['read_file', 'write_file', 'append_file', 'list_dir', 'search_files', 'mkdir', 'delete_path', 'move_path', 'copy_path', 'file_info']
const NET_TOOLS = ['web_search', 'web_fetch', 'http_request', 'download_file']
const SYS_TOOLS = [
  'read_clipboard', 'write_clipboard', 'open_url', 'get_time',
  'run_command', 'open_path', 'system_info', 'list_processes', 'notify', 'screenshot', 'sleep'
]

const MUTATING_TOOLS = [
  'write_file', 'append_file', 'delete_path', 'move_path', 'copy_path',
  'mkdir', 'download_file', 'run_command', 'open_path', 'write_clipboard'
]

const RISKY_TOOLS = [
  'run_command', 'open_path', 'open_url', 'delete_path', 'download_file', 'write_clipboard'
]

class AgentService {
  private running = false

  private token = 0

  isRunning(): boolean {
    return this.running
  }

  stop(): void {
    this.token += 1
    this.running = false
  }

  async run(goal: string, providers: AIProvider[]): Promise<void> {
    if (this.running) return
    const seats = providers.filter((p) => p.isLoggedIn)
    if (!seats.length) return

    this.running = true
    this.token += 1
    const token = this.token

    // 随机挑选一位已登录模型作为执行者，不再固定 ChatGPT
    const chair = pickRandom(seats)
    roundtableService.pushExternal({
      providerId: 'user', name: '你', kind: 'user', text: '/agent ' + goal, thinking: ''
    })
    roundtableService.pushExternal({
      providerId: 'system',
      name: 'Agent',
      kind: 'system',
      text: '目标：' + goal + '｜执行者：' + chair.name,
      thinking: ''
    })

    const observations: string[] = []
    let finished = false

    for (let step = 0; step < aiSettings.agentMaxSteps; step += 1) {
      if (this.token !== token) break
      const prompt = this.buildPrompt(goal, seats, observations, step)
      // eslint-disable-next-line no-await-in-loop
      const raw = await this.ask(chair, prompt, token)
      const action = this.parse(raw)

      if (!action) {
        roundtableService.pushExternal({
          providerId: 'system', name: 'Agent', kind: 'system', text: '无法解析执行动作，已停止', thinking: ''
        })
        break
      }

      if (action.tool === 'finish' || action.answer) {
        // 执行者的收尾意见只作为观察，最终整合交给随机选出的模型
        observations.push('执行者建议收尾：' + String(action.answer || raw).slice(0, 1200))
        finished = true
        break
      }

      if (action.tool === 'ask_model' && action.question) {
        const target = seats.find((s) => s.name === action.name || s.id === action.name)
        if (!target) {
          observations.push('找不到模型：' + action.name)
          continue
        }
        roundtableService.pushExternal({
          providerId: 'system',
          name: 'Agent',
          kind: 'system',
          text: '向 ' + target.name + ' 提问：' + action.question.slice(0, 100),
          thinking: ''
        })
        // eslint-disable-next-line no-await-in-loop
        const answer = await this.ask(target, action.question, token)
        const trimmed = answer.slice(0, 800)
        observations.push('【' + target.name + '】' + trimmed)
        roundtableService.pushExternal({
          providerId: target.id, name: target.name, kind: 'debate', text: trimmed, thinking: ''
        })
        continue
      }

      if (action.tool && (NET_TOOLS.includes(action.tool) || FILE_TOOLS.includes(action.tool) || SYS_TOOLS.includes(action.tool))) {
        roundtableService.pushExternal({
          providerId: 'system',
          name: 'Agent',
          kind: 'system',
          text: '调用工具 ' + action.tool + '：' + JSON.stringify(action.args || {}).slice(0, 120),
          thinking: ''
        })
        const auth = await this.authorize(action)
        if (!auth.ok) {
          observations.push('权限拒绝：' + auth.error)
          roundtableService.pushExternal({
            providerId: 'system', name: 'Agent', kind: 'system', text: '权限拒绝：' + auth.error, thinking: '', error: true
          })
          continue
        }
        // eslint-disable-next-line no-await-in-loop
        const result = await this.callTool(action)
        const text = JSON.stringify(result)
        observations.push('工具 ' + action.tool + ' 返回：' + text.slice(0, 1500))
        roundtableService.pushExternal({
          providerId: 'system',
          name: 'Agent',
          kind: 'system',
          text: '工具结果：' + text.slice(0, 300),
          thinking: '',
          error: !result || result.ok === false
        })
        continue
      }

      observations.push('未识别的动作：' + raw.slice(0, 120))
    }

    if (!finished && this.token === token) {
      roundtableService.pushExternal({
        providerId: 'system', name: 'Agent', kind: 'system', text: '达到步数上限，转入最终整合', thinking: ''
      })
    }

    if (this.token === token) {
      await this.finalizeWithRandomModel(token, goal, observations, seats)
    }

    this.running = false
  }

  private async finalizeWithRandomModel(
    token: number,
    goal: string,
    observations: string[],
    seats: AIProvider[]
  ): Promise<void> {
    // 随机挑选一位已登录模型负责最终整合，不再固定 ChatGPT
    const chair = seats.length ? pickRandom(seats) : undefined
    if (!chair) {
      roundtableService.pushExternal({
        providerId: 'system',
        name: 'Agent',
        kind: 'system',
        text: '没有已登录的模型，无法完成最终整合',
        thinking: ''
      })
      return
    }

    const material = observations.slice(-12).map((o) => o.slice(0, 1500)).join('\n\n')
    const prompt = [
      '你是最终整合者，必须由你给出这场任务的最终答案。',
      '目标：' + goal,
      '',
      '过程记录（工具结果、其他模型意见、执行者建议）：',
      material || '（暂无）',
      '',
      '请输出一份直接可用的最终答案，结构：',
      '1) 结论；2) 关键依据（对应上面的具体观察）；3) 主要分歧或不确定项；4) 可执行建议。',
      '不要写“某某说”，不要复述过程，控制在 600 字以内。',
      aiSettings.aiRules ? '统一规则（必须遵守）：' + aiSettings.aiRules : ''
    ].join('\n')

    const answer = await this.ask(chair, prompt, token)
    if (answer && answer.trim()) {
      roundtableService.pushExternal({
        providerId: chair.id,
        name: chair.name + ' · 最终整合',
        kind: 'final',
        text: answer.trim(),
        thinking: ''
      })
    } else {
      roundtableService.pushExternal({
        providerId: 'system',
        name: 'Agent',
        kind: 'system',
        text: '最终整合超时或为空，未生成结论',
        thinking: ''
      })
    }
  }

  private async authorize(action: AgentAction): Promise<{ ok: boolean; error?: string }> {
    const tool = action.tool || ''
    const level = aiSettings.permission

    if (level === 'readonly' && MUTATING_TOOLS.includes(tool)) {
      return { ok: false, error: '当前是只读权限，不允许 ' + tool }
    }

    if ((level === 'protected' || level === 'workspace') && RISKY_TOOLS.includes(tool)) {
      if (level === 'protected') {
        try {
          await ElMessageBox.confirm(
            'Agent 请求执行：' + tool + '\n' + JSON.stringify(action.args || {}).slice(0, 300),
            '需要人工审核',
            { confirmButtonText: '允许', cancelButtonText: '拒绝', type: 'warning' }
          )
        } catch {
          return { ok: false, error: '用户拒绝了 ' + tool }
        }
      }
      // workspace：视为 AI 审核通过，继续执行（工具本身仍限制在 workspace）
    }

    return { ok: true }
  }

  private async callTool(action: AgentAction): Promise<any> {
    if (!window.electronAPI || !window.electronAPI.agentTool) {
      return { ok: false, error: '工具桥接不可用' }
    }
    const tool = action.tool as string
    if (action.tool === 'run_command' && !aiSettings.allowRunCommand) {
      return { ok: false, error: 'run_command 已在设置中关闭' }
    }
    if (NET_TOOLS.includes(tool) && !aiSettings.tools.net) {
      return { ok: false, error: '网络工具已在设置中关闭' }
    }
    if (FILE_TOOLS.includes(tool) && !aiSettings.tools.files) {
      return { ok: false, error: '文件工具已在设置中关闭' }
    }
    if (SYS_TOOLS.includes(tool) && !aiSettings.tools.system) {
      return { ok: false, error: '系统工具已在设置中关闭' }
    }
    return window.electronAPI.agentTool({ tool, args: action.args || {} })
  }

  private buildPrompt(goal: string, seats: AIProvider[], observations: string[], step: number): string {
    return [
      '你是一个执行型 Agent，正在完成用户目标。',
      '目标：' + goal,
      '',
      '可用工具（每次只输出一个 JSON，不要解释、不要 Markdown）：',
      '1. 搜索：{"tool":"web_search","args":{"query":"关键词"}}',
      '2. 读取网页：{"tool":"web_fetch","args":{"url":"https://..."}}',
      '3. HTTP 请求：{"tool":"http_request","args":{"url":"https://...","method":"GET","headers":{},"body":""}}',
      '4. 下载文件：{"tool":"download_file","args":{"url":"https://...","path":"files/a.zip"}}',
      '5. 列目录：{"tool":"list_dir","args":{"path":"."}}',
      '6. 读文件：{"tool":"read_file","args":{"path":"notes/a.md"}}',
      '7. 写文件：{"tool":"write_file","args":{"path":"notes/a.md","content":"..."}}',
      '8. 追加文件：{"tool":"append_file","args":{"path":"notes/a.md","content":"..."}}',
      '9. 搜文件：{"tool":"search_files","args":{"query":"关键词"}}',
      '10. 读剪贴板：{"tool":"read_clipboard","args":{}}',
      '11. 写剪贴板：{"tool":"write_clipboard","args":{"text":"..."}}',
      '12. 打开网页：{"tool":"open_url","args":{"url":"https://..."}}',
      '13. 当前时间：{"tool":"get_time","args":{}}',
      '14. 新建目录：{"tool":"mkdir","args":{"path":"notes"}}',
      '15. 删除：{"tool":"delete_path","args":{"path":"notes/old.md"}}',
      '16. 移动：{"tool":"move_path","args":{"from":"a.md","to":"b.md"}}',
      '17. 复制：{"tool":"copy_path","args":{"from":"a.md","to":"b.md"}}',
      '18. 文件信息：{"tool":"file_info","args":{"path":"a.md"}}',
      '19. 执行命令（工作目录内）：{"tool":"run_command","args":{"command":"dir","cwd":"."}}',
      '20. 打开路径：{"tool":"open_path","args":{"path":"."}}',
      '21. 系统信息：{"tool":"system_info","args":{}}',
      '22. 进程列表：{"tool":"list_processes","args":{}}',
      '23. 通知：{"tool":"notify","args":{"title":"标题","body":"内容"}}',
      '24. 截图：{"tool":"screenshot","args":{}}',
      '25. 等待：{"tool":"sleep","args":{"ms":1000}}',
      '26. 问某个模型：{"tool":"ask_model","args":{"name":"模型名","question":"..."}}',
      '27. 结束：{"tool":"finish","args":{"answer":"最终答案"}}',
      '',
      '规则：',
      '- 文件工具只能操作 agent-workspace 目录内的相对路径；',
      '- 需要事实时先 web_search 或 web_fetch，再下结论；',
      '- 不要编造工具结果；工具失败就换一种方式。',
      '',
      '可用模型：' + seats.map((s) => s.name).join('、'),
      '',
      '已有观察：',
      observations.length ? observations.slice(-6).join('\n') : '（暂无）',
      '',
      '当前步数：' + (step + 1) + '/' + aiSettings.agentMaxSteps,
      aiSettings.aiRules ? '统一规则（必须遵守）：' + aiSettings.aiRules : '',
      '请只输出下一步的 JSON。'
    ].join('\n')
  }

  private parse(raw: string): AgentAction | null {
    const match = raw.match(/\{[\s\S]*\}/)
    if (!match) return null
    try {
      return JSON.parse(match[0]) as AgentAction
    } catch {
      return null
    }
  }

  private async ask(provider: AIProvider, prompt: string, token: number): Promise<string> {
    const baseline = await this.snapshot(provider.id)
    try {
      const script = getSendMessageScript(provider.id, prompt)
      if (!script || !window.electronAPI) return ''
      await window.electronAPI.executeWebViewScript({ providerId: provider.id, script })
    } catch {
      return ''
    }

    const deadline = Date.now() + aiSettings.agentStepTimeoutSec * 1000
    let candidate = ''
    let stable = 0
    while (this.token === token && Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(1800)
      // eslint-disable-next-line no-await-in-loop
      const snap = await this.snapshot(provider.id)
      const text = (snap && snap.answer) || ''
      if (!text || text === baseline) continue
      if (text === candidate) {
        stable += 1
      } else {
        candidate = text
        stable = 0
      }
      if (stable >= 2) return text
    }
    return candidate
  }

  private async snapshot(providerId: string): Promise<{ answer: string; thinking: string } | null> {
    try {
      if (!window.electronAPI) return null
      const script = getRoundtableSnapshotScript(providerId)
      if (!script) return null
      const res = await window.electronAPI.executeWebViewScript({ providerId, script })
      let data: any = res
      if (typeof res === 'string') {
        try { data = JSON.parse(res) } catch { return null }
      }
      if (data && typeof data === 'object' && data.result && typeof data.result === 'object') data = data.result
      if (!data || typeof data.answer !== 'string') return null
      return { answer: data.answer, thinking: data.thinking || '' }
    } catch {
      return null
    }
  }
}

export const agentService = new AgentService()
