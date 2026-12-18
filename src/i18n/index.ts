/**
 * 轻量界面翻译：按语言包替换 DOM 文本与常见属性
 * - 语言包按需动态加载（src/i18n/packs/*.json）
 * - 中文为原文；切回中文时恢复
 * - 跳过模型输出区域，避免翻译回答内容
 */
import { ref } from 'vue'

const PACK_LOADERS = import.meta.glob('./packs/*.json') as Record<string, () => Promise<any>>

const PACK_CODE: Record<string, string> = {
  en: 'en-US',
  ja: 'ja-JP',
  ko: 'ko-KR',
  fr: 'fr-FR',
  de: 'de-DE',
  es: 'es-ES',
  ru: 'ru-RU',
  ar: 'ar-SA',
  pt: 'pt-BR'
}

export const currentLocale = ref(localStorage.getItem('chatallai_locale') || 'zh-CN')

let pack: Record<string, string> = {}
let observer: MutationObserver | null = null
const textOriginals = new Map<Text, string>()
const attrOriginals = new Map<Element, Record<string, string>>()
const ATTRS = ['placeholder', 'title', 'label', 'alt', 'aria-label']

function shouldSkip(node: Node): boolean {
  let el: Element | null = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  while (el) {
    const cls = typeof el.className === 'string' ? el.className : ''
    if (cls.includes('rt-text') || cls.includes('rt-think-body')) return true
    const tag = el.tagName ? el.tagName.toLowerCase() : ''
    if (tag === 'textarea' || tag === 'input') return true
    el = el.parentElement
  }
  return false
}

function translateTextNode(node: Text): void {
  if (shouldSkip(node)) return
  const raw = node.nodeValue || ''
  const trimmed = raw.trim()
  if (!trimmed) return
  const translated = pack[trimmed]
  if (!translated) return
  if (!textOriginals.has(node)) textOriginals.set(node, raw)
  const lead = raw.match(/^\s*/)?.[0] || ''
  const tail = raw.match(/\s*$/)?.[0] || ''
  node.nodeValue = lead + translated + tail
}

function translateElementAttrs(el: Element): void {
  if (shouldSkip(el)) return
  let store = attrOriginals.get(el)
  ATTRS.forEach((name) => {
    const value = el.getAttribute(name)
    if (!value) return
    const translated = pack[value.trim()]
    if (!translated) return
    if (!store) { store = {}; attrOriginals.set(el, store) }
    if (!(name in store)) store[name] = value
    el.setAttribute(name, translated)
  })
}

function walk(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) { translateTextNode(root as Text); return }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return
  if (root.nodeType === Node.ELEMENT_NODE) translateElementAttrs(root as Element)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let current = walker.nextNode()
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) translateTextNode(current as Text)
    else translateElementAttrs(current as Element)
    current = walker.nextNode()
  }
}

function restoreAll(): void {
  textOriginals.forEach((value, node) => { node.nodeValue = value })
  attrOriginals.forEach((store, el) => {
    Object.keys(store).forEach((name) => el.setAttribute(name, store[name]))
  })
  textOriginals.clear()
  attrOriginals.clear()
}

export async function setLocale(locale: string): Promise<{ ok: boolean; error?: string }> {
  const normalized = locale || 'zh-CN'
  if (normalized === 'zh-CN' || normalized === 'auto') {
    restoreAll()
    pack = {}
    localStorage.setItem('chatallai_locale', normalized)
    currentLocale.value = normalized
    return { ok: true }
  }

  const code = PACK_CODE[normalized] || normalized
  const loader = PACK_LOADERS['./packs/' + code + '.json']
  if (!loader) {
    return { ok: false, error: '该语言的翻译包暂未提供' }
  }

  try {
    const mod = await loader()
    const data = (mod && (mod.default || mod)) as Record<string, string>
    restoreAll()
    pack = data || {}
    currentLocale.value = normalized
    localStorage.setItem('chatallai_locale', normalized)
    walk(document.body)
    if (!observer) {
      observer = new MutationObserver((mutations) => {
        mutations.forEach((m) => {
          if (m.type === 'childList') {
            m.addedNodes.forEach((n) => walk(n))
          } else if (m.type === 'characterData' && m.target) {
            translateTextNode(m.target as Text)
          }
        })
      })
      observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    }
    return { ok: true }
  } catch (e: any) {
    return { ok: false, error: '语言包加载失败：' + (e?.message || e) }
  }
}

export function startI18n(): void {
  const saved = localStorage.getItem('chatallai_locale') || 'zh-CN'
  if (saved === 'zh-CN' || saved === 'auto') return
  setTimeout(() => { void setLocale(saved) }, 300)
}
