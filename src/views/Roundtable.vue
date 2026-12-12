<template>
  <div class="roundtable-page">
    <div class="rt-head">
      <h2>AI 圆桌</h2>
      <p class="rt-sub">多角色独立作答 → 可选互评 → 主席汇总共识与分歧（本地模型，免费）</p>
    </div>

    <div class="rt-input-card">
      <el-input
        v-model="question"
        type="textarea"
        :rows="3"
        placeholder="输入你的问题，例如：我应该买电车还是油车？"
        resize="none"
      />
      <div class="rt-actions">
        <el-select v-model="mode" style="width: 220px">
          <el-option label="快速：作答 + 汇总" value="poll" />
          <el-option label="辩论：作答 + 互评 + 汇总" value="debate" />
        </el-select>
        <el-button type="primary" :loading="running" @click="ask">开问</el-button>
        <span class="rt-status">{{ status }}</span>
      </div>
    </div>

    <div class="rt-grid">
      <div v-for="card in cards" :key="card.key" class="rt-card" :class="card.cls">
        <div class="rt-card-head">
          <span class="rt-name">{{ card.name }}</span>
          <el-tag size="small" effect="plain">{{ card.tag }}</el-tag>
        </div>
        <div class="rt-text" :class="{ err: card.error }">{{ card.text }}</div>
      </div>
    </div>

    <el-alert
      v-if="serverDown"
      type="warning"
      :closable="false"
      show-icon
      title="本地圆桌服务未启动"
      description="请先运行 D:\Qianqian\ai-council\start.cmd，或在终端执行 node D:\Qianqian\ai-council\server.js"
      style="margin-top: 16px"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue'

const API = 'http://127.0.0.1:8787'
const question = ref('')
const mode = ref<'poll' | 'debate'>('debate')
const running = ref(false)
const status = ref('')
const serverDown = ref(false)
const cards = reactive<Array<{ key: string; name: string; tag: string; text: string; cls: string; error?: boolean }>>([])

function upsert(key: string, name: string, tag: string, cls: string, text: string, error = false) {
  const existing = cards.find(c => c.key === key)
  if (existing) {
    existing.text = text
    existing.error = error
  } else {
    cards.push({ key, name, tag, cls, text, error })
  }
}

async function ask() {
  const q = question.value.trim()
  if (!q || running.value) return
  running.value = true
  serverDown.value = false
  cards.splice(0, cards.length)
  status.value = '思考中…（首次加载模型约 10 秒）'
  const started = Date.now()

  try {
    const resp = await fetch(API + '/api/council', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q, mode: mode.value })
    })
    if (!resp.ok || !resp.body) throw new Error('HTTP ' + resp.status)

    const reader = resp.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      let idx: number
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, idx)
        buf = buf.slice(idx + 2)
        const evMatch = /^event: (.+)$/m.exec(chunk)
        const dataMatch = /^data: (.+)$/m.exec(chunk)
        if (!evMatch || !dataMatch) continue
        const event = evMatch[1]
        const data = JSON.parse(dataMatch[1])
        if (event === 'answer') {
          upsert('a' + data.index, data.name, '作答', '', data.text, !!data.error)
          status.value = '成员作答中…'
        } else if (event === 'debate') {
          upsert('d' + data.index, data.name + ' · 互评', '互评', 'debate', data.text, !!data.error)
          status.value = '互评中…'
        } else if (event === 'final') {
          upsert('final', '主席汇总', '结论', 'final', data.text, !!data.error)
          status.value = '完成'
        } else if (event === 'done') {
          status.value = '完成 · 用时 ' + Math.round((Date.now() - started) / 1000) + ' 秒'
        }
      }
    }
  } catch (e: any) {
    serverDown.value = true
    status.value = '无法连接本地圆桌：' + (e?.message || e)
  } finally {
    running.value = false
  }
}
</script>

<style scoped>
.roundtable-page {
  height: 100%;
  overflow-y: auto;
  padding: 20px 24px 60px;
  background: var(--apple-bg-secondary);
}
.rt-head h2 {
  margin: 0 0 4px;
  font-size: 22px;
  color: var(--apple-text-primary);
}
.rt-sub {
  margin: 0 0 16px;
  color: var(--apple-text-secondary);
  font-size: 13px;
}
.rt-input-card {
  background: var(--apple-bg-primary);
  border: 1px solid var(--apple-border);
  border-radius: var(--apple-radius-lg);
  padding: 14px;
}
.rt-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
}
.rt-status {
  color: var(--apple-text-tertiary);
  font-size: 13px;
}
.rt-grid {
  display: grid;
  gap: 12px;
  margin-top: 16px;
}
.rt-card {
  background: var(--apple-bg-primary);
  border: 1px solid var(--apple-border);
  border-radius: var(--apple-radius-lg);
  padding: 14px;
}
.rt-card.final {
  border-color: var(--apple-success);
}
.rt-card.debate {
  border-style: dashed;
}
.rt-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.rt-name {
  font-weight: 600;
  font-size: 14px;
  color: var(--apple-text-primary);
}
.rt-text {
  white-space: pre-wrap;
  font-size: 14px;
  line-height: 1.65;
  color: var(--apple-text-primary);
}
.rt-text.err {
  color: var(--apple-error);
}
</style>
