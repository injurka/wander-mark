<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useLocalStorage, useResizeObserver } from '@vueuse/core'
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { KitDialog } from '~/components/01.kit'
import { MarkdownContent } from '~/components/02.shared/markdown-content'
import { useContentViewerStore } from '../store'
import BacklinksSection from './backlinks-section.vue'

interface Props {
  content: string
  imageBasePath: string
  vault?: string
}

defineProps<Props>()

const emit = defineEmits<{ (e: 'ready'): void }>()
const store = useContentViewerStore()
const { t, locale } = useI18n()
const isReady = ref(false)

const meta = computed(() => store.activeItem?.meta)

const formattedDate = computed(() => {
  if (!meta.value?.lastModified)
    return ''
  try {
    return new Date(meta.value.lastModified).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }
  catch {
    return ''
  }
})

const route = useRoute()
const article = ref<HTMLElement>()
const active = ref('')
const headings = shallowRef<{ id: string, title: string, sub: boolean, el: HTMLElement }[]>([])
let scroller: HTMLElement | null = null

const tocId = useId()
const minTocWidth = 220
const defaultTocWidth = 280
const preferredTocWidth = useLocalStorage('reader-toc-width', defaultTocWidth)
const articleWidth = shallowRef(0)
const maxTocWidth = computed(() => Math.max(minTocWidth, Math.min(440, Math.floor(articleWidth.value * 0.34))))
const tocWidth = computed(() => limitTocWidth(Number.isFinite(preferredTocWidth.value) ? preferredTocWidth.value : defaultTocWidth))
const tocWidthCss = computed(() => `${tocWidth.value}px`)
const tocDrag = shallowRef<{ pointerId: number, x: number, width: number }>()

let resizeFrame = 0
useResizeObserver(article, ([entry]) => {
  cancelAnimationFrame(resizeFrame)
  const { width } = entry.contentRect
  if (width !== articleWidth.value) {
    // Applying a new limit can reflow the observed article.
    resizeFrame = requestAnimationFrame(() => {
      articleWidth.value = width
    })
  }
})

function limitTocWidth(width: number) {
  return Math.min(maxTocWidth.value, Math.max(minTocWidth, width))
}

function startTocResize(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0)
    return

  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  tocDrag.value = { pointerId: event.pointerId, x: event.clientX, width: tocWidth.value }
}

function moveTocResize(event: PointerEvent) {
  const drag = tocDrag.value
  if (drag?.pointerId === event.pointerId)
    preferredTocWidth.value = limitTocWidth(Math.round(drag.width + drag.x - event.clientX))
}

function endTocResize(event: PointerEvent) {
  if (tocDrag.value?.pointerId === event.pointerId)
    tocDrag.value = undefined
}

function resizeTocWithKeyboard(event: KeyboardEvent) {
  let width = tocWidth.value
  switch (event.key) {
    case 'ArrowLeft':
      width += 16
      break
    case 'ArrowRight':
      width -= 16
      break
    case 'Home':
      width = minTocWidth
      break
    case 'End':
      width = maxTocWidth.value
      break
    default:
      return
  }
  event.preventDefault()
  preferredTocWidth.value = limitTocWidth(width)
}

function trackHeading() {
  const top = (scroller?.getBoundingClientRect().top || 0) + 95
  let id = headings.value[0]?.id
  for (const h of headings.value) {
    if (h.el.getBoundingClientRect().top > top)
      break
    id = h.id
  }
  active.value = id
}

function scrollToHeading() {
  const target = headings.value.find(h => `#${h.id}` === route.hash)
  target?.el.scrollIntoView({ block: 'start' })
}
watch(() => route.hash, scrollToHeading)
onBeforeUnmount(() => {
  cancelAnimationFrame(resizeFrame)
  scroller?.removeEventListener('scroll', trackHeading)
})

