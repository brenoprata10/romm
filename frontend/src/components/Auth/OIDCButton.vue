<script setup lang="ts">
// OIDCButton: OIDC / SSO login button with the provider's dashboard-icon
// (falls back to a generic key if the icon can't be found).
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { RButton, RIcon, RImage } from "@/lib";
import { rememberAfterLogin } from "@/services/desktopAuth";
import { getRommProxyUrl } from "@/services/desktopServer";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  provider: string | null | undefined;
  blocking?: boolean;
  rememberLogin?: boolean;
}>();

const { t } = useI18n();
const loading = ref(false);

function login() {
  if (loading.value) return;
  loading.value = true;
  // Preserve this choice across the OIDC redirect so startup can save the login.
  rememberAfterLogin(props.rememberLogin ?? false);
  window.open(getRommProxyUrl("/api/login/openid"), "_self");
}

defineExpose({ login, loading });
</script>

<template>
  <RButton
    variant="outlined"
    block
    :disabled="loading || blocking"
    :loading="loading"
    @click="login"
  >
    <template v-if="provider" #prepend>
      <RIcon size="20">
        <RImage
          :src="`/assets/dashboard-icons/${provider
            .toLowerCase()
            .replace(/ /g, '-')}.png`"
        >
          <template #error>
            <RIcon icon="mdi-key" size="20" />
          </template>
        </RImage>
      </RIcon>
    </template>
    {{ t("login.login-oidc", { oidc: provider || "OIDC" }) }}
  </RButton>
</template>
