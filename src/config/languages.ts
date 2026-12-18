/**
 * 语言选项：ISO 639-1 全量 + 中文/繁体
 * 名称用 Intl.DisplayNames 动态生成（中文名 + 本地名）
 */
const CODES = [
  'aa','ab','ae','af','ak','am','an','ar','as','av','ay','az','ba','be','bg','bh','bi','bm','bn','bo',
  'br','bs','ca','ce','ch','co','cr','cs','cu','cv','cy','da','de','dv','dz','ee','el','en','eo','es',
  'et','eu','fa','ff','fi','fj','fo','fr','fy','ga','gd','gl','gn','gu','gv','ha','he','hi','ho','hr',
  'ht','hu','hy','hz','ia','id','ie','ig','ii','ik','io','is','it','iu','ja','jv','ka','kg','ki','kj',
  'kk','kl','km','kn','ko','kr','ks','ku','kv','kw','ky','la','lb','lg','li','ln','lo','lt','lu','lv',
  'mg','mh','mi','mk','ml','mn','mr','ms','mt','my','na','nb','nd','ne','ng','nl','nn','no','nr','nv',
  'ny','oc','oj','om','or','os','pa','pi','pl','ps','pt','qu','rm','rn','ro','ru','rw','sa','sc','sd',
  'se','sg','si','sk','sl','sm','sn','so','sq','sr','ss','st','su','sv','sw','ta','te','tg','th','ti',
  'tk','tl','tn','to','tr','ts','tt','tw','ty','ug','uk','ur','uz','ve','vi','vo','wa','wo','xh','yi',
  'yo','za','zh','zh-Hant','zu'
]

export interface LanguageOption {
  code: string
  label: string
}

let cache: LanguageOption[] | null = null

export function getLanguages(): LanguageOption[] {
  if (cache) return cache
  let zhNames: Intl.DisplayNames | null = null
  try {
    zhNames = new Intl.DisplayNames(['zh-CN'], { type: 'language' })
  } catch {
    zhNames = null
  }

  const list: LanguageOption[] = [{ code: 'auto', label: '跟随系统 / Auto' }]
  CODES.forEach((code) => {
    let zh = code
    let native = ''
    try {
      zh = (zhNames && zhNames.of(code)) || code
    } catch {
      zh = code
    }
    try {
      native = new Intl.DisplayNames([code], { type: 'language' }).of(code) || ''
    } catch {
      native = ''
    }
    const label = native && native !== zh ? zh + '（' + native + '）' : zh
    list.push({ code, label })
  })

  cache = list
  return list
}
