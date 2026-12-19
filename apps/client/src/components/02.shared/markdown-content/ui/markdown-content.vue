<!-- eslint-disable e18e/prefer-static-regex -->
<script setup lang="ts">
import renderMathInElement from 'katex/contrib/auto-render'
import mermaid from 'mermaid'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { KitBtn } from '~/components/01.kit'
import { PageLoader } from '~/components/02.shared/page-loader'
import { ThemesVariant, useChangeTheme } from '~/shared/composables/use-change-theme'
import { useVaultStore } from '~/shared/store/vault.store'
import { usePluginStore } from '../../plugins'
import { useArticleTools } from '../composables/use-article-tools'
import { useTextDetection } from '../composables/use-text-detection'
import { createMarkdownRenderer } from '../lib'
import ExampleEditor from './example-editor.vue'
import InteractiveTooltip from './interactive-tooltip.vue'

interface Props {
  content: string
  imageBasePath: string
  vault?: string
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'ready'): void }>()

const { resolvedTheme: theme } = useChangeTheme()
const vaultStore = useVaultStore()
const pluginStore = usePluginStore()
const { getWordFromEvent } = useTextDetection()

const router = useRouter()

const renderedContent = ref<string>('')
const { t } = useI18n()
const { decorate, editor, enlarged, enlarge, canvas, zoom, percent, saveDiagram } = useArticleTools()
function setCanvas(el: unknown) {
  canvas.value = el instanceof HTMLElement ? el : undefined
}

const dialog = ref<HTMLDialogElement>()
let pinchDistance = 0
let pinchZoom = 100
function pinch(event: TouchEvent) {
  if (event.touches.length !== 2)
    return
  const [a, b] = event.touches
  const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  if (event.type === 'touchstart') {
    pinchZoom = zoom.value
    pinchDistance = distance
  }
  else if (pinchDistance) {
    event.preventDefault()
    zoom.value = Math.max(25, Math.min(500, Math.round(pinchZoom * distance / pinchDistance)))
  }
}
watch(enlarged, async (el) => {
  await nextTick()
  if (el)
    dialog.value?.showModal()
})
const isLoading = ref<boolean>(true)
const tooltipRef = ref<InstanceType<typeof InteractiveTooltip> | null>(null)
const markdownBodyRef = ref<HTMLElement | null>(null)

const shikiTheme = computed(() => {
  return theme.value === ThemesVariant.Light ? 'catppuccin-latte' : 'catppuccin-mocha'
})

function applyMermaidTheme() {
  mermaid.initialize({
    startOnLoad: false,
    theme: theme.value === ThemesVariant.Light ? 'default' : 'dark',
    securityLevel: 'loose',
    fontFamily: '\'Inter\', \'Maple Mono CN\', sans-serif',
  })
}

async function postProcessMarkdown(body: HTMLElement) {
  try {
    renderMathInElement(body, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
        { left: '\\[', right: '\\]', display: true },
      ],
      throwOnError: false,
    })
  }
  catch (e) {
    console.warn('KaTeX auto-render failed', e)
  }

  try {
    const mermaidNodes = body.querySelectorAll('.mermaid')
    if (mermaidNodes.length > 0) {
      applyMermaidTheme()
      await mermaid.run({
        nodes: Array.from(mermaidNodes) as HTMLElement[],
        suppressErrors: true,
      })
    }
  }
  catch (e) {
    console.warn('Mermaid rendering failed', e)
  }

  const d2Images = body.querySelectorAll('img.d2-diagram') as NodeListOf<HTMLImageElement>
  d2Images.forEach((img) => {
    img.onerror = () => {
      const raw = img.getAttribute('data-raw')
      if (raw && img.parentElement) {
        img.parentElement.innerHTML = `
          <div class="callout" style="--callout-color: 229, 57, 53; text-align: left;">
            <div class="callout-title">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="callout-title-icon" style="margin-right: 6px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
              Ошибка генерации D2 (kroki.io недоступен)
            </div>
            <div class="callout-content">
              <pre style="background: var(--bg-tertiary-color); padding: 1rem; border-radius: 8px; overflow-x: auto; font-size: 0.85rem;"><code>${raw}</code></pre>
            </div>
          </div>`
      }
    }
  })

  // Резолв картинок из Vault
  if (props.vault) {
    for (const link of body.querySelectorAll<HTMLAnchorElement>('a[href^="attachment/"]')) {
      const file = decodeURIComponent(link.getAttribute('href')!.slice(11))
      if (file.endsWith('.pdf') && !file.split('/').includes('..')) {
        link.href = await vaultStore.resolveMediaUrl(props.vault, `content/${props.vault}/${file}`)
        link.target = '_blank'
        link.rel = 'noopener'
      }
    }
    const images = body.querySelectorAll('img[data-src]') as NodeListOf<HTMLImageElement>
    for (const img of images) {
      const originalSrc = img.getAttribute('data-src')

      if (originalSrc && !originalSrc.startsWith('http') && !originalSrc.startsWith('data:')) {
        const decodedSrc = decodeURIComponent(originalSrc)
        const mediaPath = decodedSrc.startsWith('images/') || decodedSrc.startsWith('/images/')
          ? decodedSrc.replace(/^\//, '')
          : `content/${props.vault}/${decodedSrc}`

        img.src = await vaultStore.resolveMediaUrl(props.vault, mediaPath)
      }
      else if (originalSrc) {
        img.src = originalSrc
      }
    }
  }
}

