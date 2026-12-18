/**
 * 圆桌讨论服务
 * 让各模型像群聊一样依次发言、互相辩论，并抓取思考过程
 * 全部通过现有 WebContentsView 脚本执行，不新增任何界面元素
 */
import { reactive } from 'vue'
import type { AIProvider } from '../types'
import { getSendMessageScript } from '../utils/MessageScripts'
import { getRoundtableSnapshotScript } from '../utils/GetLLMThinking'
import { aiSettings } from '../stores/aiSettings'

export interface RoundtableEntry {
  id: string
  providerId: string
  name: string
  kind: 'user' | 'answer' | 'debate' | 'final' | 'system'
  text: string
  thinking: string
  ts: number
  visibleAt?: number
  error?: boolean
}

export interface RoundtableSeat {
  providerId: string
  name: string
  phase: 'idle' | 'answering' | 'debating' | 'finalizing' | 'done' | 'error'
  liveText: string
  thinking: string
  answer: string
  lastText: string
  baseline: string
  muted?: boolean
  startedAt?: number
}

const state = reactive({
  running: false,
  topic: '',
  phase: 'idle' as 'idle' | 'answering' | 'debating' | 'finalizing' | 'done',
  finalizerName: '',
  entries: [] as RoundtableEntry[],
  seats: {} as Record<string, RoundtableSeat>
})

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

const stillNoPoint = /(没有(新的)?补充|无(新)?补充|没有异议|同意以上|没有其他补充)/

class RoundtableService {
  public state = state

  private activeIds: Set<string> = new Set()

  private baselines: Record<string, string> = {}

  private token = 0

  private seq = 0

  private lastVisibleAt = 0

  configure(providerIds: string[]): void {
    this.activeIds = new Set(providerIds)
  }

  isActive(providerId: string): boolean {
    return this.activeIds.has(providerId)
  }

  async prepare(providers: AIProvider[]): Promise<void> {
    const list = providers.filter((p) => this.activeIds.has(p.id) && p.isLoggedIn)
    await Promise.all(list.map(async(p) => {
      const snap = await this.snapshot(p.id)
      if (snap) {
        this.baselines[p.id] = snap.answer || ''
      }
    }))
  }

  async start(providers: AIProvider[], question: string): Promise<void> {
    const list = providers.filter((p) => this.activeIds.has(p.id) && p.isLoggedIn)
    if (!list.length) return

    this.token += 1
    const token = this.token

    if (!state.running) {
      state.entries.splice(0, state.entries.length)
      state.seats = {}
      state.running = true
      this.lastVisibleAt = 0
    }

    state.topic = question
    state.finalizerName = ''
    state.phase = 'answering'
    this.push({ providerId: 'user', name: '你', kind: 'user', text: question, thinking: '' })

    list.forEach((p) => {
      const existing = state.seats[p.id]
      if (existing) {
        existing.phase = 'answering'
        existing.thinking = ''
        existing.liveText = ''
        existing.startedAt = Date.now()
        existing.baseline = this.baselines[p.id] !== undefined ? this.baselines[p.id] : existing.lastText
      } else {
        state.seats[p.id] = {
          providerId: p.id,
          name: p.name,
          phase: 'answering',
          liveText: '',
          thinking: '',
          answer: '',
          lastText: '',
          baseline: this.baselines[p.id] || '',
          startedAt: Date.now()
        }
      }
    })

    void this.run(token, list, question)
  }

  stop(): void {
    this.token += 1
    state.running = false
    if (state.phase !== 'idle') {
      state.phase = 'done'
    }
  }

  /** 供 Agent 模式向讨论面板写入消息 */
  pushExternal(payload: Omit<RoundtableEntry, 'id' | 'ts'>): void {
    this.push(payload)
  }

  private push(payload: Omit<RoundtableEntry, 'id' | 'ts'>): void {
    const last = state.entries[state.entries.length - 1]
    if (last && last.kind === payload.kind && last.providerId === payload.providerId && last.text === payload.text) {
      return
    }
    this.seq += 1
    const now = Date.now()
    const visibleAt = payload.kind === 'user'
      ? now
      : Math.max(now, this.lastVisibleAt + aiSettings.pacingMs)
    if (payload.kind !== 'user') this.lastVisibleAt = visibleAt
    state.entries.push({
      id: 'rt-' + now + '-' + this.seq,
      ts: now,
      visibleAt,
      ...payload
    })
  }

