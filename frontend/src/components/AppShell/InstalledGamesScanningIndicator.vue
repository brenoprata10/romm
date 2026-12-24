<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import NavStatusPill from "@/components/AppShell/NavStatusPill.vue";
import NavStatusTransition from "@/components/AppShell/NavStatusTransition.vue";
import { isRommateDesktop } from "@/services/desktopServer";
import { useNativeDownloadsStore } from "@/stores/nativeDownloads";

const { t } = useI18n();
const { scanningInstalledRoms } = storeToRefs(useNativeDownloadsStore());
const visible = computed(
  () => isRommateDesktop() && scanningInstalledRoms.value,
);
</script>

<template>
  <NavStatusTransition :show="visible">
    <NavStatusPill
      disabled
      :label="t('scan.scanning-installed-games')"
      icon="mdi-download"
      :aria-label="t('scan.scanning-installed-games')"
      aria-live="polite"
    />
  </NavStatusTransition>
</template>