watch([() => props.content, shikiTheme], async ([content, color], _, onCleanup) => {
  let cancelled = false
  onCleanup(() => {
    cancelled = true
  })
  const source = content.replace(/^---\r?\n[\s\S]*?\n---\s*/, '')
  editor.value = undefined
  enlarged.value = undefined
  let html: string
  try {
    const md = await createMarkdownRenderer({ source, imageBasePath: props.imageBasePath, shikiTheme: color })
    html = md.render(source).replace(/<img([^>]*)src="([^"]*)"/g, '<img$1data-src="$2"')
  }
  catch (error) {
    console.warn('Markdown rendering failed', error)
    const pre = document.createElement('pre')
    pre.textContent = source
    html = pre.outerHTML
  }
  if (cancelled)
    return
  renderedContent.value = html
  isLoading.value = false
  await nextTick()
  const body = markdownBodyRef.value
  if (!body || cancelled)
    return
  try {
    await postProcessMarkdown(body)
  }
  catch (error) {
    console.warn('Markdown post-processing failed', error)
  }
  if (!cancelled) {
    decorate(body)
    emit('ready')
  }
}, { immediate: true })

function handleSelection(event: MouseEvent) {
  const selection = window.getSelection()
  const selectedText = selection?.toString().trim()

  if (!selectedText) {
    return
  }

  const matchedComponents: any[] = []

  for (const interceptor of pluginStore.textInterceptors) {
    const isValid = interceptor.isValidText
      ? interceptor.isValidText(selectedText)
      : selectedText.split('').some(interceptor.isValidChar)

    if (isValid) {
      matchedComponents.push(interceptor.tooltipComponent)
    }
  }

  if (matchedComponents.length > 0) {
    tooltipRef.value?.open(event.clientX, event.clientY, selectedText, matchedComponents)
  }
}

function handleContentClick(event: MouseEvent) {
  const target = event.target as HTMLElement
  if (target.closest('button, input, summary'))
    return
  const diagram = target.closest<HTMLElement>('.mermaid')
  if (diagram) {
    enlarge(diagram)
    return
  }

  const selection = window.getSelection()
  if (selection && selection.toString().trim().length > 0) {
    return
  }

  const matchedComponents: any[] = []
  let detectedWord = ''

  for (const interceptor of pluginStore.textInterceptors) {
    const word = getWordFromEvent(event, interceptor.isValidChar)
    if (word) {
      matchedComponents.push(interceptor.tooltipComponent)
      if (word.length > detectedWord.length) {
        detectedWord = word
      }
    }
  }

  if (matchedComponents.length > 0 && detectedWord) {
    tooltipRef.value?.open(event.clientX, event.clientY, detectedWord, matchedComponents)
    event.preventDefault()
    event.stopPropagation()
    return
  }

  tooltipRef.value?.close()

  const link = target.closest('a')
  if (link && link.getAttribute('href')?.startsWith('/')) {
    event.preventDefault()
    const href = link.getAttribute('href')
    if (href) {
      router.push(href)
    }
    return
  }

  if (target instanceof HTMLImageElement)
    enlarge(target)
}
</script>

