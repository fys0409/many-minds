<template>
  <section class="rt-panel">
    <div class="rt-head">
      <span class="rt-title">圆桌讨论</span>
      <span class="rt-phase" :class="state.phase">{{ phaseText }}</span>
      <span v-if="participants" class="rt-count">{{ participants }} 位参与</span>
    </div>

    <div ref="listRef" class="rt-list" @scroll="handleScroll">
      <div v-if="!state.entries.length && !liveSeats.length" class="rt-empty">
        提问后，模型们会在这里像群聊一样讨论、查资料、互相辩论。
      </div>

      <template v-for="row in rows" :key="row.id">
        <div v-if="row.kind === 'system'" class="rt-system-row">
          {{ row.text }}
        </div>

        <div
          v-else
          class="rt-row"
          :class="[row.kind, { grouped: row.grouped }]"
        >
          <div
            v-if="!row.grouped"
            class="rt-avatar"
            :style="avatarStyle(row)"
          >
            {{ avatarText(row.name) }}
          </div>
          <div v-else class="rt-avatar-spacer" />

          <div class="rt-main">
            <div v-if="!row.grouped" class="rt-meta">
              <span class="rt-name">{{ row.name }}</span>
              <span class="rt-time">{{ timeText(row.ts) }}</span>
            </div>
            <div class="rt-bubble" :class="{ error: row.error }">
              <div class="rt-text">{{ row.text }}</div>
              <details v-if="row.thinking && aiSettings.showThinking" class="rt-think">
                <summary>思考过程</summary>
                <div class="rt-think-body">{{ row.thinking }}</div>
              </details>
            </div>
          </div>
        </div>
      </template>

      <div
        v-for="seat in liveSeats"
        :key="'live-' + seat.providerId"
        class="rt-row live"
      >
        <div class="rt-avatar" :style="avatarStyle(seat)">
          {{ avatarText(seat.name) }}
        </div>
        <div class="rt-main">
          <div class="rt-meta">
            <span class="rt-name">{{ seat.name }}</span>
            <span class="rt-time">{{ liveText(seat) }}</span>
          </div>
          <div class="rt-bubble live">
            <div v-if="seat.thinking" class="rt-think-body">{{ seat.thinking }}</div>
            <div v-else class="rt-dots"><span /><span /><span /></div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import {
  computed, nextTick, onMounted, onUnmounted, ref, watch
} from 'vue'
import { roundtableService } from '../../services/RoundtableService'
import { pixelColor } from '../../utils/pixelAvatar'
import { aiSettings } from '../../stores/aiSettings'

const state = roundtableService.state
const listRef = ref<HTMLElement | null>(null)
const now = ref(Date.now())
let stickToBottom = true
let clockTimer: ReturnType<typeof setInterval> | null = null

const visibleEntries = computed(() => state.entries.filter((entry) => (entry.visibleAt ?? 0) <= now.value))

const rows = computed(() => visibleEntries.value.map((entry, index) => {
  const prev = visibleEntries.value[index - 1]
  const grouped = !!prev
    && prev.providerId === entry.providerId
    && prev.kind === entry.kind
    && entry.kind !== 'system'
    && entry.kind !== 'user'
  return { ...entry, grouped }
}))

const liveSeats = computed(() => Object.values(state.seats).filter(
  (seat) => (seat.phase === 'answering' || seat.phase === 'debating' || seat.phase === 'finalizing')
    && (seat.thinking || seat.liveText)
))

const participants = computed(() => Object.keys(state.seats).length)

const phaseText = computed(() => {
  switch (state.phase) {
    case 'answering': return '成员作答中'
    case 'debating': return '互相辩论中'
    case 'finalizing': return state.finalizerName ? `${state.finalizerName} 整合中` : '整合中'
    case 'done': return '讨论结束'
    default: return '等待提问'
  }
})

function avatarText(name: string): string {
  if (!name) return '?'
  return name.slice(0, 1)
}

function avatarStyle(row: { providerId?: string; name?: string }): Record<string, string> {
  const color = pixelColor(row.providerId || row.name || 'ai')
  return {
    color,
    borderColor: color + '55',
    background: color + '14'
  }
}