  private async run(token: number, providers: AIProvider[], question: string): Promise<void> {
    await this.gatherAnswers(token, providers)
    if (this.token !== token) return

    for (let round = 1; round <= aiSettings.maxDebateRounds; round += 1) {
      if (this.token !== token) return
      // eslint-disable-next-line no-await-in-loop
      const fresh = await this.debateRound(token, providers, question, round)
      if (!fresh) break
    }

    if (this.token === token) {
      await this.finalize(token, providers, question)
    }

    if (this.token === token) {
      state.running = false
      state.phase = 'done'
      this.push({ providerId: 'system', name: '圆桌', kind: 'system', text: '讨论结束', thinking: '' })
    }
  }

  private async gatherAnswers(token: number, providers: AIProvider[]): Promise<void> {
    const pending = new Map<string, { last: string; stable: number; started: number }>()
    providers.forEach((p) => {
      const seat = state.seats[p.id]
      if (!seat) return
      pending.set(p.id, { last: seat.baseline, stable: 0, started: Date.now() })
    })

    const deadline = Date.now() + aiSettings.firstRoundTimeoutSec * 1000
    while (this.token === token && pending.size > 0 && Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(1000)
      if (this.token !== token) return

      const ids = Array.from(pending.keys())
      // eslint-disable-next-line no-await-in-loop
      const snaps = await Promise.all(ids.map((id) => this.snapshotWithTimeout(id, 2500)))

      ids.forEach((id, index) => {
        const seat = state.seats[id]
        const track = pending.get(id)
        const snap = snaps[index]
        if (!seat || !track || !snap) return

        if (snap.thinking) seat.thinking = snap.thinking
        const text = snap.answer || ''
        if (!text || text === seat.baseline) return

        if (text === track.last) {
          track.stable += 1
        } else {
          track.last = text
          track.stable = 0
          seat.liveText = text
        }

        if (track.stable >= 2) {
          seat.answer = text
          seat.lastText = text
          seat.phase = 'done'
          this.push({
            providerId: id,
            name: seat.name,
            kind: 'answer',
            text,
            thinking: seat.thinking
          })
          pending.delete(id)
          return
        }

        // 单个模型超过「单模型思考上限」：有内容就收尾，没内容就跳过
        if (Date.now() - track.started > aiSettings.modelTimeoutSec * 1000) {
          if (seat.liveText) {
            seat.answer = seat.liveText
            seat.lastText = seat.liveText
            seat.phase = 'done'
            this.push({
              providerId: id, name: seat.name, kind: 'answer', text: seat.liveText, thinking: seat.thinking
            })
          } else {
            seat.phase = 'error'
          }
          pending.delete(id)
        }
      })
    }

    // 超时：有内容的收尾，没内容的标记失败
    pending.forEach((track, id) => {
      const seat = state.seats[id]
      if (!seat) return
      if (seat.liveText) {
        seat.answer = seat.liveText
        seat.lastText = seat.liveText
        seat.phase = 'done'
        this.push({
          providerId: id, name: seat.name, kind: 'answer', text: seat.liveText, thinking: seat.thinking
        })
      } else {
        seat.phase = 'error'
      }
    })

    const silent = providers.filter((p) => state.seats[p.id]?.phase === 'error')
    if (silent.length > 0) {
      this.push({
        providerId: 'system',
        name: '圆桌',
        kind: 'system',
        text: '未响应：' + silent.map((p) => p.name).join('、'),
        thinking: ''
      })
    }
  }

  private buildContext(_limit: number): string {
    const answers = state.entries.filter((e) => e.kind === 'answer')
    const debates = state.entries.filter((e) => e.kind === 'debate').slice(-6)

    const parts: string[] = []
    if (answers.length > 0) {
      parts.push('第一轮回答：\n' + answers.map((e) => '【' + e.name + '】' + e.text.slice(0, 400)).join('\n'))
    }
    if (debates.length > 0) {
      parts.push('最近交锋：\n' + debates.map((e) => '【' + e.name + '】' + e.text.slice(0, 300)).join('\n'))
    }
    return parts.join('\n\n').slice(-6000)
  }