<template>
  <div class="markdown-wrapper">
    <InteractiveTooltip ref="tooltipRef" />

    <PageLoader v-if="isLoading" />
    <div
      v-else
      :key="shikiTheme + content"
      ref="markdownBodyRef"
      class="markdown-body"
      @click="handleContentClick"
      @mouseup="handleSelection"
      v-html="renderedContent"
    />
    <ExampleEditor v-if="editor" v-bind="editor" @close="editor = undefined" />
    <Teleport to="body">
      <dialog v-if="enlarged" ref="dialog" class="reading-dialog" :aria-label="t('reader.expand')" @close="enlarged = undefined">
        <div class="zoom-tools">
          <KitBtn variant="text" icon="mdi:minus" :aria-label="t('reader.out')" :disabled="zoom <= 25" @click="zoom -= 25" />
          <KitBtn variant="text" @click="zoom = 100">
            {{ percent }}
          </KitBtn>
          <KitBtn variant="text" icon="mdi:plus" :aria-label="t('reader.in')" :disabled="zoom >= 500" @click="zoom += 25" />
          <KitBtn v-if="enlarged.matches('.mermaid')" variant="text" @click="saveDiagram">
            SVG
          </KitBtn>
          <KitBtn variant="text" icon="mdi:close" :aria-label="t('reader.close')" @click="dialog?.close()" />
        </div>
        <div class="zoom-area" @touchstart="pinch" @touchmove="pinch">
          <div :ref="setCanvas" class="zoom-canvas" />
        </div>
      </dialog>
    </Teleport>
  </div>
</template>

