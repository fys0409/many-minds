import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import 'element-plus/dist/index.css'
import App from './App.vue'
import router from './router'
import { startI18n } from './i18n'

const app = createApp(App)
const pinia = createPinia()

// 注册所有Element Plus图标
Object.entries(ElementPlusIconsVue).forEach(([key, component]) => {
  app.component(key, component)
})

app.use(pinia)
app.use(router)
app.use(ElementPlus, {
  // Element Plus 配置
  size: 'default',
  zIndex: 3000
})

app.mount('#app')
startI18n()
