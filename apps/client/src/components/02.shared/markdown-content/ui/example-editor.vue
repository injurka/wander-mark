<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { KitBtn, KitDialog } from '~/components/01.kit'

const props = defineProps<{ code: string, language: string }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const code = ref(props.code)
const preview = ref('')
const error = ref('')
const running = ref(false)
const revision = ref(0)

async function run() {
  error.value = ''
  preview.value = ''
  running.value = true
  try {
    const { previewDocument } = await import('../lib/playground')
    preview.value = previewDocument(code.value, props.language)
    revision.value++
  }
  catch (e) {
    error.value = String(e)
  }
  finally {
    running.value = false
  }
}
</script>

<template>
  <KitDialog visible :max-width="1100" :title="t('reader.editor')" @update:visible="emit('close')">
    <p class="hint">
      {{ t('reader.local') }}
    </p>
    <div class="workspace">
      <textarea v-model="code" spellcheck="false" :aria-label="language" />
      <pre v-if="error" role="alert">{{ error }}</pre>
      <iframe v-else-if="preview" :key="revision" sandbox="allow-scripts allow-forms" :srcdoc="preview" :title="t('reader.result')" referrerpolicy="no-referrer" />
    </div>
    <template #footer>
      <KitBtn variant="text" @click="code = props.code; preview = ''; error = ''">
        {{ t('reader.reset') }}
      </KitBtn>
      <KitBtn :disabled="running" prepend-icon="mdi:play" @click="run">
        {{ t('reader.run') }}
      </KitBtn>
    </template>
  </KitDialog>
</template>

<style scoped lang="scss">
.hint {
  color: var(--fg-secondary-color);
  margin-bottom: 12px;
}
.workspace {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 12px;
  height: 55dvh;
  textarea,
  iframe,
  pre {
    width: 100%;
    height: 100%;
    min-height: 0;
    border-radius: 10px;
    border: 1px solid var(--border-secondary-color);
    background: white;
  }
  textarea,
  pre {
    padding: 14px;
    resize: none;
    color: var(--fg-primary-color);
    background: var(--bg-secondary-color);
    font:
      14px/1.6 'Maple Mono CN',
      monospace;
  }
  pre {
    white-space: pre-wrap;
    overflow: auto;
  }
  @media (max-width: 720px) {
    grid-auto-flow: row;
    grid-auto-rows: minmax(0, 1fr);
  }
}
</style>
