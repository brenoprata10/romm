<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RTextField } from "@/lib";
import identityApi from "@/services/api/identity";
import { getRommTarget, saveRommTarget } from "@/services/desktopServer";

const { t } = useI18n();
const snackbar = useSnackbar();
const serverUrl = ref(getRommTarget() ?? "");
const connecting = ref(false);

async function connectToServer() {
  const target = serverUrl.value.trim().replace(/\/+$/, "");
  if (!target || connecting.value) {
    return;
  }

  connecting.value = true;
  try {
    await identityApi.setRommTarget(target);
    saveRommTarget(target);
    window.location.reload();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    snackbar.error(t("login.server-connect-failed", { error: message }), {
      icon: "mdi-close-circle",
    });
  } finally {
    connecting.value = false;
  }
}
</script>

<template>
  <div class="r-server__panel">
    <RTextField
      v-model="serverUrl"
      :label="t('login.server-url')"
      type="url"
      autocomplete="url"
      name="server-url"
      prepend-inner-icon="mdi-web"
      :disabled="connecting"
      @keydown.enter.prevent="connectToServer"
    />
    <RButton
      type="button"
      variant="flat"
      color="primary"
      block
      prepend-icon="mdi-arrow-right"
      :loading="connecting"
      :disabled="connecting || !serverUrl.trim()"
      @click="connectToServer"
    >
      {{ t("login.connect-server") }}
    </RButton>
  </div>
</template>

<style scoped>
.r-server__panel {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-4);
}
</style>
