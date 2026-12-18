<template>
  <div class="settings-view">
    <div class="settings-container">
      <el-card class="settings-card">
        <template #header>
          <div class="card-header">
            <el-icon><Setting /></el-icon>
            <span>应用设置</span>
          </div>
        </template>

        <el-tabs
          v-model="activeTab"
          class="settings-tabs"
        >
          <!-- 通用设置 -->
          <el-tab-pane
            label="通用"
            name="general"
          >
            <div class="settings-section">
              <h3>外观设置</h3>
              <el-form label-width="120px">
                <el-form-item label="主题模式">
                  <el-radio-group
                    v-model="userPreferences.theme"
                    @change="handleThemeChange"
                  >
                    <el-radio label="light">
                      浅色
                    </el-radio>
                    <el-radio label="dark">
                      深色
                    </el-radio>
                    <el-radio label="auto">
                      跟随系统
                    </el-radio>
                  </el-radio-group>
                </el-form-item>

              </el-form>
            </div>

            <el-divider />

            <div class="settings-section">
              <h3>功能设置</h3>
              <el-form label-width="120px">
                <el-form-item label="自动保存">
                  <el-switch
                    v-model="userPreferences.autoSave"
                    @change="handleAutoSaveChange"
                  />
                </el-form-item>

                <el-form-item label="桌面通知">
                  <el-switch
                    v-model="userPreferences.notifications"
                    @change="handleNotificationsChange"
                  />
                </el-form-item>
              </el-form>
            </div>
          </el-tab-pane>

          <!-- AI 行为 -->
          <el-tab-pane
            label="AI 行为"
            name="ai"
          >
            <div class="settings-section">
              <h3>AI 规则</h3>
              <el-form label-width="180px">
                <el-form-item label="最终回复要求">
                  <el-input
                    v-model="aiSettings.aiRules"
                    type="textarea"
                    :rows="4"
                    placeholder="例如：最后统一用中文；先给结论再给理由；必须列出依据和不确定项；不要写客套话。"
                  />
                </el-form-item>
              </el-form>
              <p class="section-desc">
                这段规则会附加到圆桌辩论、最终整合和 Agent 的提示词里，用来约束它们的回答方式和收尾格式。
              </p>
            </div>

            <el-divider />

            <div class="settings-section">
              <h3>执行权限</h3>
              <PermissionPicker
                :model-value="aiSettings.permission"
                @update:model-value="handlePermissionPick"
              />
            </div>

            <el-divider />

            <div class="settings-section">
              <h3>快速预设</h3>
              <div class="preset-row">
                <el-button size="small" @click="applyPreset('fast')">快速讨论</el-button>
                <el-button size="small" type="primary" @click="applyPreset('balanced')">均衡</el-button>
                <el-button size="small" @click="applyPreset('deep')">深度讨论</el-button>
                <el-divider direction="vertical" />
                <el-button size="small" @click="applyAgentPreset('safe')">Agent 安全模式</el-button>
                <el-button size="small" @click="applyAgentPreset('full')">Agent 全功能</el-button>
              </div>
              <p class="section-desc">
                当前：间隔 {{ aiSettings.pacingMs }}ms ｜ 单模型 {{ aiSettings.modelTimeoutSec }}s ｜ 首轮 {{ aiSettings.firstRoundTimeoutSec }}s ｜ 辩论 {{ aiSettings.debateTimeoutSec }}s × {{ aiSettings.maxDebateRounds }} 轮 ｜ Agent {{ aiSettings.agentMaxSteps }} 步 / {{ aiSettings.agentStepTimeoutSec }}s
              </p>
            </div>

            <el-divider />

            <div class="settings-section">
              <h3>圆桌讨论</h3>
              <el-form label-width="180px">
                <el-form-item label="消息间隔（毫秒）">
                  <el-input-number
                    v-model="aiSettings.pacingMs"
                    :min="500"
                    :max="10000"
                    :step="100"
                  />
                </el-form-item>
                <el-form-item label="单模型思考上限（秒）">
                  <el-input-number
                    v-model="aiSettings.modelTimeoutSec"
                    :min="10"
                    :max="180"
                  />
                </el-form-item>
                <el-form-item label="首轮整体上限（秒）">
                  <el-input-number
                    v-model="aiSettings.firstRoundTimeoutSec"
                    :min="15"
                    :max="300"
                  />
                </el-form-item>
                <el-form-item label="辩论每人上限（秒）">
                  <el-input-number
                    v-model="aiSettings.debateTimeoutSec"
                    :min="10"
                    :max="180"
                  />
                </el-form-item>
                <el-form-item label="最大辩论轮数">
                  <el-input-number
                    v-model="aiSettings.maxDebateRounds"
                    :min="1"
                    :max="6"
                  />
                </el-form-item>
                <el-form-item label="显示思考过程">
                  <el-switch v-model="aiSettings.showThinking" />
                </el-form-item>
              </el-form>
            </div>

            <el-divider />

            <div class="settings-section">
              <h3>Agent</h3>
              <el-form label-width="180px">
                <el-form-item label="最大步数">
                  <el-input-number
                    v-model="aiSettings.agentMaxSteps"
                    :min="1"
                    :max="30"
                  />
                </el-form-item>
                <el-form-item label="单步上限（秒）">
                  <el-input-number
                    v-model="aiSettings.agentStepTimeoutSec"
                    :min="10"
                    :max="180"
                  />
                </el-form-item>
                <el-form-item label="网络工具">
                  <el-switch v-model="aiSettings.tools.net" />
                </el-form-item>
                <el-form-item label="文件工具">
                  <el-switch v-model="aiSettings.tools.files" />
                </el-form-item>
                <el-form-item label="系统工具">
                  <el-switch v-model="aiSettings.tools.system" />
                </el-form-item>
                <el-form-item label="允许执行命令">
                  <el-switch v-model="aiSettings.allowRunCommand" />
                  <div class="section-desc">
                    高风险：允许 Agent 在工作目录内执行 shell 命令
                  </div>
                </el-form-item>
              </el-form>
            </div>

            <el-divider />

            <div class="settings-section">
              <h3>显示</h3>
              <el-form label-width="180px">
                <el-form-item label="自动滚动">
                  <el-switch v-model="aiSettings.autoScroll" />
                </el-form-item>
              </el-form>
              <el-button @click="resetAISettings">
                恢复默认
              </el-button>
            </div>
          </el-tab-pane>

          <!-- 会话管理 -->
          <el-tab-pane
            label="会话管理"
            name="sessions"
          >
            <SessionStatus :providers="providers" />
          </el-tab-pane>

          <!-- 布局设置 -->
          <el-tab-pane
            label="布局"
            name="layout"
          >
            <div class="settings-section">
              <h3>网格布局</h3>
              <el-form label-width="120px">
                <el-form-item label="列数">
                  <el-input-number
                    v-model="gridSettings.columns"
                    :min="1"
                    :max="6"
                    @change="handleGridChange"
                  />
                </el-form-item>

                <el-form-item label="间距">
                  <el-input-number
                    v-model="gridSettings.gap"
                    :min="8"
                    :max="32"
                    @change="handleGridChange"
                  />
                </el-form-item>
              </el-form>

              <el-button
                type="primary"
                @click="resetLayout"
              >
                重置布局
              </el-button>
            </div>
          </el-tab-pane>

          <!-- 脚本配置 -->
          <el-tab-pane
            label="脚本配置"
            name="scripts"
          >
            <div class="script-config-header">
              <el-tag
                v-if="customProviderCount > 0"
                type="info"
                size="small"
              >
                已添加 {{ customProviderCount }} 个自定义模型
              </el-tag>
            </div>
            <ScriptEditor />
          </el-tab-pane>

          <!-- 提供商管理 -->
          <el-tab-pane
            label="提供商管理"
            name="providers"
          >
            <div class="settings-section">
              <h3>自定义提供商</h3>
              <p class="section-desc">
                管理您添加的自定义AI模型网站
              </p>
              <el-table
                v-if="customProviders.length > 0"
                :data="customProviders"
                style="width: 100%"
              >
                <el-table-column
                  prop="name"
                  label="名称"
                  width="150"
                />
                <el-table-column
                  prop="url"
                  label="URL"
                />
                <el-table-column
                  label="操作"
                  width="140"
                >
                  <template #default="{ row }">
                    <el-button
                      type="primary"
                      size="small"
                      text
                      @click="handleEditProvider(row)"
                    >
                      编辑
                    </el-button>
                    <el-button
                      type="danger"
                      size="small"
                      text
                      @click="handleRemoveProvider(row.id, row.name)"
                    >
                      删除
                    </el-button>
                  </template>
                </el-table-column>
              </el-table>
              <el-empty
                v-else
                description="暂无自定义提供商，可在聊天界面点击「添加模型」按钮添加"
              />
              <AddProviderDialog
                v-model="editDialogVisible"
                :edit-provider="editingProvider"
                @updated="handleProviderUpdated"
              />
            </div>
            <div class="settings-section" style="margin-top: 24px">
              <h3>内置模型</h3>
              <p class="section-desc">
                在聊天界面右键单击模型可将其删除（隐藏）；删除后可在下方恢复。
              </p>
              <el-button
                v-if="removedBuiltInCount > 0"
                type="primary"
                plain
                size="small"
                @click="handleRestoreBuiltIns"
              >
                恢复已删除的 {{ removedBuiltInCount }} 个内置模型
              </el-button>
              <span v-else class="section-desc">当前没有已删除的内置模型。</span>
            </div>
          </el-tab-pane>

          <!-- 关于 -->
          <el-tab-pane
            label="关于"
            name="about"
          >
            <div class="settings-section">
              <div class="about-info">
                <div class="app-info">
                  <el-icon class="app-icon">
                    <ChatDotRound />
                  </el-icon>
                  <h2>ChatAllAI</h2>
                  <p>版本 {{ appVersion }}</p>
                  <p>多AI模型对话比较工具</p>
                </div>

                <el-divider />

                <div class="tech-stack">
                  <h3>技术栈</h3>
                  <el-tag
                    v-for="tech in techStack"
                    :key="tech"
                    class="tech-tag"
                  >
                    {{ tech }}
                  </el-tag>
                </div>

                <el-divider />

                <div class="system-info">
                  <h3>系统信息</h3>
                  <p>平台: {{ platform }}</p>
                  <p>Node.js: {{ nodeVersion }}</p>
                  <p>Electron: {{ electronVersion }}</p>
                </div>
              </div>
            </div>
          </el-tab-pane>
        </el-tabs>

        <el-divider />

        <div class="settings-section language-footer">
          <h3>语言 / Language</h3>
          <el-form label-width="120px">
            <el-form-item label="界面语言">
              <el-select
                v-model="userPreferences.language"
                filterable
                @change="handleLanguageChange"
              >
                <el-option
                  v-for="lang in languages"
                  :key="lang.code"
                  :label="lang.label"
                  :value="lang.code"
                />
              </el-select>
            </el-form-item>
          </el-form>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Setting, ChatDotRound } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import SessionStatus from '../components/session/SessionStatus.vue'