  private async debateRound(
    token: number,
    providers: AIProvider[],
    question: string,
    round: number
  ): Promise<boolean> {
    const order = providers
      .filter((p) => {
        const seat = state.seats[p.id]
        return seat && seat.answer && !seat.muted && seat.phase !== 'error'
      })
      .sort((a, b) => {
        const ea = state.entries.find((e) => e.providerId === a.id && e.kind === 'answer')
        const eb = state.entries.find((e) => e.providerId === b.id && e.kind === 'answer')
        return (ea ? ea.ts : 0) - (eb ? eb.ts : 0)
      })

    if (!order.length) return false

    // 所有模型同时思考，谁先说完谁先上屏（上屏节奏由 push 的 pacingMs 控制）
    const context = this.buildContext(10)
    const last = [...state.entries].reverse().find((e) => e.kind === 'answer' || e.kind === 'debate')

    interface DebateTrack {
      previous: string
      baseline: string
      last: string
      stable: number
      started: number
    }
    const pending = new Map<string, DebateTrack>()
    let produced = false

    const commit = (id: string, seat: RoundtableSeat, track: DebateTrack, answer: string): void => {
      seat.answer = answer
      seat.lastText = answer
      seat.phase = 'done'
      pending.delete(id)
      if (this.isSimilar(answer, track.previous)) {
        seat.muted = true
        return
      }
      produced = true
      this.push({ providerId: id, name: seat.name, kind: 'debate', text: answer, thinking: seat.thinking })
      if (stillNoPoint.test(answer)) seat.muted = true
    }

    order.forEach((p) => {
      const seat = state.seats[p.id]
      if (!seat || seat.muted) return
      const prompt = [
        '你是【' + seat.name + '】，正在参加一场圆桌讨论（第 ' + round + ' 轮），像群聊一样轮流发言。',
        '原问题：' + question,
        '',
        context,
        '',
        last && last.providerId !== p.id ? '先一句话回应【' + last.name + '】的观点（同意或反对，给理由）。' : '',
        '然后只补充你自己的新内容：一个新的论点、一个新的事实/例子，或指出别人忽略的关键点。',
        '不要笼统说“同意”，不要重复你此前说过的话；引用事实时注明依据，不确定就说“不确定”。',
        '如果没有新内容，直接回复“没有补充”。控制在 200 字以内。',
        aiSettings.aiRules ? '统一规则（必须遵守）：' + aiSettings.aiRules : ''
      ].filter(Boolean).join('\n')

      seat.phase = 'debating'
      seat.liveText = ''
      seat.startedAt = Date.now()
      pending.set(p.id, {
        previous: seat.answer || '',
        baseline: seat.lastText || '',
        last: '',
        stable: 0,
        started: Date.now()
      })

      try {
        const script = getSendMessageScript(p.id, prompt)
        if (!script || !window.electronAPI) {
          seat.phase = 'done'
          pending.delete(p.id)
          return
        }
        // 不 await 发送脚本，避免某个站点发送卡住拖慢整轮
        window.electronAPI.executeWebViewScript({ providerId: p.id, script }).catch((error) => {
          console.warn('圆桌：发送辩论请求失败', p.name, error)
          const track = pending.get(p.id)
          if (track) {
            seat.phase = 'done'
            pending.delete(p.id)
          }
        })
      } catch (error) {
        console.warn('圆桌：发送辩论请求失败', p.name, error)
        seat.phase = 'done'
        pending.delete(p.id)
      }
    })

    const deadline = Date.now() + aiSettings.debateTimeoutSec * 1000

    while (this.token === token && pending.size > 0 && Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(1200)
      if (this.token !== token) return produced

      const ids = Array.from(pending.keys())
      // eslint-disable-next-line no-await-in-loop
      const snaps = await Promise.all(ids.map((id) => this.snapshotWithTimeout(id, 2500)))

      ids.forEach((id, index) => {
        const seat = state.seats[id]
        const track = pending.get(id)
        if (!seat || !track) return
        const snap = snaps[index]
        if (snap) {
          if (snap.thinking) seat.thinking = snap.thinking
          const text = snap.answer || ''
          if (text && text !== track.baseline) {
            if (text === track.last) {
              track.stable += 1
            } else {
              track.last = text
              track.stable = 0
              seat.liveText = text
            }
            if (track.stable >= 2) {
              commit(id, seat, track, text)
              return
            }
          }
        }

        // 单个模型思考太久：有内容就收尾，没内容直接跳过
        if (pending.has(id) && Date.now() - track.started > aiSettings.modelTimeoutSec * 1000) {
          const live = seat.liveText && seat.liveText !== track.baseline ? seat.liveText : ''
          if (live) {
            commit(id, seat, track, live)
          } else {
            seat.phase = 'done'
            pending.delete(id)
          }
        }
      })
    }

    // 整轮超时：有内容的收尾，没内容的跳过
    pending.forEach((track, id) => {
      const seat = state.seats[id]
      if (!seat) return
      const live = seat.liveText && seat.liveText !== track.baseline ? seat.liveText : ''
      if (live) {
        commit(id, seat, track, live)
      } else {
        seat.phase = 'done'
      }
    })

    return produced
  }