function handleReady() {
  const ids = new Set<string>()
  const nodes = article.value?.querySelectorAll<HTMLElement>('.markdown-body > h2, .markdown-body > h3') ?? []
  headings.value = Array.from(nodes, (el) => {
    const title = el.textContent?.trim() || ''
    const slug = title.toLowerCase().replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '') || 'section'
    let id = slug
    for (let i = 2; ids.has(id); i++)
      id = `${slug}-${i}`
    ids.add(id)
    el.id = id
    const anchor = document.createElement('a')
    anchor.href = `#${route.path}#${id}`
    anchor.className = 'section-anchor'
    anchor.textContent = '#'
    anchor.title = t('reader.link')
    el.append(anchor)
    return { id, title, el, sub: el.tagName === 'H3' }
  })
  scroller = article.value?.closest('.content-scrollable') ?? null
  scroller?.addEventListener('scroll', trackHeading, { passive: true })
  nextTick(() => {
    scrollToHeading()
    trackHeading()
  })
  isReady.value = true
  emit('ready')
}

function getMinString(n: number) {
  if (locale.value === 'ru') {
    if (n % 10 === 1 && n % 100 !== 11)
      return 'минута'
    if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100))
      return 'минуты'
    return 'минут'
  }
  else if (locale.value === 'en') {
    return n === 1 ? 'minute' : 'minutes'
  }
  else {
    return '分钟'
  }
}
</script>

<template>
  <div ref="article" class="content-viewer" :class="{ 'focused': store.focusMode, 'has-toc': headings.length > 0, 'resizing-toc': tocDrag }">
    <div class="markdown-body-wrapper">
      <div v-if="meta" class="content-meta">
        <span v-if="meta.level" class="tag">{{ meta.level }}</span>
        <span v-if="meta.status && meta.status !== 'meta'" class="tag" :class="meta.status">{{ meta.status }}</span>
        <span v-if="meta.vue_version">Vue {{ meta.vue_version }}</span>
        <span v-if="meta.verified">{{ t('reader.verified') }} {{ meta.verified }}</span>
        <div v-if="meta.readingTime" class="meta-item" :title="t('contentViewer.readingTime')">
          <Icon icon="mdi:clock-outline" class="meta-icon" />
          <span>{{ meta.readingTime }} {{ getMinString(meta.readingTime) }}</span>
        </div>

        <div v-if="!meta.level && meta.words" class="meta-item" :title="t('contentViewer.wordCount')">
          <Icon icon="mdi:file-document-outline" class="meta-icon" />
          <span>{{ meta.words }} {{ t('contentViewer.words') }}</span>
        </div>

        <div v-if="!meta.verified && formattedDate" class="meta-item" :title="t('contentViewer.lastModified')">
          <Icon icon="mdi:calendar-blank-outline" class="meta-icon" />
          <span>{{ formattedDate }}</span>
        </div>
      </div>

      <button v-if="headings.length" class="show-toc" @click="store.tocOpen = true">
        {{ t('reader.toc') }}
      </button>
      <MarkdownContent
        :content="content"
        :image-base-path="imageBasePath"
        :vault="vault"
        @ready="handleReady"
      />

      <Transition name="content-appear">
        <BacklinksSection v-if="isReady" />
      </Transition>
    </div>
    <aside v-if="headings.length" class="toc-panel">
      <div
        class="toc-divider"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="t('reader.resizeToc')"
        :aria-controls="tocId"
        :aria-valuemin="minTocWidth"
        :aria-valuemax="maxTocWidth"
        :aria-valuenow="tocWidth"
        :title="t('reader.resizeToc')"
        @pointerdown="startTocResize"
        @pointermove="moveTocResize"
        @lostpointercapture="endTocResize"
        @keydown="resizeTocWithKeyboard"
      />
      <nav :id="tocId" class="page-toc" :aria-label="t('reader.toc')">
        <strong>{{ t('reader.toc') }}</strong>
        <div class="toc-links custom-scrollbar">
          <RouterLink v-for="h in headings" :key="h.id" :to="{ hash: `#${h.id}` }" :class="{ sub: h.sub, current: h.id === active }" @click="h.el.scrollIntoView()">
            {{ h.title }}
          </RouterLink>
        </div>
      </nav>
    </aside>
    <KitDialog v-model:visible="store.tocOpen" :title="t('reader.toc')">
      <nav class="page-toc mobile-toc">
        <RouterLink v-for="h in headings" :key="h.id" :to="{ hash: `#${h.id}` }" :class="{ sub: h.sub, current: h.id === active }" @click="store.tocOpen = false; h.el.scrollIntoView()">
          {{ h.title }}
        </RouterLink>
      </nav>
    </KitDialog>
  </div>