import ScriptEditor from '../components/settings/ScriptEditor.vue'
import AddProviderDialog from '../components/chat/AddProviderDialog.vue'
import { useAppStore, useLayoutStore, useChatStore } from '../stores'
import { aiSettings, resetAISettings } from '../stores/aiSettings'
import { getLanguages } from '../config/languages'
import { setLocale } from '../i18n'
import PermissionPicker from '../components/settings/PermissionPicker.vue'
import { confirmFullAccess } from '../utils/permissionGuard'

const appStore = useAppStore()
const layoutStore = useLayoutStore()
const chatStore = useChatStore()

// 响应式数据
const activeTab = ref('general')
const languages = getLanguages()
const editDialogVisible = ref(false)
const editingProvider = ref<{ id: string; name: string; url: string; icon?: string } | null>(null)

// 计算属性
const userPreferences = computed(() => appStore.userPreferences)
const gridSettings = computed(() => layoutStore.gridSettings)
const appVersion = computed(() => appStore.appVersion)
const providers = computed(() => chatStore.providers)
const customProviders = computed(() => chatStore.customProviders)
const customProviderCount = computed(() => chatStore.customProviders.length)
const removedBuiltInCount = computed(() => chatStore.removedBuiltInCount)

const handleRestoreBuiltIns = (): void => {
  const count = chatStore.restoreRemovedBuiltIns()
  if (count > 0) {
    ElMessage.success(`已恢复 ${count} 个内置模型`)
  }
}