function timeText(ts: number): string {
  const d = new Date(ts)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

function liveText(seat: { phase: string; startedAt?: number }): string {
  const sec = seat.startedAt ? Math.max(0, Math.round((now.value - seat.startedAt) / 1000)) : 0
  const base = seat.phase === 'finalizing'
    ? '正在整合'
    : (seat.phase === 'debating' ? '正在回应' : '正在思考')
  return base + (sec > 0 ? ' ' + sec + 's' : '…')
}

function handleScroll(): void {
  const el = listRef.value
  if (!el) return
  stickToBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

function scrollToBottom(): void {
  if (!aiSettings.autoScroll) return
  if (!stickToBottom) return
  nextTick(() => {
    const el = listRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

watch(() => rows.value.length, scrollToBottom)
watch(() => liveSeats.value.length, scrollToBottom)
watch(() => state.phase, scrollToBottom)
onMounted(() => {
  scrollToBottom()
  clockTimer = setInterval(() => { now.value = Date.now() }, 500)
})
onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
})

defineExpose({ state })
</script>

<style scoped>
.rt-panel {
  flex: 1;
  min-height: 0;
  border: 1px solid var(--apple-border);
  border-radius: var(--apple-radius-lg);
  background: var(--apple-bg-primary);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.rt-head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--apple-separator);
  background: var(--apple-bg-primary);
}

.rt-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--apple-text-primary);
}

.rt-phase {
  font-size: 12px;
  color: var(--apple-text-tertiary);
}

.rt-phase.answering,
.rt-phase.debating {
  color: var(--apple-brand);
}

.rt-phase.finalizing {
  color: #10b981;
}

.rt-count {
  margin-left: auto;
  font-size: 11px;
  color: var(--apple-text-tertiary);
}

.rt-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px 14px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rt-empty {
  margin: auto;
  color: var(--apple-text-tertiary);
  font-size: 13px;
}

.rt-system-row {
  align-self: center;
  font-size: 11px;
  color: var(--apple-text-tertiary);
  background: var(--apple-bg-secondary);
  padding: 2px 8px;
  border-radius: 10px;
}

.rt-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  animation: rt-fade 0.25s ease;
}

.rt-row.grouped {
  margin-top: -6px;
}

@keyframes rt-fade {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.rt-row.user {
  flex-direction: row-reverse;
}

.rt-avatar {
  width: 30px;
  height: 30px;
  flex: 0 0 30px;
  border-radius: 8px;
  border: 1px solid var(--apple-border);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
}

.rt-avatar-spacer {
  width: 30px;
  flex: 0 0 30px;
}

.rt-row.user .rt-avatar {
  background: var(--apple-brand);
  border-color: transparent;
  color: #fff;
}

.rt-main {
  max-width: min(72%, 760px);
  min-width: 0;
}

.rt-meta {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 3px;
}

.rt-row.user .rt-meta {
  justify-content: flex-end;
}

.rt-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--apple-text-secondary);
}

.rt-time {
  font-size: 11px;
  color: var(--apple-text-tertiary);
}

.rt-bubble {
  background: var(--apple-bg-secondary);
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--apple-text-primary);
  word-break: break-word;
}

.rt-row.user .rt-bubble {
  background: var(--apple-brand);
  color: #fff;
}

.rt-row.final .rt-bubble {
  border: 1px solid #10b981;
  background: rgba(16, 185, 129, 0.06);
}

.rt-text {
  white-space: pre-wrap;
}

.rt-think {
  margin-top: 6px;
  border-top: 1px dashed var(--apple-border);
  padding-top: 5px;
  font-size: 12px;
  color: var(--apple-text-tertiary);
}

.rt-think summary {
  cursor: pointer;
  user-select: none;
}

.rt-think-body {
  margin-top: 4px;
  white-space: pre-wrap;
  color: var(--apple-text-tertiary);
  font-size: 12px;
  line-height: 1.55;
  max-height: 180px;
  overflow-y: auto;
}

.rt-bubble.live {
  background: transparent;
  border: 1px dashed var(--apple-border);
}

.rt-dots {
  display: flex;
  gap: 4px;
  padding: 4px 2px;
}

.rt-dots span {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--apple-text-tertiary);
  animation: rt-blink 1.2s infinite ease-in-out;
}

.rt-dots span:nth-child(2) { animation-delay: 0.2s; }
.rt-dots span:nth-child(3) { animation-delay: 0.4s; }

@keyframes rt-blink {
  0%, 80%, 100% { opacity: 0.25; }
  40% { opacity: 1; }
}
</style>