</template>

<style lang="scss">
.content-viewer {
  margin: 0 auto;
  width: 1200px;
  max-width: 100%;
  min-width: 0;
  flex-grow: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  container-type: inline-size;
  &.has-toc:not(.focused) {
    width: 100%;
  }
  &.resizing-toc {
    cursor: col-resize;
    user-select: none;
  }
  .markdown-body-wrapper {
    max-width: 930px;
    justify-self: center;
  }
  .tag {
    background: var(--bg-tertiary-color);
    padding: 3px 9px;
    border-radius: 6px;
  }
  .tag.experimental,
  .tag.legacy {
    color: var(--fg-accent-color);
  }
  .show-toc {
    display: none;
  }
  .section-anchor {
    margin-left: 0.5em;
    opacity: 0.35;
  }
  :is(h2, h3):hover .section-anchor {
    opacity: 1;
  }
  &.focused .toc-panel {
    display: none;
  }
}
.toc-panel {
  position: sticky;
  top: 66px;
  width: v-bind(tocWidthCss);
  margin-inline: clamp(16px, 2cqi, 32px) 12px;
  border-inline-start: 1px solid var(--border-secondary-color);
}
.toc-divider {
  position: absolute;
  inset: 0 auto 0 -7px;
  width: 14px;
  z-index: 1;
  cursor: col-resize;
  touch-action: none;
  &::after {
    content: '';
    position: absolute;
    top: 18px;
    left: 5px;
    width: 4px;
    height: 20px;
    border-radius: 2px;
    background: var(--fg-muted-color);
  }
  &:hover::after,
  &:focus-visible::after,
  .resizing-toc &::after {
    background: var(--fg-accent-color);
  }
  &:focus-visible {
    outline: none;
  }
  &:focus-visible::after {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: 2px;
  }
}
.page-toc {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 106px);
  padding: 12px 0 12px 14px;
  font:
    14px/1.45 'Inter',
    system-ui,
    sans-serif;
  strong {
    display: block;
    margin: 0 8px 10px;
  }
  .toc-links {
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
  }
  a {
    display: block;
    padding: 7px 8px;
    text-decoration: none;
    color: var(--fg-secondary-color);
    border-radius: 6px;
    overflow-wrap: anywhere;
    &.sub {
      padding-left: 20px;
      font-size: 0.94em;
    }
    &.current,
    &:hover {
      background: var(--bg-secondary-color);
      color: var(--fg-accent-color);
    }
  }
  &.mobile-toc {
    display: block;
    max-height: 65dvh;
    overflow: auto;
    padding: 0;
  }
}
@container (max-width: 900px) {
  .content-viewer .toc-panel {
    display: none;
  }
  .content-viewer .show-toc {
    display: block;
    background: none;
    color: var(--fg-accent-color);
    border: none;
    text-align: left;
    cursor: pointer;
  }
}

.markdown-wrapper {
  flex-grow: 1;
  min-width: 0;
  width: 100%;
}

.markdown-body-wrapper {
  padding: 20px;
  background-color: var(--bg-primary-color);
  flex-grow: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: 100%;

  @include media-down(md) {
    padding: 14px;
  }
}

.content-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border-secondary-color);
  color: var(--fg-secondary-color);
  font-size: 0.9rem;
  font-family: 'Inter', sans-serif;

  .meta-item {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .meta-icon {
    font-size: 1.1rem;
    color: var(--fg-muted-color);
  }

  @include media-down(md) {
    gap: 12px;
    font-size: 0.8rem;
    margin-bottom: 16px;
    padding-bottom: 8px;
  }
}

.content-appear-enter-active {
  transition:
    opacity 0.4s cubic-bezier(0.25, 1, 0.5, 1),
    transform 0.4s cubic-bezier(0.25, 1, 0.5, 1);
}
.content-appear-enter-from {
  opacity: 0;
  transform: translateY(15px);
}
.content-appear-leave-active {
  transition: opacity 0.2s;
}
.content-appear-leave-to {
  opacity: 0;
}
</style>
