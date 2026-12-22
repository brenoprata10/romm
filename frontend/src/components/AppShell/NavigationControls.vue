<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { RButton } from "@/lib";

const { t } = useI18n();

withDefaults(
  defineProps<{
    canGoBack?: boolean;
    canGoForward?: boolean;
  }>(),
  { canGoBack: false, canGoForward: false },
);

const emit = defineEmits<{
  back: [];
  forward: [];
  reload: [];
}>();
</script>

<template>
  <div
    class="r-nav-controls"
    role="group"
    :aria-label="t('common.page-navigation')"
  >
    <RButton
      icon="mdi-arrow-left"
      variant="plain"
      size="small"
      class="r-nav-controls__button"
      :aria-label="t('common.back')"
      :tooltip="t('common.back')"
      :disabled="!canGoBack"
      @click="emit('back')"
    />
    <RButton
      icon="mdi-arrow-right"
      variant="plain"
      size="small"
      class="r-nav-controls__button"
      :aria-label="t('common.forward')"
      :tooltip="t('common.forward')"
      :disabled="!canGoForward"
      @click="emit('forward')"
    />
    <RButton
      icon="mdi-refresh"
      variant="plain"
      size="small"
      class="r-nav-controls__button"
      :aria-label="t('common.reload')"
      :tooltip="t('common.reload')"
      @click="emit('reload')"
    />
  </div>
</template>

<style scoped>
.r-nav-controls {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.r-nav-controls__button.r-button {
  width: 32px;
  height: 32px;
  padding: 0;
  background: transparent;
  border-color: var(--r-color-border);
  border-radius: var(--r-radius-card);
  color: var(--r-color-brand-primary);
}

html[data-input="mouse"]
  .r-nav-controls__button.r-button:hover:not(:disabled),
.r-nav-controls__button.r-button:focus-visible {
  background: transparent;
  border-color: var(--r-color-border-strong);
}
</style>
