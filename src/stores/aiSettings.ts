import { reactive, watch } from 'vue'

export interface AISettings {
  pacingMs: number
  modelTimeoutSec: number
  firstRoundTimeoutSec: number
  debateTimeoutSec: number
  maxDebateRounds: number
  showThinking: boolean
  autoScroll: boolean
  agentMaxSteps: number
  agentStepTimeoutSec: number
  tools: {
    net: boolean
    files: boolean
    system: boolean
  }
  allowRunCommand: boolean
  permission: 'readonly' | 'protected' | 'workspace' | 'full'
  aiRules: string
}

const STORAGE_KEY = 'chatallai_ai_settings'

const DEFAULTS: AISettings = {
  pacingMs: 2000,
  modelTimeoutSec: 25,
  firstRoundTimeoutSec: 35,
  debateTimeoutSec: 25,
  maxDebateRounds: 3,
  showThinking: true,
  autoScroll: true,
  agentMaxSteps: 8,
  agentStepTimeoutSec: 30,
  tools: {
    net: true,
    files: true,
    system: true
  },
  allowRunCommand: true,
  permission: 'protected',
  aiRules: ''
}

function load(): AISettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULTS, tools: { ...DEFAULTS.tools } }
    const parsed = JSON.parse(raw)
    // 旧版默认（均衡）超时过长，首次加载时自动迁移到更快的节奏
    if (parsed.modelTimeoutSec === 45 && parsed.firstRoundTimeoutSec === 60 && parsed.debateTimeoutSec === 45) {
      parsed.modelTimeoutSec = 25
      parsed.firstRoundTimeoutSec = 35
      parsed.debateTimeoutSec = 25
    }
    if (parsed.agentStepTimeoutSec === 45) {
      parsed.agentStepTimeoutSec = 30
    }
    return {
      ...DEFAULTS,
      ...parsed,
      tools: { ...DEFAULTS.tools, ...(parsed.tools || {}) }
    }
  } catch {
    return { ...DEFAULTS, tools: { ...DEFAULTS.tools } }
  }
}

export const aiSettings = reactive<AISettings>(load())

watch(aiSettings, (value) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // 忽略存储失败
  }
}, { deep: true })

export function resetAISettings(): void {
  Object.assign(aiSettings, {
    ...DEFAULTS,
    tools: { ...DEFAULTS.tools }
  })
}
