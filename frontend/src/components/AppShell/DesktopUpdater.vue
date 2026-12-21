<script setup lang="ts">
import { onMounted, ref } from "vue";
import UpdateProgressScreen from "@/components/Player/UpdateProgressScreen.vue";
import {
  checkAndInstallDesktopUpdate,
  type DesktopUpdateProgress,
} from "@/services/desktopUpdater";
import { isRommateDesktop } from "@/services/desktopServer";

const active = ref(false);
const updateProgress = ref<DesktopUpdateProgress>({
  phase: "Downloading update",
  progress: null,
});

onMounted(() => {
  if (!isRommateDesktop() || import.meta.env.DEV) return;

  void checkAndInstallDesktopUpdate((progress) => {
    active.value = true;
    updateProgress.value = progress;
  }).catch((error: unknown) => {
    active.value = false;
    console.error("[updater] Automatic update failed:", error);
  });
});
</script>

<template>
  <UpdateProgressScreen
    v-if="active"
    :phase="updateProgress.phase"
    :progress="updateProgress.progress"
  />
</template>
