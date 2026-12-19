<script setup lang="ts">
import { computed, ref } from 'vue'
import ActivityHistory from '../components/activity-history.vue'
import FolderSelector from '../components/folder-selector.vue'
import NeedsReview from '../components/needs-review.vue'
import StatsOverview from '../components/stats-overview.vue'
import SyncSettings from '../components/sync-settings.vue'
import { usePluginI18n } from '../i18n'

import { trackerState } from '../store/tracker.store'

const study = computed(() => {
  const key = `wm-study-report-${trackerState.vaultId}`
  const report: Record<string, { done: number, total: number }> = JSON.parse(localStorage.getItem(key) || '{}')
  return Object.entries(report).filter(([path]) => path.startsWith(trackerState.scope))
})
const { t } = usePluginI18n()
const activeTab = ref('overview')
</script>

<template>
  <div class="rt-page">
    <div class="rt-header">
      <div class="rt-header-top">
        <div class="rt-title-group">
          <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="rt-title-icon"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg>
          <h1>{{ t('report.title') }}</h1>
        </div>
        <FolderSelector />
      </div>

      <div class="rt-tabs">
        <button class="rt-tab" :class="[{ active: activeTab === 'overview' }]" @click="activeTab = 'overview'">
          {{ t('report.tabs.overview') }}
        </button>
        <button class="rt-tab" :class="[{ active: activeTab === 'history' }]" @click="activeTab = 'history'">
          {{ t('report.tabs.history') }}
        </button>
        <button class="rt-tab" :class="[{ active: activeTab === 'review' }]" @click="activeTab = 'review'">
          {{ t('report.tabs.review') }}
        </button>
        <button class="rt-tab" :class="[{ active: activeTab === 'sync' }]" @click="activeTab = 'sync'">
          {{ t('report.tabs.sync') }}
        </button>
      </div>
    </div>

    <div class="rt-content">
      <StatsOverview v-if="activeTab === 'overview'" />
      <section v-if="activeTab === 'overview' && study.length">
        <h2>{{ t('report.study') }}</h2>
        <button v-for="[path, progress] in study" :key="path" class="study-item" @click="trackerState.router?.push(`/${trackerState.vaultId}/${path}`)">
          {{ path.split('/').pop() }}
          <span>{{ progress.done }} / {{ progress.total }}</span>
        </button>
      </section>
      <ActivityHistory v-if="activeTab === 'history'" />
      <NeedsReview v-if="activeTab === 'review'" />
      <SyncSettings v-if="activeTab === 'sync'" />
    </div>
  </div>
</template>

<style scoped>
.study-item {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 0;
  width: 100%;
  color: var(--fg-primary-color);
  background: transparent;
  cursor: pointer;
  border: none;
  border-bottom: 1px solid var(--border-secondary-color);
}
.study-item span {
  white-space: nowrap;
  color: var(--fg-accent-color);
}
.rt-page {
  max-width: 900px;
  width: 100%;
  margin: 0 auto;
  padding: 40px 16px;
}
.rt-header {
  margin-bottom: 30px;
}
.rt-header-top {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 20px;
}
@media (min-width: 600px) {
  .rt-header-top {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
}
.rt-scope-input input {
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);
  color: var(--fg-primary-color);
  width: 100%;
}
.rt-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}
.rt-title-group h1 {
  margin: 0;
  font-size: 1.5rem;
  color: var(--fg-primary-color);
}
.rt-title-icon {
  color: var(--fg-accent-color);
}
.rt-tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--border-secondary-color);

  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.rt-tabs::-webkit-scrollbar {
  display: none;
}

.rt-tab {
  background: transparent;
  border: none;
  padding: 10px 20px;
  cursor: pointer;
  color: var(--fg-secondary-color);
  font-weight: 500;
  border-bottom: 2px solid transparent;

  flex-shrink: 0;
  white-space: nowrap;
}
.rt-tab:hover {
  color: var(--fg-primary-color);
}
.rt-tab.active {
  color: var(--fg-accent-color);
  border-bottom-color: var(--fg-accent-color);
}
.rt-content {
  margin-top: 24px;
}
</style>