const handleEditProvider = (row: { id: string; name: string; url: string; icon?: string }): void => {
  editingProvider.value = {
    id: row.id,
    name: row.name,
    url: row.url,
    icon: row.icon
  }
  editDialogVisible.value = true
}

const handlePermissionPick = async(value: 'readonly' | 'protected' | 'workspace' | 'full'): Promise<void> => {
  if (value === 'full') {
    const ok = await confirmFullAccess()
    if (!ok) return
  }
  aiSettings.permission = value
  ElMessage.success('执行权限已更新')
}

const applyPreset = (mode: 'fast' | 'balanced' | 'deep'): void => {
  if (mode === 'fast') {
    aiSettings.pacingMs = 800
    aiSettings.modelTimeoutSec = 15
    aiSettings.firstRoundTimeoutSec = 22
    aiSettings.debateTimeoutSec = 15
    aiSettings.maxDebateRounds = 2
  } else if (mode === 'deep') {
    aiSettings.pacingMs = 2800
    aiSettings.modelTimeoutSec = 60
    aiSettings.firstRoundTimeoutSec = 90
    aiSettings.debateTimeoutSec = 50
    aiSettings.maxDebateRounds = 4
  } else {
    aiSettings.pacingMs = 2000
    aiSettings.modelTimeoutSec = 25
    aiSettings.firstRoundTimeoutSec = 35
    aiSettings.debateTimeoutSec = 25
    aiSettings.maxDebateRounds = 3
  }
  ElMessage.success('圆桌参数已应用')
}

