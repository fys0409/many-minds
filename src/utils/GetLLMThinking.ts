/**
 * 圆桌讨论：读取各模型"最后一条回答 + 思考过程"的脚本
 * 思考过程按站点选择器尽力抓取，抓不到就返回空字符串（不伪造）
 */
import { resolveScript } from './ScriptResolver'

const answerSelectors: Record<string, string> = {
  kimi: '.segment-content',
  grok: '[data-testid="assistant-message"]',
  deepseek: '.ds-markdown',
  doubao: '[data-target-id="message-box-target-id"]',
  qwen: '.markdown-pc-special-class',
  copilot: '[data-testid="ai-message-body"]',
  glm: '.answer-content-wrap',
  yuanbao: '.agent-chat__list__item__content',
  miromind: '.report-container',
  gemini: 'model-response',
  chatgpt: '[data-message-author-role="assistant"]',
  mimo: '.markdown-prose',
  minimax: '.message-content',
  stepfun: '.max-w-none.text-sm.leading-relaxed.text-foreground',
  'qwen-studio': '.custom-qwen-markdown',
  'gemini-studio': '.text-chunk-host'
}

const thinkingSelectors: Record<string, string[]> = {
  deepseek: ['.ds-think-content', '.ds-think', '[class*="think"]'],
  kimi: ['[class*="think"]', '[class*="reason"]'],
  qwen: ['[class*="think"]', '[class*="reason"]'],
  doubao: ['[class*="think"]', '[class*="reason"]'],
  glm: ['[class*="think"]', '[class*="reason"]'],
  yuanbao: ['[class*="think"]', '[class*="reason"]'],
  gemini: ['model-thoughts', '[class*="thought"]'],
  'gemini-studio': ['[class*="thought"]', '[class*="think"]'],
  chatgpt: ['[class*="thought"]', '[class*="reason"]'],
  grok: ['[class*="think"]', '[class*="reason"]'],
  minimax: ['[class*="think"]'],
  mimo: ['[class*="think"]'],
  miromind: ['[class*="think"]'],
  copilot: ['[class*="think"]'],
  stepfun: ['[class*="think"]'],
  'qwen-studio': ['[class*="think"]']
}

function buildScript(providerId: string): string {
  const answerSel = answerSelectors[providerId] || ''
  const thinkSels = thinkingSelectors[providerId] || []
  return `(() => {
    const pick = (el) => ((el && (el.innerText || el.textContent)) || '').trim();
    const answerNodes = document.querySelectorAll(${JSON.stringify(answerSel)});
    const answerNode = answerNodes.length ? answerNodes[answerNodes.length - 1] : null;
    const answer = pick(answerNode);
    let thinking = '';
    const sels = ${JSON.stringify(thinkSels)};
    for (const sel of sels) {
      const nodes = document.querySelectorAll(sel);
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const node = nodes[i];
        if (answerNode && (node === answerNode || answerNode.contains(node))) continue;
        const t = pick(node);
        if (t.length > 8 && t.length < 4000) { thinking = t.slice(0, 2000); break; }
      }
      if (thinking) break;
    }
    if (!thinking) {
      const all = document.querySelectorAll('div,section,span');
      for (let i = all.length - 1; i >= 0 && i > all.length - 400; i -= 1) {
        const el = all[i];
        const cls = (el.className && el.className.toString ? el.className.toString() : '') + ' ' + (el.id || '');
        if (!/think|reason|thought|思考/i.test(cls)) continue;
        if (answerNode && (el === answerNode || answerNode.contains(el))) continue;
        const t = pick(el);
        if (t.length > 8 && t.length < 4000) { thinking = t.slice(0, 2000); break; }
      }
    }
    return { answer, thinking };
  })()`
}

export function getRoundtableSnapshotScript(providerId: string): string {
  const fallback = answerSelectors[providerId] ? buildScript(providerId) : ''
  return resolveScript(providerId, 'getRoundtableSnapshot', fallback)
}
