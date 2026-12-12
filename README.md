# ChatAllAI 圆桌版

一个基于 [hqzqaq/chatAllAI2](https://github.com/hqzqaq/chatAllAI2)（MIT）修改的桌面应用：把「多模型并排看回答」改成「多模型像群聊一样圆桌讨论」。

> 本项目与 DeepSeek、OpenAI、Google、Anthropic、月之暗面等公司**没有任何隶属或授权关系**。文中出现的模型名称仅用于指代对应服务，相关商标归各自所有者。

## 它是什么

- 基于 Electron + Vue 3 + TypeScript。
- 用 WebView 打开各家 AI 的网页版，使用你自己的账号登录。
- 所有模型在后台静默运行，界面只保留一个「讨论区」。
- 提问后，模型按「谁先答完谁先说」的顺序发言，后面的模型能看到前面的发言并接话、反驳、补充。
- 每条发言附带该模型的思考过程（网页暴露多少就显示多少，不伪造）。
- 讨论结束后，固定由 ChatGPT 输出五段式最终整合：结论 / 最强反对意见 / 共识与分歧 / 可执行建议 / 不确定项。
- 你可以随时在输入框插话，作为「你」的发言进入时间线。

## 相对上游的主要改动

- 新增圆桌讨论编排（`src/services/RoundtableService.ts`）：抢答收集 → 轮流辩论 → ChatGPT 汇总。
- 新增讨论区界面（`src/components/chat/DiscussionPanel.vue`）：群聊式时间线、思考过程折叠、状态栏、连续发言合并。
- 新增思考过程抓取（`src/utils/GetLLMThinking.ts`）与像素图标（`src/utils/pixelAvatar.ts`）。
- 移除模型卡片界面，模型改为后台隐藏运行，讨论区占满主区域。
- 默认路由改为对话页；添加模型时自动补全 `https://` 并校验域名。
- 移除仓库内的厂商 logo 资源，图标改为按名称生成的像素画。

## 开发

```bash
npm install
npm run dev
```

打包 Windows 便携版：

```bash
npm run build:win
```

## 使用提醒

- 需要各 AI 网站的账号；网页版可能有验证码、风控或地区限制（例如 Claude 在部分地区不可用）。
- 网页自动化可能违反部分平台的服务条款，账号风险由使用者自行承担。
- 本项目不包含任何模型权重，也不代理任何 API。
- 界面里的模型图标为程序生成的像素图案，不使用厂商商标。

## 许可证

MIT。原始版权归 [hqzqaq](https://github.com/hqzqaq) 所有，修改部分版权归本项目作者所有。详见 [LICENSE](./LICENSE)。
