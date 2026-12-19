import { useLocalStorage } from '@vueuse/core'
import { useI18n } from 'vue-i18n'

function button(title: string, handler: () => void) {
  const el = document.createElement('button')
  el.type = 'button'
  el.textContent = title
  el.onclick = handler
  return el
}

export function useArticleTools() {
  const { t } = useI18n()
  const route = useRoute()
  const editor = ref<{ code: string, language: string }>()
  const enlarged = shallowRef<HTMLElement>()
  const zoom = ref(100)
  const canvas = ref<HTMLElement>()
  const progress = useLocalStorage<Record<string, boolean>>('wm-study-v1', {})
  const percent = computed(() => `${zoom.value}%`)

  function enlarge(node: HTMLElement) {
    zoom.value = 100
    enlarged.value = node
  }

  watch(canvas, (host) => {
    if (!host || !enlarged.value)
      return
    const node = enlarged.value
    if (node instanceof HTMLImageElement) {
      host.append(node.cloneNode())
      return
    }
    const svg = node.matches('.mermaid') ? node.querySelector('svg') : null
    if (svg) {
      const img = new Image()
      img.alt = t('reader.diagram')
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
      host.append(img)
    }
    else {
      host.append(node.cloneNode(true))
    }
  })

  function saveDiagram() {
    const image = canvas.value?.querySelector('img')
    if (!image)
      return
    const link = document.createElement('a')
    link.href = image.src
    link.download = 'diagram.svg'
    link.click()
  }

  function decorate(body: HTMLElement) {
    const page = decodeURIComponent(route.path)
    for (const example of body.querySelectorAll<HTMLElement>('.code-example')) {
      const lang = example.dataset.language || 'text'
      const code = example.querySelector('pre code')?.textContent ?? ''
      const tools = document.createElement('div')
      tools.className = 'example-tools'
      const label = document.createElement('span')
      label.textContent = lang
      const copy = button(t('reader.copy'), async () => {
        try {
          await navigator.clipboard.writeText(code)
          copy.textContent = t('reader.copied')
        }
        catch {
          copy.textContent = t('reader.failed')
        }
        setTimeout(() => {
          copy.textContent = t('reader.copy')
        }, 1800)
      })
      const wrap = button(t('reader.wrap'), () => {
        wrap.setAttribute('aria-pressed', String(example.classList.toggle('wrapped')))
      })
      tools.append(label, wrap, copy)
      const runnable = lang === 'vue'
        ? /<script[^>]+\bsetup\b/.test(code) && code.includes('<template>')
        : ['js', 'javascript', 'ts', 'typescript'].includes(lang) && !code.includes('<script')
      if (runnable && !/(?:from\s*|import\s*(?:\(\s*)?)['"](?!vue['"])/.test(code)) {
        tools.append(button(t('reader.editor'), () => {
          editor.value = { code, language: lang }
        }))
      }
      example.prepend(tools)
    }
    for (const block of body.querySelectorAll<HTMLElement>('.mermaid, .table-container')) {
      const open = button(t('reader.expand'), () => enlarge(block))
      open.className = 'expand-block'
      block.before(open)
    }
    const items: { el: HTMLElement, key: string, initial: boolean }[] = []
    const seen = new Map<string, number>()
    function register(el: HTMLElement, label: string, initial = false) {
      const index = seen.get(label) ?? 0
      seen.set(label, index + 1)
      const key = JSON.stringify([page, label, index])
      items.push({ el, key, initial })
      return key
    }
    for (const item of body.querySelectorAll<HTMLLIElement>('li')) {
      const text = item.querySelector(':scope > p')?.firstChild ?? item.firstChild
      const match = text?.nodeValue?.match(/^\[([ x])\]\s+/i)
      if (!text || !match)
        continue
      text.nodeValue = text.nodeValue!.slice(match[0].length)
      const label = item.textContent?.trim() || ''
      const key = register(item, label, match[1] !== ' ')
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.checked = progress.value[key] ?? match[1] !== ' '
      box.setAttribute('aria-label', label)
      box.onchange = () => {
        progress.value[key] = box.checked
        refresh()
      }
      item.classList.add('study-task')
      text.parentNode?.insertBefore(box, text)
    }
    for (const answer of body.querySelectorAll<HTMLDetailsElement>('details:not(.callout)')) {
      const title = answer.querySelector('summary')?.textContent?.trim() ?? ''
      if (!/^(?:Ответ|Answer|答案|\d+[.)]\s)/i.test(title))
        continue
      const question = answer.previousElementSibling?.textContent || answer.parentElement?.firstChild?.textContent || ''
      const key = register(answer, `${question.trim()} ${title}`)
      const mark = button('', () => {
        progress.value[key] = !progress.value[key]
        update()
        refresh()
        answer.open = false
      })
      function update() {
        answer.classList.toggle('learned', !!progress.value[key])
        mark.textContent = t(progress.value[key] ? 'reader.again' : 'reader.known')
      }
      update()
      answer.classList.add('self-test')
      answer.append(mark)
    }
    if (!items.length)
      return
    const summary = document.createElement('div')
    summary.className = 'study-summary'
    const count = document.createElement('span')
    const bar = document.createElement('progress')
    bar.max = items.length
    const next = button(t('reader.continue'), () => {
      const missing = items.find(item => !(progress.value[item.key] ?? item.initial))
      const el = missing?.el
      if (el)
        (el.previousElementSibling?.matches('h3') ? el.previousElementSibling : el).scrollIntoView({ block: 'center' })
    })
    function refresh() {
      bar.value = items.filter(item => progress.value[item.key] ?? item.initial).length
      count.textContent = `${t('reader.progress')} ${bar.value} / ${bar.max}`
      next.hidden = bar.value === bar.max
      const detail = { page, done: bar.value, total: bar.max }
      window.dispatchEvent(new CustomEvent('wm:study-progress', { detail }))
    }
    summary.append(count, bar, next)
    body.querySelector('h1')?.after(summary)
    refresh()
  }
  return { decorate, editor, enlarged, enlarge, canvas, zoom, percent, saveDiagram }
}
