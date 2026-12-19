<script lang="ts" setup>
import type { ContentNavItem } from '~/components/05.modules/content-viewer'
import { Icon } from '@iconify/vue'
import { useSwipe } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { KitBtn, KitInput } from '~/components/01.kit'
import { PluginSlot } from '~/components/02.shared/plugins'
import { AppRoutePaths } from '~/shared/constants/routes'
import { findPathBySysname } from '../lib/navigation'
import NavigationTree from './navigation-tree.vue'

interface Props {
  items: ContentNavItem[] | null
  menu: boolean
}

const props = defineProps<Props>()
const emit = defineEmits(['update:menu'])
const menu = defineModel<boolean>('menu', { required: true })
const router = useRouter()
const { t } = useI18n()

const sidebarRef = ref<HTMLElement | null>(null)
const sidebarWidth = useLocalStorage('reader-sidebar-width', 300)
const resizing = ref(false)
const searchQuery = ref('')

const params = useTypedRouteParams()

useSwipe(sidebarRef, {
  passive: true,
  onSwipeEnd: (_, direction) => {
    if (props.menu && direction === 'left') {
      emit('update:menu', false)
    }
  },
})

async function selectItem(item: ContentNavItem) {
  const path = findPathBySysname(props.items || [], item.sysname)
  if (path) {
    if (window.innerWidth < 768) {
      menu.value = false
    }
    await router.push(`/${params.value.vault}/${path.join('/')}`)
  }
}

function startResize(e: MouseEvent) {
  e.preventDefault()
  resizing.value = true
  document.addEventListener('mousemove', handleMouseMove)
  document.addEventListener('mouseup', stopResize)
  document.body.style.cursor = 'col-resize'
}

function handleMouseMove(e: MouseEvent) {
  if (!resizing.value)
    return
  sidebarWidth.value = Math.max(250, Math.min(600, e.clientX))
}

onBeforeUnmount(stopResize)

function stopResize() {
  resizing.value = false
  document.removeEventListener('mousemove', handleMouseMove)
  document.removeEventListener('mouseup', stopResize)
  document.body.style.cursor = ''
}
</script>

<template>
  <Transition name="fade">
    <div
      v-if="menu"
      class="sidebar-scrim"
      @click="menu = false"
    />
  </Transition>

  <aside
    ref="sidebarRef"
    class="sidebar-wrapper"
    :class="{ 'is-closed': !menu }"
    :style="{ width: menu ? `${sidebarWidth}px` : '0px' }"
  >
    <div class="sidebar-inner-container">
      <div class="sidebar-inner">
        <div class="sidebar-header">
          <KitBtn
            variant="text"
            size="sm"
            icon="mdi:arrow-left"
            class="mobile-close-btn"
            @click="menu = false"
          />

          <KitInput
            v-model="searchQuery"
            variant="solo"
            :placeholder="t('sidebar.search')"
            rounded
          />
        </div>

        <div class="sidebar-content custom-scrollbar">
          <NavigationTree
            v-if="items"
            :items="items"
            :search-query="searchQuery"
            @select="selectItem"
          />
        </div>

        <PluginSlot name="sidebar-bottom" />
        <div class="sidebar-footer">
          <button class="home-link" :title="t('sidebar.vaultHome')" @click="router.push(`/${params.vault}`)">
            <Icon icon="mdi:book-open-page-variant-outline" class="home-icon" />
            <span class="home-link-label">{{ t('sidebar.vaultHome') }}</span>
          </button>
          <button class="home-link" :title="t('sidebar.allVaults')" @click="router.push(AppRoutePaths.Root)">
            <Icon icon="mdi:home-outline" class="home-icon" />
            <span class="home-link-label">{{ t('sidebar.allVaults') }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Ресайзер -->
    <div
      v-show="menu"
      class="resizer"
      :class="{ resizing }"
      @mousedown="startResize"
    />
  </aside>
</template>

<style lang="scss" scoped>
.sidebar-wrapper {
  position: relative;
  height: 100%;
  background-color: var(--bg-secondary-color);
  border-right: 1px solid var(--border-secondary-color);
  flex-shrink: 0;
  will-change: width;
  z-index: 20;
  transition: width 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &.is-closed {
    overflow: hidden;
    border: none;
  }

  @include media-down(md) {
    position: fixed;
    top: 0;
    left: 0;
    height: 100dvh;
    z-index: 9999;
    border-right: none;

    width: 100% !important;
    max-width: 100vw;

    &.is-closed {
      width: 0 !important;
    }
  }
}

.sidebar-inner-container {
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.sidebar-inner {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  overflow: hidden;
  min-width: 250px;
  font-size: 1rem;

  @include media-down(md) {
    width: 100vw;
    font-size: 1.5rem;
  }
}

.sidebar-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: calc(8px + env(safe-area-inset-top, 0px));
  padding-right: calc(8px + env(safe-area-inset-right, 0px));
  padding-bottom: 8px;
  padding-left: calc(8px + env(safe-area-inset-left, 0px));
  border-bottom: 1px solid var(--border-secondary-color);
  height: calc(50px + env(safe-area-inset-top, 0px));
  box-sizing: border-box;
  flex-shrink: 0;

  @include media-down(md) {
    :deep(input) {
      font-size: 1.1rem !important;
    }
  }
}

.sidebar-content {
  flex: 1;
  overflow-y: auto;
  padding: 8px 0;
}

.sidebar-footer {
  padding: 6px 8px;
  border-top: 1px solid var(--border-secondary-color);
  flex-shrink: 0;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4px;
  box-sizing: border-box;

  @include media-down(md) {
    padding-bottom: calc(6px + env(safe-area-inset-bottom, 0px));
    padding-left: calc(8px + env(safe-area-inset-left, 0px));
    padding-right: calc(8px + env(safe-area-inset-right, 0px));
  }
}

.home-link {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  padding: 6px 8px;
  border: none;
  background: transparent;
  color: var(--fg-muted-color);
  font-size: 0.8rem;
  font-weight: 500;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s ease-in-out;
  white-space: nowrap;
  overflow: hidden;

  .home-icon {
    font-size: 1rem;
    opacity: 0.75;
    flex-shrink: 0;
  }

  .home-link-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    color: var(--fg-primary-color);
    background-color: var(--bg-hover-color);

    .home-icon {
      opacity: 1;
      color: var(--fg-accent-color);
    }
  }
}

.resizer {
  position: absolute;
  top: 0;
  right: -3px;
  width: 6px;
  height: 100%;
  cursor: col-resize;
  z-index: 30;
  opacity: 0;
  transition: opacity 0.2s;

  &:hover,
  &.resizing {
    opacity: 1;
    background-color: var(--fg-accent-color);
  }

  @include media-down(md) {
    display: none !important;
  }
}

.sidebar-scrim {
  display: none;
  position: fixed;
  inset: 0;
  background-color: rgba(0, 0, 0, 0.5);
  z-index: 9998;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.mobile-close-btn {
  display: none;
}

@include media-down(md) {
  .sidebar-scrim {
    display: block;
  }

  .mobile-close-btn {
    display: inline-flex;
  }
}
</style>