<style lang="scss">
@keyframes markdown-appear {
  from {
    opacity: 0;
    transform: translateY(15px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.markdown-body {
  animation: markdown-appear 0.4s cubic-bezier(0.25, 1, 0.5, 1) forwards;
  line-height: 1.7;
  font-family: 'Inter', system-ui, sans-serif;
  overflow-wrap: anywhere;
  > :is(p, ul, ol, blockquote, details) {
    max-width: 76ch;
  }
  :is(h2, h3) {
    scroll-margin-top: 70px;
  }
  h1:first-child {
    margin-top: 0.65rem;
  }
  pre,
  pre code {
    font:
      0.91rem/1.65 'Maple Mono CN',
      monospace;
  }
  details:not(.callout) {
    padding: 10px 14px;
    background: var(--bg-secondary-color);
    border-radius: 8px;
    margin: 8px 0;
    summary {
      cursor: pointer;
      font-weight: 600;
    }
    &[open] summary {
      margin-bottom: 10px;
    }
    &.learned summary::after {
      content: ' ✓';
      color: var(--fg-accent-color);
    }
    > button {
      display: block;
      margin-top: 8px;
    }
  }
  .study-task {
    list-style: none;
    input {
      accent-color: var(--fg-accent-color);
      width: 17px;
      height: 17px;
      margin: 0 8px 0 -25px;
      vertical-align: middle;
    }
    &:has(input:checked) {
      color: var(--fg-muted-color);
    }
  }
  .study-summary,
  .example-tools {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 0.85rem;
    color: var(--fg-secondary-color);
    padding: 7px 10px;
    background: var(--bg-secondary-color);
    progress {
      flex: 1;
      min-width: 60px;
      accent-color: var(--fg-accent-color);
    }
    span {
      margin-right: auto;
    }
  }
  .study-summary {
    border-radius: 10px;
    margin-bottom: 16px;
  }
  .expand-block,
  .example-tools button,
  .study-summary button,
  .self-test button {
    background: transparent;
    border: 0;
    color: var(--fg-primary-color);
    cursor: pointer;
    font: inherit;
    padding: 6px;
    border-radius: 6px;
    &:hover,
    &[aria-pressed='true'] {
      background: var(--bg-hover-color);
      color: var(--fg-accent-color);
    }
  }
  .expand-block {
    display: block;
    margin: 12px 0 0 auto;
    font-size: 0.82rem;
  }
  .expand-block + :is(.table-container, .mermaid) {
    margin-top: 4px;
  }
  .code-example {
    margin: 18px 0;
    border-radius: 10px;
    border: 1px solid var(--border-secondary-color);
    overflow: hidden;
    pre {
      margin: 0;
      border-radius: 0;
    }
    &.wrapped pre,
    &.wrapped code {
      width: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  }
  color: var(--fg-primary-color);
  font-size: 1.05rem;

  h1,
  h2,
  h3,
  h4,
  h5,
  h6 {
    margin-top: 2rem;
    margin-bottom: 1rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--fg-primary-color);

    a {
      border-bottom: none;
      &:hover {
        background-color: transparent;
        border-bottom-color: transparent;
      }
    }
  }
  h1 {
    font-size: 2rem;
    border-bottom: 1px solid var(--border-secondary-color);
    padding-bottom: 0.5rem;
  }
  h2 {
    font-size: 1.5rem;
    border: none;
    border-left: 4px solid var(--fg-accent-color);
    background: linear-gradient(90deg, rgba(var(--bg-accent-color-rgb), 0.5) 0%, transparent 100%);
    padding: 0.5rem 1rem;
    border-radius: 0 8px 8px 0;
  }
  h3 {
    font-size: 1.25rem;
    border: none;
    border-bottom: 2px solid var(--border-secondary-color);
    padding-bottom: 0.3rem;
    width: fit-content;
    padding-right: 20px;
  }
  p {
    margin-bottom: 1.2rem;
  }
  p + ul {
    padding-top: 0;
  }
  strong {
    color: var(--fg-primary-color);
    font-weight: 700;
  }
  a {
    color: var(--fg-accent-color);
    font-weight: 500;
    text-decoration: none;
    border-bottom: 1px solid rgba(var(--fg-accent-color-rgb), 0.4);
    transition: all 0.2s ease-in-out;
    &:hover {
      background-color: rgba(var(--fg-accent-color-rgb), 0.1);
      border-bottom-color: var(--fg-accent-color);
    }
  }
  em {
    color: var(--fg-accent-color);
    font-style: italic;
  }
  code:not(pre > code) {
    background-color: rgba(var(--fg-accent-color-rgb), 0.1);
    border: 1px solid rgba(var(--fg-accent-color-rgb), 0.2);
    color: var(--fg-accent-color);
    padding: 0.1em 0.4em;
    margin: 0 0.1em;
    font-size: 0.9em;
    border-radius: 6px;
    font-family: 'Maple Mono CN', 'JetBrains Mono', monospace;
    font-weight: 600;
    vertical-align: baseline;
    display: inline-block;
  }
  .shiki {
    padding: 10px;
    border-radius: 8px;
    overflow-x: auto;
    max-width: 100%;

    code {
      display: block;
      width: max-content;
      min-width: 100%;
    }
  }
  pre:not(.shiki) {
    background: var(--bg-tertiary-color);
    padding: 1rem;
    border-radius: 8px;
    overflow-x: auto;
    code {
      font-family: 'Maple Mono CN', 'JetBrains Mono', monospace;
      background: transparent;
      padding: 0;
      color: inherit;
      border: none;
    }
  }
  ul,
  ol {
    padding-left: 1.5rem;
    margin-bottom: 1.5rem;
    > li {
      ul {
        margin: 0;
      }
    }
  }
  ul > li {
    list-style-type: disc;
    margin-bottom: 0.5rem;
    &::marker {
      color: var(--fg-accent-color);
    }
  }
  blockquote {
    border-left: 4px solid var(--fg-accent-color);
    background-color: var(--bg-secondary-color);
    padding: 1rem 1.5rem;
    border-radius: 0 8px 8px 0;
    margin: 1.5rem 0;
    font-style: italic;
    color: var(--fg-secondary-color);
    p {
      margin: 0;
    }
  }
  img {
    border-radius: 8px;
    max-width: 100%;
    height: auto;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    margin: 1rem 0;
  }
  .table-container {
    display: block;
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    margin: 2rem 0;
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--border-secondary-color);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.95rem;
  }
  th {
    background-color: var(--bg-tertiary-color);
    text-align: left;
    padding: 12px 16px;
    font-weight: 600;
    border-bottom: 2px solid var(--border-secondary-color);
  }
  td {
    padding: 12px 16px;
    border-bottom: 1px solid var(--border-secondary-color);
  }
  tr:last-child td {
    border-bottom: none;
  }
  tr:hover td {
    background-color: var(--bg-hover-color);
  }

  /* Callouts */
  --co-bg-opacity: 0.08;
  --co-border-width: 4px;
  --co-radius: 8px;
  --co-note: 68, 138, 255;
  --co-info: 68, 138, 255;
  --co-tip: 0, 191, 165;
  --co-success: 76, 175, 80;
  --co-warning: 255, 152, 0;
  --co-danger: 229, 57, 53;
  --co-quote: 158, 158, 158;

  .callout {
    margin: 1.5rem 0;
    border-radius: var(--co-radius);
    background-color: rgba(var(--callout-color), var(--co-bg-opacity));
    border-left: var(--co-border-width) solid rgb(var(--callout-color));
    overflow: hidden;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.03);
    --callout-color: var(--co-note);
  }
  .callout-title {
    padding: 12px 16px;
    display: flex;
    align-items: center;
    gap: 12px;
    font-weight: 600;
    color: rgb(var(--callout-color));
    background-color: rgba(var(--callout-color), 0.12);
    font-size: 1rem;
    border-bottom: 1px solid rgba(var(--callout-color), 0.1);
  }
  .callout-content {
    padding: 16px;
    p:empty {
      display: none;
    }
    p:has(br:only-child) {
      display: none;
    }
    p {
      margin: 8px 0;
    }
    p:last-child {
      margin-bottom: 0;
    }
    p:first-child {
      margin-top: 0;
    }
    ul {
      margin: 0;
    }
  }
  .callout-title-icon {
    display: flex;
    align-items: center;
    width: 20px;
    height: 20px;
    fill: currentColor;
    flex-shrink: 0;
  }

  .callout {
    --callout-color: var(--co-note);
    margin: 1.5rem 0;
    border-radius: var(--co-radius);
    background-color: rgba(var(--callout-color), var(--co-bg-opacity));
    border-left: var(--co-border-width) solid rgb(var(--callout-color));
    border-top: 1px solid rgba(var(--callout-color), 0.15);
    border-right: 1px solid rgba(var(--callout-color), 0.15);
    border-bottom: 1px solid rgba(var(--callout-color), 0.15);
    overflow: hidden;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.03);

    &[data-callout='abstract'],
    &[data-callout='summary'],
    &[data-callout='tldr'] {
      --callout-color: var(--co-tip);
    }
    &[data-callout='info'] {
      --callout-color: var(--co-info);
    }
    &[data-callout='todo'] {
      --callout-color: var(--co-note);
    }
    &[data-callout='tip'],
    &[data-callout='hint'],
    &[data-callout='important'] {
      --callout-color: var(--co-tip);
    }
    &[data-callout='success'],
    &[data-callout='check'],
    &[data-callout='done'] {
      --callout-color: var(--co-success);
    }
    &[data-callout='question'],
    &[data-callout='help'],
    &[data-callout='faq'] {
      --callout-color: var(--co-warning);
    }
    &[data-callout='warning'],
    &[data-callout='caution'],
    &[data-callout='attention'] {
      --callout-color: var(--co-warning);
    }
    &[data-callout='failure'],
    &[data-callout='fail'],
    &[data-callout='missing'],
    &[data-callout='danger'],
    &[data-callout='error'] {
      --callout-color: var(--co-danger);
    }
    &[data-callout='bug'] {
      --callout-color: var(--co-danger);
    }
    &[data-callout='example'] {
      --callout-color: 124, 77, 255;
    }
    &[data-callout='quote'],
    &[data-callout='cite'] {
      --callout-color: var(--co-quote);
    }
  }

  details.callout {
    & > summary.callout-title {
      cursor: pointer;
      list-style: none;

      &::-webkit-details-marker {
        display: none;
      }
    }

    .callout-fold {
      margin-left: auto;
      transform: rotate(0deg);
      transition: transform 0.2s;
      opacity: 0.7;
    }

    &[open] .callout-fold {
      transform: rotate(90deg);
    }
  }

  .mermaid {
    cursor: zoom-in;
    display: flex;
    justify-content: center;
    background: var(--bg-tertiary-color);
    padding: 1rem;
    border-radius: 8px;
    margin: 1.5rem 0;
    overflow-x: auto;

    svg {
      max-width: 100%;
      height: auto;
    }
  }

  .katex {
    font-size: 1.05em;
    max-width: 100%;
  }

  .katex-display {
    overflow-x: auto;
    overflow-y: hidden;
    padding: 0.5rem 0;
    margin: 1rem 0;
    max-width: 100%;
    scrollbar-width: thin;
  }

  p.katex-block {
    margin: 1rem 0;
    overflow-x: auto;
    overflow-y: hidden;
    max-width: 100%;
  }
}

.reading-dialog {
  width: 100vw;
  height: 100dvh;
  max-width: none;
  max-height: none;
  border: none;
  padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
  background: var(--bg-primary-color);
  color: var(--fg-primary-color);
  &[open] {
    display: flex;
    flex-direction: column;
  }
  .zoom-tools {
    display: flex;
    justify-content: center;
    gap: 6px;
    padding: 8px;
  }
  .zoom-area {
    touch-action: pan-x pan-y;
    flex: 1;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .zoom-canvas {
    width: v-bind(percent);
    padding: 10px;
    img {
      display: block;
      width: 100%;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      padding: 12px;
      border: 1px solid var(--border-secondary-color);
    }
  }
}
</style>
