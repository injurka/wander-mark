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
  const enlarged = shallowRef<HTMLElement>()
  const zoom = ref(100)
  const canvas = ref<HTMLElement>()
  const percent = computed(() => `${zoom.value}%`)

  function enlarge(node: HTMLElement) {
    zoom.value = 100
    enlarged.value = node
  }

  const gallery = computed(() => {
    const group = enlarged.value?.closest('.travel-gallery')
    return group ? Array.from(group.querySelectorAll('img')) : []
  })
  const photoNumber = computed(() => gallery.value.findIndex(img => img === enlarged.value) + 1)

  function switchPhoto(offset: number) {
    const photos = gallery.value
    if (photos.length > 1)
      enlarge(photos[(photoNumber.value - 1 + offset + photos.length) % photos.length])
  }

  watch([canvas, enlarged], ([host]) => {
    if (!host || !enlarged.value)
      return
    host.replaceChildren()
    host.parentElement?.scrollTo(0, 0)
    const node = enlarged.value
    if (node instanceof HTMLImageElement) {
      const image = node.cloneNode() as HTMLImageElement
      image.loading = 'eager'
      host.append(image)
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
      example.prepend(tools)
    }
    for (const block of body.querySelectorAll<HTMLElement>('.mermaid, .table-container')) {
      const open = button(t('reader.expand'), () => enlarge(block))
      open.className = 'expand-block'
      block.before(open)
    }
  }

  return { decorate, enlarged, enlarge, canvas, zoom, percent, saveDiagram, gallery, switchPhoto, photoNumber }
}
