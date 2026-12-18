<template>
  <div class="permission-picker">
    <div
      v-for="opt in options"
      :key="opt.value"
      class="perm-card"
      :class="{ active: modelValue === opt.value }"
      @click="select(opt.value)"
    >
      <span class="perm-radio" :class="{ on: modelValue === opt.value }" />
      <div class="perm-content">
        <div class="perm-title">{{ opt.title }}</div>
        <div class="perm-desc">{{ opt.desc }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
interface Props {
  modelValue: 'readonly' | 'protected' | 'workspace' | 'full'
}
const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: 'readonly' | 'protected' | 'workspace' | 'full'): void
}>()

const options = [
  {
    value: 'readonly' as const,
    title: '只读',
    desc: '可以读取此会话工作区中的文件。无法编辑文件或运行命令。'
  },
  {
    value: 'protected' as const,
    title: '询问我',
    desc: '在工作区之外执行任何操作前都会先询问你。'
  },
  {
    value: 'workspace' as const,
    title: '自动审核',
    desc: '由 AI 审核员批准工作区外的操作。'
  },
  {
    value: 'full' as const,
    title: '完全访问权限',
    desc: '无需审核，即可在任意位置编辑文件和运行命令。'
  }
]

function select(value: 'readonly' | 'protected' | 'workspace' | 'full'): void {
  if (value === props.modelValue) return
  emit('update:modelValue', value)
}
</script>

<style scoped>
.permission-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 720px;
}

.perm-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--apple-border, #dcdfe6);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s ease;
  background: var(--apple-bg-primary, #fff);
}

.perm-card:hover {
  border-color: var(--apple-brand, #0a84ff);
}

.perm-card.active {
  border-color: var(--apple-brand, #0a84ff);
  background: rgba(10, 132, 255, 0.06);
}

.perm-radio {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  margin-top: 2px;
  border-radius: 50%;
  border: 1.5px solid #c0c4cc;
  position: relative;
}

.perm-radio.on {
  border-color: var(--apple-brand, #0a84ff);
}

.perm-radio.on::after {
  content: '';
  position: absolute;
  inset: 3px;
  border-radius: 50%;
  background: var(--apple-brand, #0a84ff);
}

.perm-content {
  min-width: 0;
}

.perm-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--apple-text-primary, #303133);
  margin-bottom: 2px;
}

.perm-desc {
  font-size: 12px;
  line-height: 1.5;
  color: var(--apple-text-secondary, #909399);
}
</style>