  private isSimilar(next: string, previous: string): boolean {
    const a = String(next || '').replace(/\s+/g, '')
    const b = String(previous || '').replace(/\s+/g, '')
    if (!a || !b || a.length < 30 || b.length < 30) return false
    if (a === b) return true
    const set = new Set(b)
    let hit = 0
    for (const ch of a) if (set.has(ch)) hit += 1
    return hit / a.length > 0.92 && Math.abs(a.length - b.length) < 30
  }

  private async finalize(token: number, providers: AIProvider[], question: string): Promise<void> {
    // 随机挑选一位成功参与的已登录模型来整合，不再固定使用 ChatGPT
    const candidates = providers.filter((p) => state.seats[p.id] && state.seats[p.id].phase !== 'error')
    const chair = candidates.length
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : undefined
    const seat = chair ? state.seats[chair.id] : undefined
    if (!chair || !seat) {
      this.push({
        providerId: 'system', name: '圆桌', kind: 'system', text: '没有可用的模型，跳过最终整合', thinking: ''
      })
      return
    }
    state.finalizerName = chair.name
    state.phase = 'finalizing'

    const material = state.entries
      .filter((e) => e.kind === 'answer' || e.kind === 'debate')
      .slice(-24)
      .map((e) => '【' + e.name + '】' + e.text.slice(0, 400))
      .join('\n')

    const prompt = [
      '你是这场圆桌讨论的主持人，负责给出最终整合回答。',
      '原问题：' + question,
      '',
      '讨论内容：',
      material,
      '',
      '请直接输出最终回答，结构固定为：',
      '1) 结论：一句话给出最终答案；',
      '2) 最强反对意见：讨论中最有力的反方论点，以及为什么它不足以推翻结论；',
      '3) 共识与分歧：各列 1-2 条；',
      '4) 可执行建议：2-3 条，按优先级排序；',
      '5) 不确定项：哪些结论依赖未经核实的信息。',
      '不要复述讨论过程，不要写“某某说”，控制在 500 字以内。',
      aiSettings.aiRules ? '统一规则（必须遵守）：' + aiSettings.aiRules : ''
    ].join('\n')

    seat.phase = 'finalizing'
    seat.liveText = ''
    seat.startedAt = Date.now()
    try {
      const script = getSendMessageScript(chair.id, prompt)
      if (!script || !window.electronAPI) return
      await window.electronAPI.executeWebViewScript({ providerId: chair.id, script })
    } catch (error) {
      console.warn('圆桌：最终整合请求发送失败', error)
      return
    }

    const baseline = seat.lastText
    let candidate = ''
    let stable = 0
    // 最终整合最多等待 30 秒，避免界面长时间停在「正在整合」
    const deadline = Date.now() + Math.min(aiSettings.debateTimeoutSec, 30) * 1000

    while (this.token === token && Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(1200)
      if (this.token !== token) return
      // eslint-disable-next-line no-await-in-loop
      const snap = await this.snapshotWithTimeout(chair.id, 2500)
      if (!snap) continue
      if (snap.thinking) seat.thinking = snap.thinking
      const text = snap.answer || ''
      if (!text || text === baseline) continue
      if (text === candidate) {
        stable += 1
      } else {
        candidate = text
        stable = 0
        seat.liveText = text
      }
      if (stable >= 2) {
        seat.answer = text
        seat.lastText = text
        seat.phase = 'done'
        this.push({ providerId: chair.id, name: chair.name + ' · 最终整合', kind: 'final', text, thinking: seat.thinking })
        state.phase = 'done'
        return
      }
    }

    if (seat.liveText && seat.liveText !== baseline) {
      seat.answer = seat.liveText
      seat.lastText = seat.liveText
      seat.phase = 'done'
      this.push({ providerId: chair.id, name: chair.name + ' · 最终整合', kind: 'final', text: seat.liveText, thinking: seat.thinking })
    }
  }

  private async snapshotWithTimeout(providerId: string, ms: number): Promise<{ answer: string; thinking: string } | null> {
    try {
      return await Promise.race([
        this.snapshot(providerId),
        sleep(ms).then(() => null)
      ])
    } catch {
      return null
    }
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
      if (data && typeof data === 'object' && 'result' in data && data.result && typeof data.result === 'object') {
        data = data.result
      }
      if (!data || typeof data.answer !== 'string') return null
      return {
        answer: data.answer,
        thinking: typeof data.thinking === 'string' ? data.thinking : ''
      }
    } catch (error) {
      return null
    }
  }
}

export const roundtableService = new RoundtableService()