const applyAgentPreset = (mode: 'safe' | 'full'): void => {
  if (mode === 'safe') {
    aiSettings.tools.net = true
    aiSettings.tools.files = true
    aiSettings.tools.system = false
    aiSettings.allowRunCommand = false
    aiSettings.agentMaxSteps = 6
    aiSettings.agentStepTimeoutSec = 30
  } else {
    aiSettings.tools.net = true
    aiSettings.tools.files = true
    aiSettings.tools.system = true
    aiSettings.allowRunCommand = true
    aiSettings.agentMaxSteps = 10
    aiSettings.agentStepTimeoutSec = 45
  }
  ElMessage.success('Agent 参数已应用')
}

const handleProviderUpdated = (): void => {
  editingProvider.value = null
}

const handleRemoveProvider = async(providerId: string, providerName: string): Promise<void> => {
  try {
    await ElMessageBox.confirm(
      `确定要删除自定义提供商 "${providerName}" 吗？相关的脚本配置将保留。`,
      '确认删除',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    const success = chatStore.removeCustomProvider(providerId)
    if (success) {
      ElMessage.success(`已删除提供商: ${providerName}`)
    } else {
      ElMessage.error('删除失败')
    }
  } catch {
    ElMessage.info('已取消删除')
  }
}
console.log(chatStore.providers)
// 静态数据
const techStack = ['Electron', 'Vue 3', 'TypeScript', 'Vite', 'Element Plus', 'Pinia', 'Vue Router']

// 系统信息 - 在渲染进程中安全获取
const platform = ref('Unknown')
const nodeVersion = ref('Unknown')
const electronVersion = ref('Unknown')

// 获取系统信息
const getSystemInfo = async() => {
  try {
    if (window.electronAPI && window.electronAPI.getSystemInfo) {
      const systemInfo = await window.electronAPI.getSystemInfo()
      platform.value = systemInfo.platform || 'Unknown'
      nodeVersion.value = systemInfo.nodeVersion || 'Unknown'
      electronVersion.value = systemInfo.electronVersion || 'Unknown'
    } else {
      // 使用默认值或从 userAgent 推断
      platform.value = navigator.platform || 'Unknown'
      nodeVersion.value = 'Unknown'
      electronVersion.value = 'Unknown'
    }
  } catch (error) {
    console.warn('Failed to get system info:', error)
    // 使用默认值
    platform.value = navigator.platform || 'Unknown'
    nodeVersion.value = 'Unknown'
    electronVersion.value = 'Unknown'
  }
}

/**
 * 处理主题变化
 */
const handleThemeChange = (theme: string): void => {
  appStore.updateTheme(theme as 'light' | 'dark' | 'auto')
  ElMessage.success('主题设置已更新')
}

/**
 * 处理语言变化
 */
const handleLanguageChange = async(language: string): Promise<void> => {
  appStore.saveUserPreferences()
  const result = await setLocale(language)
  if (result.ok) {
    ElMessage.success('语言设置已更新')
  } else {
    ElMessage.warning(result.error || '语言包加载失败')
  }
}

/**
 * 处理自动保存变化
 */
const handleAutoSaveChange = (value: boolean): void => {
  appStore.saveUserPreferences()
  ElMessage.success(`自动保存已${value ? '开启' : '关闭'}`)
}

/**
 * 处理通知变化
 */
const handleNotificationsChange = (value: boolean): void => {
  appStore.saveUserPreferences()
  ElMessage.success(`桌面通知已${value ? '开启' : '关闭'}`)
}

/**
 * 处理网格设置变化
 */
const handleGridChange = (): void => {
  layoutStore.updateGridSettings(gridSettings.value)
  ElMessage.success('布局设置已更新')
}

/**
 * 重置布局
 */
const resetLayout = (): void => {
  layoutStore.resetLayout()
  ElMessage.success('布局已重置')
}

// 组件挂载时获取系统信息
onMounted(() => {
  getSystemInfo()
})
</script>

<style scoped>
.settings-view {
  height: 100%;
  padding: 16px;
  overflow-y: auto;
}

.settings-container {
  max-width: 780px;
  margin: 0 auto;
}

.settings-card {
  box-shadow: var(--apple-shadow-card);
  border: 1px solid var(--apple-border);
  border-radius: var(--apple-radius-lg);
}

.card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
  color: var(--apple-text-primary);
  letter-spacing: -0.2px;
}

.settings-tabs {
  margin-top: 16px;
}

.preset-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.settings-section {
  margin-bottom: 20px;
}

.settings-section h3 {
  margin: 0 0 12px 0;
  color: var(--apple-text-primary);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.1px;
}

.about-info {
  text-align: center;
}

.app-info {
  margin-bottom: 20px;
}

.app-icon {
  font-size: 40px;
  color: var(--apple-brand);
  margin-bottom: 12px;
}

.app-info h2 {
  margin: 6px 0;
  color: var(--apple-text-primary);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.3px;
}

.app-info p {
  margin: 3px 0;
  color: var(--apple-text-secondary);
  font-size: 13px;
}

.tech-stack {
  margin-bottom: 20px;
}

.tech-tag {
  margin: 3px;
  font-size: 12px;
  border-radius: var(--apple-radius-sm);
}

.system-info {
  text-align: left;
}

.system-info p {
  margin: 6px 0;
  color: var(--apple-text-secondary);
  font-size: 13px;
}

.script-config-header {
  margin-bottom: 10px;
}

.section-desc {
  color: var(--apple-text-tertiary);
  font-size: 13px;
  margin: 0 0 12px 0;
}
</style>
